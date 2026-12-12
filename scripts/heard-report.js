/* ──────────────────────────────────────────────────────────
   Monthly survey email — run by .github/workflows/heard-report.yml

   WHY A GITHUB ACTION: Gmail SMTP needs a Node runtime, and Pages
   Functions cannot open an SMTP connection. So the numbers come from
   /api/heard-report on the live site, and this script sends them.

   Environment (GitHub → Settings → Secrets and variables → Actions):
     REPORT_URL         https://your-site.pages.dev/api/heard-report
     REPORT_TOKEN       the same value as REPORT_TOKEN in Pages
     EMAIL_USER         your Gmail address
     EMAIL_APP_PASSWORD a Google App Password for that account
     EMAIL_TO           optional, defaults to EMAIL_USER

   Run by hand: REPORT_URL=… REPORT_TOKEN=… EMAIL_USER=… \
                EMAIL_APP_PASSWORD=… node scripts/heard-report.js
   Add DRY_RUN=1 to print the text and send nothing.
   ────────────────────────────────────────────────────────── */

const nodemailer = require('nodemailer');

function render(report) {
  const month = report.month;
  const lines = ['How people found After School Sites — ' + month.title, ''];

  if (!month.total) {
    lines.push('No answers were recorded this month.');
  } else {
    report.sources.forEach(function (source) {
      const n = month.counts[source] || 0;
      const share = Math.round((n / month.total) * 100);
      lines.push('  ' + source.padEnd(14, '.') + ' ' + String(n).padStart(3) + '   ' + share + '%');
    });
    lines.push('', '  Total answers: ' + month.total);
  }

  lines.push('', 'All time: ' + report.allTime.total + ' answers since the survey went live.');
  lines.push('', 'No names, emails or IP addresses are stored — only the option picked.');

  return lines.join('\n');
}

async function main() {
  const url = process.env.REPORT_URL || '';
  const token = process.env.REPORT_TOKEN || '';
  const user = process.env.EMAIL_USER || '';
  const pass = process.env.EMAIL_APP_PASSWORD || '';
  const to = process.env.EMAIL_TO || user;

  if (!url || !token) {
    throw new Error('REPORT_URL and REPORT_TOKEN must be set');
  }

  const endpoint = url + (url.includes('?') ? '&' : '?') + 'token=' + encodeURIComponent(token);
  const res = await fetch(endpoint);
  const report = await res.json().catch(function () { return {}; });

  if (!res.ok) {
    throw new Error('Report endpoint returned ' + res.status + ': ' + JSON.stringify(report));
  }

  const text = render(report);
  console.log(text);

  if (process.env.DRY_RUN) {
    console.log('\nDRY_RUN set — no email sent.');
    return;
  }

  if (!user || !pass) {
    throw new Error('EMAIL_USER and EMAIL_APP_PASSWORD must be set');
  }

  const transport = nodemailer.createTransport({
    host: process.env.SMTP_HOST || 'smtp.gmail.com',
    port: Number(process.env.SMTP_PORT) || 587,
    secure: false,
    /* Google shows the App Password as four groups of four; spaces are reading aids. */
    auth: { user: user.trim(), pass: String(pass).replace(/\s+/g, '') },
    connectionTimeout: 10000,
    greetingTimeout: 10000
  });

  const info = await transport.sendMail({
    from: '"After School Sites" <' + user + '>',
    to: to,
    subject: 'After School Sites — how people found you in ' + report.month.title,
    text: text
  });

  console.log('Sent to ' + to + ' (' + report.month.total + ' answers this month, id ' + (info && info.messageId) + ')');
}

main().catch(function (err) {
  console.error('Monthly report failed:', err && err.message);
  process.exit(1);
});
