/* ──────────────────────────────────────────────────────────
   After School Sites — chat widget front end

   Sends messages to /api/chat. The API key never lives here:
   the endpoint is a server-side function (see netlify/functions/chat.js).
   If the endpoint isn't deployed yet, the widget says so and offers email.
   ────────────────────────────────────────────────────────── */
(function () {
  'use strict';

  var ENDPOINT = '/api/chat';
  var EMAIL = 'bhattiabdullah1959@gmail.com';
  var GREETING =
    "Hi — I'm Schola, the assistant on After School Sites. Ask about pricing, the Launch kit, " +
    "or what a site for your business would include.";

  var SUGGESTIONS = [
    'How much for a menu site?',
    'What is in the Launch kit?',
    'How long does it take?'
  ];

  var history = [];
  var busy = false;
  var built = false;
  var capped = false;

  var launch = document.createElement('button');
  launch.className = 'chat-launch';
  launch.type = 'button';
  launch.setAttribute('aria-expanded', 'false');
  launch.setAttribute('aria-controls', 'chatPanel');
  launch.innerHTML =
    '<svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true">' +
    '<path d="M21 11.5a8.5 8.5 0 0 1-12.3 7.6L3 21l1.9-5.7A8.5 8.5 0 1 1 21 11.5Z" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linejoin="round"/></svg>' +
    '<span>Ask Schola</span>';

  var panel = document.createElement('div');
  panel.className = 'chat-panel';
  panel.id = 'chatPanel';
  panel.setAttribute('role', 'dialog');
  panel.setAttribute('aria-label', 'Chat with Schola about a website');
  panel.innerHTML =
    '<div class="chat-head">' +
      '<span class="chat-head__dot" aria-hidden="true"></span>' +
      '<div><b>Schola</b><span>Prices, builds and the launch offer — answered properly</span></div>' +
      '<button class="chat-close" type="button" aria-label="Close chat">&times;</button>' +
    '</div>' +
    '<div class="chat-log" id="chatLog" role="log" aria-live="polite" aria-relevant="additions"></div>' +
    '<div class="chat-chips" id="chatChips"></div>' +
    '<form class="chat-form" id="chatForm">' +
      '<input class="chat-input" id="chatInput" type="text" autocomplete="off" placeholder="Type a question…" aria-label="Your message" maxlength="500" />' +
      '<button class="chat-send" type="submit" aria-label="Send">' +
        '<svg viewBox="0 0 24 24" width="17" height="17" aria-hidden="true"><path d="M4 12h15M13 6l6 6-6 6" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg>' +
      '</button>' +
    '</form>' +
    '<p class="chat-note">If I\'m not around, email ' + EMAIL + ' and I\'ll answer properly.</p>';

  document.body.appendChild(panel);
  document.body.appendChild(launch);

  var log = panel.querySelector('#chatLog');
  var chips = panel.querySelector('#chatChips');
  var form = panel.querySelector('#chatForm');
  var input = panel.querySelector('#chatInput');
  var send = panel.querySelector('.chat-send');
  var close = panel.querySelector('.chat-close');

  function bubble(text, mine) {
    var el = document.createElement('div');
    el.className = 'chat-msg' + (mine ? ' chat-msg--me' : '');
    el.textContent = text;
    log.appendChild(el);
    log.scrollTop = log.scrollHeight;
    return el;
  }

  function linkBubble(html) {
    var el = document.createElement('div');
    el.className = 'chat-msg';
    el.innerHTML = html;
    log.appendChild(el);
    log.scrollTop = log.scrollHeight;
    return el;
  }

  function renderChips() {
    chips.innerHTML = '';
    SUGGESTIONS.forEach(function (text) {
      var b = document.createElement('button');
      b.type = 'button';
      b.className = 'chat-chip';
      b.textContent = text;
      b.addEventListener('click', function () {
        input.value = text;
        form.requestSubmit ? form.requestSubmit() : form.dispatchEvent(new Event('submit', { cancelable: true }));
      });
      chips.appendChild(b);
    });
  }

  function build() {
    if (built) return;
    built = true;
    bubble(GREETING, false);
    renderChips();
    history.push({ role: 'assistant', content: GREETING });
  }

  function open() {
    build();
    panel.classList.add('is-open');
    launch.setAttribute('aria-expanded', 'true');
    setTimeout(function () { input.focus(); }, 60);
  }

  function shut() {
    panel.classList.remove('is-open');
    launch.setAttribute('aria-expanded', 'false');
    launch.focus();
  }

  /* Tuck the launcher away while the work previews are on screen, so it
     never sits over the bottom-right card. It comes back after. */
  var zones = [document.getElementById('work'), document.querySelector('.ex-list')].filter(Boolean);
  if (zones.length && 'IntersectionObserver' in window) {
    var covering = new Set();
    var zoneIO = new IntersectionObserver(function (entries) {
      entries.forEach(function (e) {
        if (e.isIntersecting && e.intersectionRatio > 0.1) covering.add(e.target);
        else covering.delete(e.target);
      });
      launch.classList.toggle('is-tucked', covering.size > 0);
    }, { threshold: [0, 0.1, 0.4] });
    zones.forEach(function (z) { zoneIO.observe(z); });
  }

  launch.addEventListener('click', function () {
    panel.classList.contains('is-open') ? shut() : open();
  });
  close.addEventListener('click', shut);
  document.addEventListener('keydown', function (e) {
    if (e.key === 'Escape' && panel.classList.contains('is-open')) shut();
  });

  function offlineNotice() {
    linkBubble(
      'The chat isn\'t connected yet. ' +
      'In the meantime, email <a href="mailto:' + EMAIL + '">' + EMAIL + '</a> or ' +
      '<a href="https://wa.me/61493326059" target="_blank" rel="noopener">message me on WhatsApp</a>.'
    );
  }

  function limitNotice() {
    capped = true;
    linkBubble(
      'That\'s the limit on this chat for today — a few questions per visitor, so a public page ' +
      'can\'t run up an API bill. It resets tomorrow. Email <a href="mailto:' + EMAIL + '">' + EMAIL + '</a> ' +
      'or <a href="https://wa.me/61493326059" target="_blank" rel="noopener">message me on WhatsApp</a> and I\'ll answer there.'
    );
  }

  form.addEventListener('submit', function (e) {
    e.preventDefault();
    if (busy) return;

    var text = input.value.trim();
    if (!text) return;

    if (capped) {
      bubble(text, true);
      input.value = '';
      limitNotice();
      return;
    }

    bubble(text, true);
    history.push({ role: 'user', content: text });
    input.value = '';
    busy = true;
    send.disabled = true;
    chips.innerHTML = '';

    var pending = bubble('…', false);

    fetch(ENDPOINT, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ messages: history.slice(-10) })
    })
      .then(function (res) {
        if (res.status === 429) {
          var stopped = new Error('Daily limit');
          stopped.code = 'limit';
          throw stopped;
        }
        if (!res.ok) throw new Error('HTTP ' + res.status);
        return res.json();
      })
      .then(function (data) {
        var reply = (data && data.reply ? String(data.reply) : '').trim();
        pending.remove();
        if (!reply) throw new Error('Empty reply');
        bubble(reply, false);
        history.push({ role: 'assistant', content: reply });
      })
      .catch(function (err) {
        pending.remove();
        if (err && err.code === 'limit') {
          limitNotice();
        } else {
          offlineNotice();
        }
      })
      .then(function () {
        busy = false;
        send.disabled = false;
        input.focus();
      });
  });
})();
