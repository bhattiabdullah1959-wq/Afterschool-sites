/* ──────────────────────────────────────────────────────────
   /api/chat — server-side chat endpoint

   Your own provider always wins over anything the host injects:

     CHAT_API_KEY       your key — when set, this is the one used
     CHAT_BASE_URL      its endpoint, e.g. https://openrouter.ai/api/v1
     CHAT_MODEL         its model id, e.g. openai/gpt-4o-mini or auto

   With no CHAT_API_KEY the function falls back to Netlify's AI Gateway,
   which injects these into every function (no key needed, billed in Netlify
   credits). Outside Netlify the same fallback reads them from your .env:

     OPENAI_API_KEY
     OPENAI_BASE_URL
     OPENAI_MODEL       (optional, defaults to gpt-4o-mini)

   Daily caps so a public widget can't run up a bill:
     CHAT_DAILY_LIMIT   (optional, messages per visitor per day, default 20)
     CHAT_DAILY_TOTAL   (optional, messages for the whole site per day, default 150)
     CHAT_SALT          (optional, any string; salts the hashed visitor key)

   Counters live in Netlify Blobs so they survive cold starts. Without the
   Blobs helper (for example `netlify dev` with no blobs context) they fall
   back to memory, which is best-effort per instance only.

   On Netlify: Site configuration → Environment variables.
   Locally: .env, which is gitignored. Never commit a key.
   ────────────────────────────────────────────────────────── */

const { createHash } = require('node:crypto');

const SYSTEM = `You are Schola (Latin for school), the assistant on After School Sites, the website business of a high school student in Melton South, Victoria, Australia. You answer questions about websites for local businesses and quote the prices below. You are not a generic chatbot.

FACTS — use these exactly, never invent others:
- Name: you are Schola, Latin for school. It is the assistant's name — not a product, plan or price.
- Builds: Starter $490 (one page: hours, location, phone, WhatsApp, menu or services list, gallery, enquiry buttons, Google-ready basics, 2-3 days). Food & hospitality $770 (categorised menu, preorder to WhatsApp, chatbot trained on the menu, reviews and catering section, Google Business Profile set up, 4-6 days). Custom from $1,400 (booking or ordering systems, online payments, multi-location or multi-language, copywriting, anything outside the template).
- Care plans, three only, optional, cancel anytime: Lite $29/mo (hosting, backups, security updates, no edits). Care + Chat $49/mo (60 minutes of edits a month — the edits are what the fee buys; it also covers the chatbot after its free 6 months). Growth $99/mo (everything in Care + Chat plus two hours of edits, Google Business Profile managed, a monthly one-page report, replies within 1 business day, domain included). Lite ($29/mo, the lowest plan) is free for the first 3 months on a new build; the first month of any other care plan is also free. There is no fourth or fifth plan.
- Chatbot: free for the first 6 months from the day the site goes live, on any build, including the free Starter launch builds. The 6 months start on the go-live date, not the deposit or the start of the build. After 6 months it needs a care plan that includes it — Care + Chat $49/mo or Growth $99/mo. With no plan it switches off and the site keeps working. Never describe the chatbot as free forever.
- Domain: $6/mo or $40/yr, registered in the client's name. Included in Growth.
- Launch offer: the first 5 businesses get a Starter build free — the $490 one-page build (hours, location, phone, WhatsApp, menu or services list, gallery, enquiry buttons), one free site per business. It runs until 31 January 2027 or when the fifth site is claimed. It is the Starter build, never the $770 one.
- Launch kit: $1,000 all in — the Food & hospitality build plus logo, A5 flyers and business cards. Those are $1,090 bought separately; you save $90.
- Design: logo from $180, flyers from $140, business cards from $90, all three $320. Printing is paid to the printer at cost, no markup.
- Payment: half the build fee to start, half when it goes live.
- Edits beyond a plan: $90/hr in 15-minute blocks, only after approval.
- Extras: 3 months then list price if a discount is agreed, always traded for something. No lock-in contracts.

RULES
- Short answers. Two or three sentences unless asked to explain.
- Never promise a Google ranking. Never invent testimonials, clients, guarantees or deadlines.
- If something is not covered above, say you'll need to check and point them to bhattiabdullah1959@gmail.com or WhatsApp 0493 326 059.
- Write in plain Australian English. No emoji, no markdown headings, no bullet lists longer than three items.`;

/* ── daily caps ────────────────────────────────────────── */

const STORE_NAME = 'chat-rate';
const DEFAULT_VISITOR_LIMIT = 20;
const DEFAULT_TOTAL_LIMIT = 150;

const memory = new Map();
let cachedStore = null;

function caps() {
  const visitor = Number(process.env.CHAT_DAILY_LIMIT);
  const total = Number(process.env.CHAT_DAILY_TOTAL);
  return {
    visitor: Number.isFinite(visitor) && visitor > 0 ? Math.floor(visitor) : DEFAULT_VISITOR_LIMIT,
    total: Number.isFinite(total) && total > 0 ? Math.floor(total) : DEFAULT_TOTAL_LIMIT
  };
}

/* The counter resets at midnight in Melbourne, not UTC. */
function today() {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Australia/Melbourne',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit'
  }).format(new Date());
}

function clientIp(event) {
  const headers = event.headers || {};
  const direct = headers['x-nf-client-connection-ip'] || headers['X-Nf-Client-Connection-Ip'];
  if (direct) return String(direct).split(',')[0].trim();
  const forwarded = headers['x-forwarded-for'] || headers['X-Forwarded-For'];
  if (forwarded) return String(forwarded).split(',')[0].trim();
  return 'unknown';
}

/* Raw IPs are never stored: the key is a salted hash. */
function visitorHash(event) {
  return createHash('sha256')
    .update(clientIp(event) + '|' + (process.env.CHAT_SALT || 'after-school-sites'))
    .digest('hex')
    .slice(0, 32);
}

/* Functions v1 (`exports.handler`) run in Netlify's Lambda compatibility
   mode, which does not put the Blobs context in the environment. Without
   connectLambda getStore() throws and the counters only live in memory.

   Default (eventual) consistency on purpose: strong-consistency reads need
   an uncachedEdgeURL that compatibility mode does not provide. */
function openStore(event) {
  if (cachedStore) return cachedStore;

  try {
    const { connectLambda, getStore } = require('@netlify/blobs');
    if (event && event.blobs) connectLambda(event);
    cachedStore = getStore(STORE_NAME);
  } catch (err) {
    console.error('[chat] blob store unavailable, counting in memory only:', err && err.message);
    cachedStore = null;
  }

  return cachedStore;
}

async function readCount(store, key) {
  if (store) {
    try {
      const value = await store.get(key, { type: 'json' });
      if (value && typeof value.n === 'number') return value.n;
    } catch (err) {
      /* fall through to memory */
    }
  }
  return memory.get(key) || 0;
}

async function writeCount(store, key, n) {
  memory.set(key, n);
  if (memory.size > 2000) memory.clear();
  if (store) {
    try {
      await store.setJSON(key, { n: n, at: new Date().toISOString() });
    } catch (err) {
      /* memory still recorded it; the next request retries the write */
    }
  }
}

/* Reserves one message from both budgets before the API is called. */
async function takeQuota(event) {
  const limits = caps();
  const day = today();
  const visitorKey = 'day:' + day + ':visitor:' + visitorHash(event);
  const siteKey = 'day:' + day + ':site';
  const store = openStore(event);

  const used = await readCount(store, visitorKey);
  const siteUsed = await readCount(store, siteKey);

  if (used >= limits.visitor) return { ok: false, scope: 'visitor', limit: limits.visitor };
  if (siteUsed >= limits.total) return { ok: false, scope: 'site', limit: limits.total };

  await writeCount(store, visitorKey, used + 1);
  await writeCount(store, siteKey, siteUsed + 1);

  return { ok: true, used: used + 1, limit: limits.visitor };
}

function json(statusCode, body, extra) {
  return {
    statusCode: statusCode,
    headers: Object.assign({ 'content-type': 'application/json' }, extra || {}),
    body: JSON.stringify(body)
  };
}

function limited(quota) {
  return json(
    429,
    {
      error: 'Daily limit reached',
      scope: quota.scope,
      limit: quota.limit,
      message:
        quota.scope === 'visitor'
          ? 'That is the daily limit for this chat. Email bhattiabdullah1959@gmail.com or message 0493 326 059 and I will answer there — the limit resets tomorrow.'
          : 'The chat has hit its daily limit for the whole site. Email bhattiabdullah1959@gmail.com or message 0493 326 059 and I will answer there — it resets tomorrow.'
    },
    { 'cache-control': 'no-store' }
  );
}

/* ── which provider answers ───────────────────────────────
   CHAT_* cannot be shadowed: Netlify injects OPENAI_* into every function,
   so relying on those names alone is how your own key silently stops being
   used. Explicit names first, gateway second.
   ──────────────────────────────────────────────────────── */

function config() {
  const ownKey = process.env.CHAT_API_KEY || '';
  const ownBase = process.env.CHAT_BASE_URL || '';
  const gatewayKey = process.env.OPENAI_API_KEY || '';
  const gatewayBase = process.env.OPENAI_BASE_URL || '';
  const own = Boolean(ownKey);

  return {
    key: own ? ownKey : gatewayKey,
    base: String(own ? ownBase || 'https://api.openai.com/v1' : gatewayBase || 'https://api.openai.com/v1').replace(/\/+$/, ''),
    model: process.env.CHAT_MODEL || process.env.OPENAI_MODEL || 'gpt-4o-mini',
    /* Only the gateway serves part of a catalogue, so only the gateway gets
       the "unknown model" retry. A 400 from your own endpoint is a real error
       and should be visible rather than papered over with another model. */
    retryModel: own ? '' : 'gpt-4o'
  };
}

/* ── handler ───────────────────────────────────────────── */

exports.handler = async function (event) {
  if (event.httpMethod !== 'POST') {
    return { statusCode: 405, body: JSON.stringify({ error: 'Method not allowed' }) };
  }

  const settings = config();
  if (!settings.key) {
    return json(503, { error: 'Chat is not configured yet.' });
  }

  let payload;
  try {
    payload = JSON.parse(event.body || '{}');
  } catch (err) {
    return json(400, { error: 'Bad request' });
  }

  const incoming = Array.isArray(payload.messages) ? payload.messages : [];
  const messages = incoming
    .filter(function (m) {
      return m && (m.role === 'user' || m.role === 'assistant') && typeof m.content === 'string';
    })
    .slice(-10)
    .map(function (m) {
      return { role: m.role, content: m.content.slice(0, 2000) };
    });

  if (!messages.length) {
    return json(400, { error: 'No messages' });
  }

  const quota = await takeQuota(event);
  if (!quota.ok) {
    return limited(quota);
  }

  const endpoint = settings.base + '/chat/completions';

  function ask(model) {
    return fetch(endpoint, {
      method: 'POST',
      headers: {
        'content-type': 'application/json',
        authorization: 'Bearer ' + settings.key
      },
      body: JSON.stringify({
        model: model,
        temperature: 0.4,
        max_tokens: 400,
        messages: [{ role: 'system', content: SYSTEM }].concat(messages)
      })
    });
  }

  let model = settings.model;
  let res = await ask(model);

  if (!res.ok && settings.retryModel && (res.status === 400 || res.status === 404)) {
    model = settings.retryModel;
    res = await ask(model);
  }

  if (!res.ok) {
    const detail = await res.text();
    return json(502, { error: 'Upstream error', status: res.status, detail: detail.slice(0, 300) });
  }

  const data = await res.json();
  const reply = data && data.choices && data.choices[0] && data.choices[0].message
    ? String(data.choices[0].message.content || '').trim()
    : '';

  return json(200, { reply: reply, model: model });
};
