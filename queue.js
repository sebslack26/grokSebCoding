const chains = new Map();
const seen = new Map();
const hits = new Map();

const enqueue = async (key, fn) => {
  const prev = chains.get(key) || Promise.resolve();
  let release;
  const gate = new Promise((resolve) => {
    release = resolve;
  });
  chains.set(key, gate);
  await prev;
  try {
    return await fn();
  } finally {
    release();
    if (chains.get(key) === gate) chains.delete(key);
  }
};

const isDuplicate = (id) => {
  const now = Date.now();
  for (const [k, t] of seen) if (now - t > 600000) seen.delete(k);
  if (seen.has(id)) return true;
  seen.set(id, now);
  return false;
};

const rateLimited = (user, limit) => {
  const now = Date.now();
  const recent = (hits.get(user) || []).filter((t) => now - t < 60000);
  if (recent.length >= limit) {
    hits.set(user, recent);
    return true;
  }
  recent.push(now);
  hits.set(user, recent);
  return false;
};

module.exports = { enqueue, isDuplicate, rateLimited };
