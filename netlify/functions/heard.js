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

let storePromise = null;

async function getStore() {
  if (!storePromise) {
    storePromise = (async function () {
      try {
        const { getStore } = require('@netlify/blobs');
        try {
          return getStore({ name: STORE_NAME, consistency: 'strong' });
        } catch (err) {
          return getStore(STORE_NAME);
        }
      } catch (err) {
        return null;
      }
    })();
  }
  return storePromise;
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

  const store = await getStore();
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

exports.SOURCES = SOURCES;
