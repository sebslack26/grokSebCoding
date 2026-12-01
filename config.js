require('dotenv').config();

const list = (value) => (value || '').split(',').map((s) => s.trim()).filter(Boolean);

const missing = ['SLACK_BOT_TOKEN', 'SLACK_APP_TOKEN', 'XAI_API_KEY'].filter((key) => !process.env[key]);
if (missing.length) {
  console.error(`Missing required env vars: ${missing.join(', ')}`);
  process.exit(1);
}

module.exports = {
  grok: {
    apiKey: process.env.XAI_API_KEY,
    model: process.env.GROK_MODEL || 'grok-4',
    baseUrl: process.env.GROK_BASE_URL || 'https://api.x.ai/v1',
  },
  github: {
    token: process.env.GITHUB_TOKEN,
    org: process.env.GITHUB_ORG || 'sebslack26',
  },
  allowedUsers: list(process.env.ALLOWED_USERS),
  rateLimitPerMin: Number(process.env.RATE_LIMIT_PER_MIN) || 10,
  maxSteps: Number(process.env.MAX_STEPS) || 15,
  historyChars: Number(process.env.HISTORY_CHARS) || 80000,
};
