/* ──────────────────────────────────────────────────────────
   heard-report — emails the "how did you hear about us?" results
   to the owner at the end of every month.

   Runs at 09:00 UTC on the 1st of each month, which is 7–8pm in
   Melbourne depending on daylight saving, and reports the month that
   just finished.

   Environment variables:
     RESEND_API_KEY   required to actually send (resend.com, free tier)
     SURVEY_TO        optional, defaults to bhattiabdullah1959@gmail.com
     SURVEY_FROM      optional, defaults to Resend's test sender. Set this
                      to something@yourdomain once a domain is verified.

   If the key is missing the summary is still written to Netlify Blobs
   under report/<YYYY-MM>.txt and logged, so a month of answers is never
   lost while the email side is being set up.
   ────────────────────────────────────────────────────────── */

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

function melbourneDate(date) {
  const parts = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Australia/Melbourne',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit'
  }).format(date);
  const bits = parts.split('-').map(Number);
  return { year: bits[0], month: bits[1], day: bits[2] };
}

/* The month that just ended, in Melbourne terms. */
function previousMonth(now) {
  const today = melbourneDate(now);
  const firstOfThisMonth = new Date(Date.UTC(today.year, today.month - 1, 1));
  const previous = new Date(Date.UTC(firstOfThisMonth.getUTCFullYear(), firstOfThisMonth.getUTCMonth() - 1, 1));
  return { year: previous.getUTCFullYear(), month: previous.getUTCMonth() + 1 };
}

function monthStamp(year, month) {
  return year + '-' + String(month).padStart(2, '0');
}

function monthTitle(year, month) {
  return new Intl.DateTimeFormat('en-AU', {
    timeZone: 'UTC',
    month: 'long',
    year: 'numeric'
  }).format(new Date(Date.UTC(year, month - 1, 1)));
}

/* Counts votes by reading key names only — the values are never needed. */
async function countVotes(store, prefix) {
  const counts = {};
  SOURCES.forEach(function (source) { counts[source] = 0; });

  let cursor;
  let guard = 0;

  do {
    let page;
    try {
      page = cursor ? await store.list({ prefix: prefix, cursor: cursor }) : await store.list({ prefix: prefix });
    } catch (err) {
      try {
        page = await store.list({ prefix: prefix });
      } catch (inner) {
        return counts;
      }
    }

    const blobs = (page && page.blobs) || [];
    blobs.forEach(function (blob) {
      const parts = String(blob.key || '').split('/');
      const source = parts[2];
      if (counts[source] === undefined) counts[source] = 0;
      counts[source] += 1;
    });

    cursor = page && page.cursor ? page.cursor : null;
    guard += 1;
  } while (cursor && guard < 50);

  return counts;
}

function total(counts) {
  return Object.keys(counts).reduce(function (sum, key) { return sum + counts[key]; }, 0);
}

function render(title, counts, allTime) {
  const monthTotal = total(counts);
  const lines = [];

  lines.push('How people found After School Sites — ' + title);
  lines.push('');

  if (!monthTotal) {
    lines.push('No answers were recorded this month.');
  } else {
    SOURCES.forEach(function (source) {
      const n = counts[source] || 0;
      const share = monthTotal ? Math.round((n / monthTotal) * 100) : 0;
      lines.push('  ' + source.padEnd(14, '.') + ' ' + String(n).padStart(3) + '   ' + share + '%');
    });
    lines.push('');
    lines.push('  Total answers: ' + monthTotal);
  }

  lines.push('');
  lines.push('All time: ' + total(allTime) + ' answers since the survey went live.');

  const best = SOURCES.slice().sort(function (a, b) { return (counts[b] || 0) - (counts[a] || 0); })[0];
  if (monthTotal && counts[best] > 0) {
    lines.push('');
    lines.push('Most common this month: ' + best + ' (' + counts[best] + ').');
  }

  lines.push('');
  lines.push('No names, emails or IP addresses are stored — only the option picked.');
  lines.push('These numbers come from Netlify Blobs, so they survive redeploys.');

  return lines.join('\n');
}

async function sendEmail(subject, text) {
  const apiKey = process.env.RESEND_API_KEY;
  const to = process.env.SURVEY_TO || 'bhattiabdullah1959@gmail.com';
  const from = process.env.SURVEY_FROM || 'After School Sites <onboarding@resend.dev>';

  if (!apiKey) return { sent: false, reason: 'RESEND_API_KEY is not set' };

  try {
    const res = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: {
        Authorization: 'Bearer ' + apiKey,
        'content-type': 'application/json'
      },
      body: JSON.stringify({ from: from, to: [to], subject: subject, text: text })
    });

    if (!res.ok) {
      const detail = await res.text();
      return { sent: false, reason: 'Resend HTTP ' + res.status + ': ' + String(detail).slice(0, 300) };
    }

    return { sent: true, to: to };
  } catch (err) {
    return { sent: false, reason: 'Resend request failed: ' + err.message };
  }
}

exports.config = { schedule: '0 9 1 * *' };

exports.handler = async function () {
  const store = await getStore();
  if (!store) {
    console.error('[heard-report] no blob store available; cannot build the summary');
    return { statusCode: 500, body: 'Storage unavailable' };
  }

  const previous = previousMonth(new Date());
  const stamp = monthStamp(previous.year, previous.month);
  const title = monthTitle(previous.year, previous.month);

  const monthCounts = await countVotes(store, 'vote/' + stamp + '/');
  const allCounts = await countVotes(store, 'vote/');
  const text = render(title, monthCounts, allCounts);
  const subject = 'After School Sites — how people found you in ' + title;

  const result = await sendEmail(subject, text);

  if (!result.sent) {
    console.error('[heard-report] summary not emailed:', result.reason);
    try {
      await store.set('report/' + stamp + '.txt', text);
    } catch (err) {
      /* nothing else to do; the log line above is the record */
    }
    return {
      statusCode: 200,
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ emailed: false, reason: result.reason, month: stamp, answers: total(monthCounts) })
    };
  }

  console.log('[heard-report] sent ' + stamp + ' summary to ' + result.to + ' (' + total(monthCounts) + ' answers)');

  return {
    statusCode: 200,
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ emailed: true, to: result.to, month: stamp, answers: total(monthCounts) })
  };
};

exports.render = render;
exports.previousMonth = previousMonth;
exports.SOURCES = SOURCES;
