const config = require('./config');

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

const chat = async ({ messages, tools }) => {
  const body = { model: config.grok.model, messages };
  if (tools?.length) Object.assign(body, { tools, tool_choice: 'auto' });
  let lastErr;
  for (let attempt = 0; attempt < 4; attempt++) {
    try {
      const res = await fetch(`${config.grok.baseUrl}/chat/completions`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${config.grok.apiKey}` },
        body: JSON.stringify(body),
        signal: AbortSignal.timeout(90000),
      });
      if (res.ok) {
        const data = await res.json();
        if (data.usage) console.log('grok usage', JSON.stringify(data.usage));
        return data.choices[0].message;
      }
      lastErr = new Error(`Grok API ${res.status}: ${(await res.text()).slice(0, 300)}`);
      if (res.status !== 429 && res.status < 500) throw Object.assign(lastErr, { fatal: true });
    } catch (err) {
      if (err.fatal) throw err;
      lastErr = err;
    }
    await sleep(1000 * 2 ** attempt);
  }
  throw lastErr;
};

module.exports = { chat };
