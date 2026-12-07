/* ──────────────────────────────────────────────────────────
   heard-report — emails the "how did you hear about us?" results
   at the end of every month.

   Runs at 09:00 UTC on the 1st, which is 7–8pm in Melbourne, and
   covers the month that just finished.

     RESEND_API_KEY   required to send (resend.com, free tier)
     SURVEY_TO        optional, defaults to bhattiabdullah1959@gmail.com
     SURVEY_FROM      optional, defaults to Resend's test sender. Set a
                      verified address once a domain exists.

   The votes themselves live in Netlify Blobs, so a month where the
   email fails is not lost — fix the key and the numbers are still here.
   ────────────────────────────────────────────────────────── */

const SOURCES = ['Flyer', 'Word of mouth', 'Google', 'Social media', 'Other'];
const STORE_NAME = 'heard';

let cachedStore = null;

/* Functions v1 (`exports.handler`) run in Netlify's Lambda compatibility
   mode, which does not put the Blobs context in the environment. Without
   connectLambda getStore() throws and the summary can never be built.

   Default (eventual) consistency on purpose: strong-consistency reads need
   an uncachedEdgeURL that compatibility mode does not provide. */
function openStore(event) {
  if (cachedStore) return cachedStore;

  try {
    const { connectLambda, getStore } = require('@netlify/blobs');
    if (event && event.blobs) connectLambda(event);
    cachedStore = getStore(STORE_NAME);
  } catch (err) {
    console.error('[heard-report] blob store unavailable:', err && err.message);
    cachedStore = null;
  }

  return cachedStore;
}

/* The month that just ended, on Melbourne's calendar rather than UTC's. */
function previousMonth(now) {
  const thisMonth = new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Australia/Melbourne',
    year: 'numeric',
    month: '2-digit'
  }).format(now);
  const parts = thisMonth.split('-').map(Number);
  const previous = new Date(Date.UTC(parts[0], parts[1] - 2, 1));
  return { year: previous.getUTCFullYear(), month: previous.getUTCMonth() + 1 };
}

function stampOf(when) {
  return when.year + '-' + String(when.month).padStart(2, '0');
}

function titleOf(when) {
  return new Intl.DateTimeFormat('en-AU', {
    timeZone: 'UTC',
    month: 'long',
    year: 'numeric'
  }).format(new Date(Date.UTC(when.year, when.month - 1, 1)));
}

/* Keys look like vote/2026-11/Flyer/<random>; counting names is enough. */
async function countVotes(store, prefix) {
  const counts = {};
  SOURCES.forEach(function (source) { counts[source] = 0; });

  const page = await store.list({ prefix: prefix });
  ((page && page.blobs) || []).forEach(function (blob) {
    const source = String(blob.key || '').split('/')[2];
    if (source in counts) counts[source] += 1;
  });

  return counts;
}

function sumOf(counts) {
  return SOURCES.reduce(function (sum, key) { return sum + counts[key]; }, 0);
}

function render(title, counts, allTime) {
  const monthTotal = sumOf(counts);
  const lines = ['How people found After School Sites — ' + title, ''];

  if (!monthTotal) {
    lines.push('No answers were recorded this month.');
  } else {
    SOURCES.forEach(function (source) {
      const n = counts[source];
      const share = Math.round((n / monthTotal) * 100);
      lines.push('  ' + source.padEnd(14, '.') + ' ' + String(n).padStart(3) + '   ' + share + '%');
    });
    lines.push('', '  Total answers: ' + monthTotal);
  }

  lines.push('', 'All time: ' + sumOf(allTime) + ' answers since the survey went live.');
  lines.push('', 'No names, emails or IP addresses are stored — only the option picked.');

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

exports.handler = async function (event) {
  const store = openStore(event);
  if (!store) {
    console.error('[heard-report] no blob store available; cannot build the summary');
    return { statusCode: 500, body: 'Storage unavailable' };
  }

  const month = previousMonth(new Date());
  const stamp = stampOf(month);
  const title = titleOf(month);

  const monthCounts = await countVotes(store, 'vote/' + stamp + '/');
  const allCounts = await countVotes(store, 'vote/');
  const answers = sumOf(monthCounts);

  const result = await sendEmail(
    'After School Sites — how people found you in ' + title,
    render(title, monthCounts, allCounts)
  );

  if (!result.sent) {
    console.error('[heard-report] summary not emailed:', result.reason);
  } else {
    console.log('[heard-report] sent ' + stamp + ' summary to ' + result.to + ' (' + answers + ' answers)');
  }

  return {
    statusCode: 200,
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ emailed: result.sent, reason: result.reason, month: stamp, answers: answers })
  };
};

exports.render = render;
exports.previousMonth = previousMonth;
exports.SOURCES = SOURCES;
