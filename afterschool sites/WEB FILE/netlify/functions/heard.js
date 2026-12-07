/* ──────────────────────────────────────────────────────────
   /api/heard — records one answer to "How did you hear about us?"

   The survey on the site posts {source} here. Nothing personal is
   stored: no IP, no email, no cookie — just the option picked, under a
   random key so two answers can never overwrite each other.

     vote/2026-12/Flyer/8f3c…  → "1"
     vote/2026-12/Google/91be… → "1"

   Counting a month is then a prefix listing, so there is no
   read-modify-write race and no counter to get out of step.

   The monthly email is a separate scheduled function:
   netlify/functions/heard-report.js
   ────────────────────────────────────────────────────────── */

const { randomUUID } = require('node:crypto');

const SOURCES = ['Flyer', 'Word of mouth', 'Google', 'Social media', 'Other'];
const STORE_NAME = 'heard';

let cachedStore = null;

/* Functions v1 (`exports.handler`) run in Netlify's Lambda compatibility
   mode, which does not put the Blobs context in the environment. Without
   connectLambda getStore() throws and every answer is silently dropped.

   Default (eventual) consistency on purpose: strong-consistency reads need
   an uncachedEdgeURL that compatibility mode does not provide. */
function openStore(event) {
  if (cachedStore) return cachedStore;

  try {
    const { connectLambda, getStore } = require('@netlify/blobs');
    if (event && event.blobs) connectLambda(event);
    cachedStore = getStore(STORE_NAME);
  } catch (err) {
    console.error('[heard] blob store unavailable:', err && err.message);
    cachedStore = null;
  }

  return cachedStore;
}

/* Netlify runs the clock in UTC; the business day is Melbourne's. */
function monthKey(date) {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Australia/Melbourne',
    year: 'numeric',
    month: '2-digit'
  }).format(date);
}

function reply(statusCode, body, extra) {
  return {
    statusCode: statusCode,
    headers: Object.assign({ 'content-type': 'application/json', 'cache-control': 'no-store' }, extra || {}),
    body: JSON.stringify(body)
  };
}

exports.handler = async function (event) {
  if (event.httpMethod !== 'POST') {
    return reply(405, { error: 'Use POST' }, { allow: 'POST' });
  }

  let source = '';
  try {
    const body = JSON.parse(event.body || '{}');
    source = String(body.source || '').trim();
  } catch (err) {
    return reply(400, { error: 'Malformed JSON' });
  }

  if (SOURCES.indexOf(source) === -1) {
    return reply(400, { error: 'Unknown option', allowed: SOURCES });
  }

  const store = openStore(event);
  if (!store) {
    return reply(503, { error: 'Storage is not available in this environment' });
  }

  const key = 'vote/' + monthKey(new Date()) + '/' + source + '/' + randomUUID();

  try {
    await store.set(key, '1');
  } catch (err) {
    return reply(503, { error: 'Could not record the answer' });
  }

  return { statusCode: 204, headers: { 'cache-control': 'no-store' }, body: '' };
};
