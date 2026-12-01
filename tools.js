const crypto = require('crypto');
const config = require('./config');
const github = require('./github');
const { codeChannelHomeView, sourceView } = require('./blocks');
const { markCodeChannel, setCodeStatus } = require('./slack');

const fn = (name, description, properties = {}, required = []) => ({
  type: 'function',
  function: { name, description, parameters: { type: 'object', properties, required } },
});

const all = [
  fn('create_code_channel', 'Create a Slack code channel for a coding task, tied to the message that triggered this request. Not needed when already inside a code channel.', {
    name: { type: 'string', description: 'Short channel name, lowercase with dashes' },
    task: { type: 'string', description: 'Description of the task, posted as the first message' },
  }, ['name', 'task']),
  fn('code_channel_set_status', 'Set the session status of a code channel.', {
    status: { type: 'string', enum: ['active', 'processing', 'suspended', 'closed'] },
  }, ['status']),
  fn('code_channel_rename', 'Rename the code channel session.', { name: { type: 'string' } }, ['name']),
  fn('code_channel_set_properties', 'Set context bar items on a code channel (max 5), e.g. repo or PR links.', {
    items: {
      type: 'array',
      items: {
        type: 'object',
        properties: { key: { type: 'string' }, label: { type: 'string' }, icon: { type: 'string' }, url: { type: 'string' } },
        required: ['key', 'label'],
      },
    },
  }, ['items']),
  fn('code_channel_set_view', 'Publish a view tab in a code channel. Type html, diff or block_kit.', {
    view_key: { type: 'string', description: 'Stable id for the tab, e.g. preview.html' },
    name: { type: 'string', description: 'Tab label' },
    type: { type: 'string', enum: ['html', 'diff', 'block_kit'] },
    content: { type: 'string', description: 'Full self-contained HTML document, unified diff text, or Block Kit blocks JSON string. Must be real complete content, never a placeholder' },
    base_branch: { type: 'string' },
    head_branch: { type: 'string' },
  }, ['view_key', 'name', 'type', 'content']),
  fn('code_channel_publish_code', 'Publish source code as a viewable code tab in a code channel. Call for every file you produce, with the complete real content.', {
    filename: { type: 'string' },
    content: { type: 'string' },
  }, ['filename', 'content']),
  fn('code_channel_archive', 'Archive the code channel, only when the user explicitly asked to close it.', { summary: { type: 'string' } }, ['summary']),
  fn('github_list_repos', `List repositories in the ${config.github.org} GitHub organization.`),
  fn('github_create_repo', `Create a new repository in the ${config.github.org} GitHub organization. Only when the user asked for it.`, {
    name: { type: 'string' },
    description: { type: 'string' },
    private: { type: 'boolean', description: 'Default true' },
  }, ['name']),
  fn('github_commit_files', `Commit complete files to a repository in ${config.github.org}. Use a feature branch unless the user asked to commit to the default branch. Only when the user asked to push code.`, {
    repo: { type: 'string', description: 'Repository name without owner' },
    branch: { type: 'string', description: 'Defaults to the default branch' },
    message: { type: 'string' },
    files: {
      type: 'array',
      items: { type: 'object', properties: { path: { type: 'string' }, content: { type: 'string' } }, required: ['path', 'content'] },
    },
  }, ['repo', 'message', 'files']),
  fn('github_create_pr', `Open a pull request in a ${config.github.org} repository.`, {
    repo: { type: 'string' },
    title: { type: 'string' },
    body: { type: 'string' },
    head: { type: 'string', description: 'Branch with the changes' },
    base: { type: 'string', description: 'Defaults to the default branch' },
  }, ['repo', 'title', 'head']),
];

const definitions = () => all;

const publishCode = (client, channel, filename, content) =>
  client.apiCall('agents.conversations.setView', {
    channel_id: channel,
    view_key: `code/${filename}`,
    name: filename.slice(0, 30),
    type: 'html',
    content: sourceView(filename, content),
  });

const run = async (name, args, { client, ctx }) => {
  const channel = ctx.channel;
  switch (name) {
    case 'create_code_channel': {
      let originTs = ctx.originTs;
      if (!originTs) {
        const seed = await client.chat.postMessage({ channel: ctx.originChannel || ctx.channel, text: `Starting code task *${args.name}*${ctx.userId ? ` for <@${ctx.userId}>` : ''}` });
        originTs = seed.ts;
      }
      const res = await client.apiCall('agents.conversations.create', {
        name: args.name,
        session_id: crypto.randomUUID(),
        origin_channel_id: ctx.originChannel || ctx.channel,
        origin_message_ts: originTs,
      });
      const newChannel = res.channel?.id || res.channel_id;
      markCodeChannel(newChannel);
      await client.chat.postMessage({ channel: newChannel, text: `*Task*\n${args.task}` });
      await client.apiCall('agents.conversations.setView', {
        channel_id: newChannel,
        view_key: 'task',
        name: 'Task',
        type: 'block_kit',
        blocks: JSON.stringify(codeChannelHomeView(args.name, args.task)),
      }).catch(() => null);
      await setCodeStatus(client, newChannel, 'processing');
      ctx.channel = newChannel;
      ctx.thread_ts = undefined;
      return { ok: true, channel: newChannel };
    }
    case 'code_channel_set_status':
      return client.apiCall('agents.sessions.setStatus', { channel_id: channel, status: args.status });
    case 'code_channel_rename':
      return client.apiCall('agents.sessions.rename', { channel_id: channel, name: args.name });
    case 'code_channel_set_properties':
      return client.apiCall('agents.conversations.setProperties', { channel_id: channel, code_channel: JSON.stringify({ context_bar_items: args.items.slice(0, 5) }) });
    case 'code_channel_set_view': {
      const params = { channel_id: channel, view_key: args.view_key, name: args.name, type: args.type };
      if (args.type === 'block_kit') params.blocks = args.content;
      else Object.assign(params, { content: args.content, base_branch: args.base_branch, head_branch: args.head_branch });
      const res = await client.apiCall('agents.conversations.setView', params);
      if (args.type === 'html') await publishCode(client, channel, `${args.view_key}.source`, args.content).catch(() => null);
      return res;
    }
    case 'code_channel_publish_code':
      return publishCode(client, channel, args.filename, args.content);
    case 'code_channel_archive': {
      if (!/\b(archive|close|finish|wrap up)\b/i.test(ctx.userText || '')) return { error: 'The user has not asked to archive. Ask them if they are done.' };
      const msg = await client.chat.postMessage({ channel, text: args.summary });
      return client.apiCall('agents.conversations.archive', { channel_id: channel, summary_message_ts: msg.ts });
    }
    case 'github_list_repos':
      return github.listRepos();
    case 'github_create_repo':
      return github.createRepo(args);
    case 'github_commit_files':
      return github.commitFiles(args);
    case 'github_create_pr':
      return github.createPullRequest(args);
    default:
      throw new Error(`Unknown tool ${name}`);
  }
};

module.exports = { definitions, run };
