const config = require('./config');
const { App, Assistant, LogLevel } = require('@slack/bolt');
const { enqueue, isDuplicate, rateLimited } = require('./queue');
const { fileContext, isCodeChannel } = require('./slack');
const { runAndReply } = require('./respond');
const { clearHistory } = require('./agent');
const tools = require('./tools');
const { HELP, homeView, newTaskModal } = require('./blocks');

const app = new App({
  token: process.env.SLACK_BOT_TOKEN,
  appToken: process.env.SLACK_APP_TOKEN,
  socketMode: true,
  logLevel: process.env.LOG_LEVEL || LogLevel.INFO,
});

let botUserId;

const allowed = (userId) => !config.allowedUsers.length || config.allowedUsers.includes(userId);
const slug = (s) => s.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 70) || 'task';
const DENIED = 'Sorry, you are not authorised to use grokSebCoding. Ask an admin to add you.';
const THROTTLED = 'You are sending requests too quickly. Try again in a minute.';

const ephemeral = (client, event, threadTs, text) =>
  client.chat.postEphemeral({ channel: event.channel, user: event.user, thread_ts: threadTs, text }).catch(() => null);

const handleIncoming = async ({ client, event, threadTs, reactions = true }) => {
  const userId = event.user;
  if (!userId || userId === botUserId || event.bot_id) return;
  if (isDuplicate(`${event.channel}:${event.ts}`)) return;
  if (!allowed(userId)) return ephemeral(client, event, threadTs, DENIED);
  if (rateLimited(userId, config.rateLimitPerMin)) return ephemeral(client, event, threadTs, THROTTLED);
  const text = `${(event.text || '').replace(new RegExp(`<@${botUserId}>`, 'g'), '').trim()}${await fileContext(event.files)}`.trim();
  if (!text) return;
  const ctx = { channel: event.channel, thread_ts: threadTs, originChannel: event.channel, originTs: event.ts, userId };
  const key = `${event.channel}:${threadTs || ''}`;
  await enqueue(key, () => runAndReply({
    client,
    ctx,
    key,
    text,
    replyThread: threadTs,
    reactTo: reactions ? { channel: event.channel, ts: event.ts } : null,
  }));
};

app.event('app_mention', async ({ event, client }) => {
  const code = await isCodeChannel(client, event.channel);
  await handleIncoming({ client, event, threadTs: code ? undefined : event.thread_ts || event.ts });
});

app.event('message', async ({ event, client }) => {
  if ((event.subtype && event.subtype !== 'file_share') || event.bot_id) return;
  if (!event.text && !event.files) return;
  if (event.channel_type === 'im') {
    if (event.thread_ts) return;
    return handleIncoming({ client, event, threadTs: undefined, reactions: false });
  }
  if (!(await isCodeChannel(client, event.channel))) return;
  if (event.text?.includes(`<@${botUserId}>`)) return;
  await handleIncoming({ client, event, threadTs: undefined });
});

const assistant = new Assistant({
  threadStarted: async ({ say, setSuggestedPrompts }) => {
    await say(`Hi, I am grokSebCoding. Describe a coding task and I will work on it in a code channel and push it to ${config.github.org} on request.`).catch(() => null);
    await setSuggestedPrompts({
      title: 'Try asking',
      prompts: [
        { title: 'Build a page', message: 'Start a code channel to build a small landing page' },
        { title: 'Write a script', message: 'Write a Node.js script that renames files by date' },
      ],
    }).catch(() => null);
  },
  threadContextChanged: async ({ saveThreadContext }) => {
    await saveThreadContext().catch(() => null);
  },
  userMessage: async ({ message, client, setStatus }) => {
    await setStatus('is thinking...').catch(() => null);
    await handleIncoming({ client, event: message, threadTs: message.thread_ts, reactions: false });
    await setStatus('').catch(() => null);
  },
});
app.assistant(assistant);

app.event('app_home_opened', async ({ event, client }) => {
  if (event.tab !== 'home') return;
  await client.views.publish({ user_id: event.user, view: homeView({ model: config.grok.model, org: config.github.org }) }).catch(() => null);
});

app.command('/code', async ({ command, ack, client, respond }) => {
  await ack();
  const userId = command.user_id;
  if (!allowed(userId)) return respond({ response_type: 'ephemeral', text: DENIED });
  const text = command.text.trim();
  if (!text || text.toLowerCase() === 'help') return respond({ response_type: 'ephemeral', text: HELP });
  if (text.toLowerCase() === 'reset') {
    clearHistory(`${command.channel_id}:`);
    return respond({ response_type: 'ephemeral', text: 'Cleared my memory of this channel.' });
  }
  if (rateLimited(userId, config.rateLimitPerMin)) return respond({ response_type: 'ephemeral', text: THROTTLED });
  await respond({ response_type: 'ephemeral', text: 'Working on it…' });
  const ctx = { channel: command.channel_id, originChannel: command.channel_id, userId };
  const key = `${command.channel_id}:`;
  await enqueue(key, () => runAndReply({
    client,
    ctx,
    key,
    text,
    deliver: (reply) => client.chat.postMessage({ channel: ctx.channel, text: reply }),
  }));
});

const openTaskModal = async ({ ack, client, trigger_id }) => {
  await ack();
  await client.views.open({ trigger_id, view: newTaskModal(JSON.stringify({})) });
};
app.shortcut('new_code_task', ({ ack, shortcut, client }) => openTaskModal({ ack, client, trigger_id: shortcut.trigger_id }));
app.action('open_new_task', ({ ack, body, client }) => openTaskModal({ ack, client, trigger_id: body.trigger_id }));

app.view('new_code_task_modal', async ({ ack, body, view, client }) => {
  await ack();
  const userId = body.user.id;
  const values = view.state.values;
  const name = slug(values.name.value.value);
  const task = values.task.value.value;
  const channel = values.channel.value.selected_conversation;
  if (!allowed(userId)) return client.chat.postMessage({ channel: userId, text: DENIED }).catch(() => null);
  if (rateLimited(userId, config.rateLimitPerMin)) return client.chat.postMessage({ channel: userId, text: THROTTLED }).catch(() => null);
  const ctx = { channel, originChannel: channel, userId };
  const created = await tools.run('create_code_channel', { name, task }, { client, ctx }).catch((err) => ({ error: err.message }));
  if (created.error) {
    return client.chat.postMessage({ channel: userId, text: `Could not create the code channel: ${created.error}. Make sure grokSebCoding is a member of <#${channel}>.` }).catch(() => null);
  }
  const key = `${ctx.channel}:`;
  await enqueue(key, () => runAndReply({ client, ctx, key, text: `Work on this task now: ${task}` }));
});

process.on('SIGINT', () => app.stop().catch(() => null).then(() => process.exit(0)));
process.on('unhandledRejection', (err) => console.error('unhandledRejection', err));

(async () => {
  botUserId = (await app.client.auth.test({ token: process.env.SLACK_BOT_TOKEN })).user_id;
  await app.start();
  console.log('grokSebCoding running');
})();
