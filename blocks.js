const plain = (text) => ({ type: 'plain_text', text });

const HELP = [
  '*grokSebCoding commands*',
  '`/code <task>` start a code channel for a coding task',
  '`/code reset` clear my memory of this channel',
  '`/code help` show this help',
  'You can also @mention me, DM me, or just talk inside a code channel.',
].join('\n');

const codeChannelHomeView = (name, task) => [
  { type: 'header', text: plain(name.slice(0, 150)) },
  { type: 'section', text: { type: 'mrkdwn', text: task.slice(0, 2900) } },
];

const escapeHtml = (str) => str.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');

const sourceView = (filename, content) => `<!doctype html><html><head><meta charset="utf-8"><style>
body{margin:0;background:#1e1e1e;color:#d4d4d4;font:13px/1.5 ui-monospace,Menlo,monospace}
header{padding:10px 16px;background:#2d2d2d;border-bottom:1px solid #444;font-weight:600}
pre{margin:0;padding:16px;white-space:pre;overflow:auto}
</style></head><body><header>${escapeHtml(filename)}</header><pre>${escapeHtml(content)}</pre></body></html>`;

const replyBlocks = (text) => [{ type: 'markdown', text }];

const homeView = ({ model, org }) => ({
  type: 'home',
  blocks: [
    { type: 'header', text: plain('grokSebCoding') },
    { type: 'section', text: { type: 'mrkdwn', text: `Grok-powered coding agent. It works in Slack code channels and pushes code to the *${org}* GitHub organization.` } },
    { type: 'divider' },
    {
      type: 'section',
      text: {
        type: 'mrkdwn',
        text: ['*Ways to use me*', '• `/code <task>`', '• @mention me in a channel, or DM me', '• Global shortcut *New code task*'].join('\n'),
      },
    },
    { type: 'actions', elements: [{ type: 'button', style: 'primary', action_id: 'open_new_task', text: plain('New code task') }] },
    { type: 'context', elements: [{ type: 'mrkdwn', text: `Model: ${model} • GitHub org: ${org}` }] },
  ],
});

const newTaskModal = (privateMetadata) => ({
  type: 'modal',
  callback_id: 'new_code_task_modal',
  private_metadata: privateMetadata,
  title: plain('New code task'),
  submit: plain('Create'),
  close: plain('Cancel'),
  blocks: [
    { type: 'input', block_id: 'name', label: plain('Code channel name'), element: { type: 'plain_text_input', action_id: 'value', max_length: 60 } },
    { type: 'input', block_id: 'task', label: plain('What should I build?'), element: { type: 'plain_text_input', action_id: 'value', multiline: true } },
    {
      type: 'input',
      block_id: 'channel',
      label: plain('Announce in'),
      element: {
        type: 'conversations_select',
        action_id: 'value',
        default_to_current_conversation: true,
        filter: { include: ['public', 'private'], exclude_bot_users: true },
      },
    },
  ],
});

module.exports = { HELP, codeChannelHomeView, sourceView, replyBlocks, homeView, newTaskModal };
