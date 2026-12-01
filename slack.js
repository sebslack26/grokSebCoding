const { replyBlocks } = require('./blocks');

const codeCache = new Map();
const users = new Map();
const TEXT_FILE = /\.(md|js|ts|py|json|ya?ml|txt|csv|html|css|sh|java|go|rb|sql|xml|toml)$/i;

const markCodeChannel = (channel) => codeCache.set(channel, true);

const isCodeChannel = async (client, channel) => {
  if (!channel || channel.startsWith('D')) return false;
  if (codeCache.has(channel)) return codeCache.get(channel);
  const info = await client.conversations.info({ channel }).catch(() => null);
  if (!info) return false;
  const result = info.channel?.properties?.record_channel?.record_type === 'agent_channel';
  codeCache.set(channel, result);
  return result;
};

const userInfo = async (client, id) => {
  const hit = users.get(id);
  if (hit && Date.now() - hit.at < 3600000) return hit.info;
  const res = await client.users.info({ user: id }).catch(() => null);
  const info = { name: res?.user?.real_name || res?.user?.name || id };
  users.set(id, { info, at: Date.now() });
  return info;
};

const setCodeStatus = (client, channel, status) =>
  client.apiCall('agents.sessions.setStatus', { channel_id: channel, status }).catch(() => null);

const chunk = (text, size) => {
  const parts = [];
  let rest = text;
  while (rest.length > size) {
    const cut = rest.lastIndexOf('\n', size);
    const at = cut > size / 2 ? cut : size;
    parts.push(rest.slice(0, at));
    rest = rest.slice(at);
  }
  parts.push(rest);
  return parts;
};

const postReply = async ({ client, channel, thread_ts, text }) => {
  for (const part of chunk(text || 'Done.', 10000)) {
    try {
      await client.chat.postMessage({ channel, thread_ts, text: part.slice(0, 3000), blocks: replyBlocks(part) });
    } catch {
      await client.chat.postMessage({ channel, thread_ts, text: part.slice(0, 39000) });
    }
  }
};

const fileContext = async (files = []) => {
  const out = [];
  for (const f of files.slice(0, 3)) {
    const textual = f.mimetype?.startsWith('text/') || TEXT_FILE.test(f.name || '');
    if (!f.url_private || !textual || f.size > 200000) continue;
    const res = await fetch(f.url_private, { headers: { Authorization: `Bearer ${process.env.SLACK_BOT_TOKEN}` } }).catch(() => null);
    if (!res?.ok) continue;
    out.push(`--- file: ${f.name} ---\n${(await res.text()).slice(0, 50000)}`);
  }
  return out.length ? `\n\nAttached files:\n${out.join('\n')}` : '';
};

module.exports = { markCodeChannel, isCodeChannel, userInfo, setCodeStatus, postReply, fileContext };
