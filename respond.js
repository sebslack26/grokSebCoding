const { runAgent } = require('./agent');
const { postReply, isCodeChannel, setCodeStatus } = require('./slack');

const runAndReply = async ({ client, ctx, key, text, replyThread, reactTo, deliver }) => {
  const startChannel = ctx.channel;
  const code = await isCodeChannel(client, startChannel);
  if (code) await setCodeStatus(client, startChannel, 'processing');
  if (reactTo) await client.reactions.add({ channel: reactTo.channel, timestamp: reactTo.ts, name: 'eyes' }).catch(() => null);
  try {
    const reply = await runAgent({ key, text, ctx, client });
    const send = deliver || ((body) => postReply({
      client,
      channel: ctx.channel,
      thread_ts: ctx.channel === startChannel ? replyThread : undefined,
      text: body,
    }));
    await send(reply);
  } catch (err) {
    console.error(err);
    await client.chat.postMessage({
      channel: ctx.channel,
      thread_ts: ctx.channel === startChannel ? replyThread : undefined,
      text: 'Something went wrong while handling that. Please try again.',
    }).catch(() => null);
  } finally {
    if (reactTo) await client.reactions.remove({ channel: reactTo.channel, timestamp: reactTo.ts, name: 'eyes' }).catch(() => null);
    if (code || ctx.channel !== startChannel) await setCodeStatus(client, ctx.channel, 'active');
  }
};

module.exports = { runAndReply };
