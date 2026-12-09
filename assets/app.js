/* ──────────────────────────────────────────────────────────────
   After School Sites — interactions

   Scroll reveals, the page curtain, the sticky header, the FAQ
   accordion and the one-question survey. Everything degrades to
   a readable page with JavaScript off.
   ────────────────────────────────────────────────────────────── */

(function () {
  'use strict';

  var root = document.documentElement;
  var reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  var hasIO = 'IntersectionObserver' in window;

  /* ── page curtain ─────────────────────────────────────── */

  var veil = document.getElementById('veil');

  function clearIntro() {
    if (!veil) return;
    veil.classList.remove('is-intro', 'is-down');
  }

  clearIntro();
  window.addEventListener('pageshow', function (e) {
    if (e.persisted) clearIntro();
  });

  if (veil && !reduceMotion) {
    var internal = function (a) {
      if (!a || !a.getAttribute) return false;
      var href = a.getAttribute('href');
      if (!href || href.charAt(0) === '#') return false;
      if (a.target && a.target !== '_self') return false;
      if (a.hasAttribute('download')) return false;
      if (/^(mailto:|tel:|https?:\/\/|javascript:)/i.test(href)) return false;
      return /\.html?($|#|\?)/i.test(href);
    };

    document.addEventListener('click', function (e) {
      var a = e.target.closest ? e.target.closest('a') : null;
      if (!a || !internal(a)) return;
      if (e.metaKey || e.ctrlKey || e.shiftKey || e.altKey) return;

      e.preventDefault();
      var href = a.getAttribute('href');
      veil.classList.add('is-down');
      window.setTimeout(function () { window.location.href = href; }, 380);
    });
  }

  /* ── scroll reveals ───────────────────────────────────── */

  var reveals = Array.prototype.slice.call(
    document.querySelectorAll('.rise, .wipe, .draw, .stagger')
  );

  reveals.forEach(function (el) {
    var d = el.getAttribute('data-delay');
    if (d) el.style.setProperty('--d', d);
  });

  if (!hasIO || reduceMotion) {
    reveals.forEach(function (el) { el.classList.add('is-in'); });
  } else {
    var io = new IntersectionObserver(function (entries) {
      entries.forEach(function (entry) {
        if (!entry.isIntersecting) return;
        entry.target.classList.add('is-in');
        io.unobserve(entry.target);
      });
    }, { rootMargin: '0px 0px -10% 0px', threshold: 0.08 });

    reveals.forEach(function (el) { io.observe(el); });
  }

  /* ── header state ─────────────────────────────────────── */

  var head = document.getElementById('head');

  if (head) {
    var onScroll = function () {
      head.classList.toggle('is-stuck', window.scrollY > 12);
    };
    onScroll();
    window.addEventListener('scroll', onScroll, { passive: true });
  }

  /* ── mobile menu ──────────────────────────────────────── */

  var toggle = document.getElementById('navToggle');
  var links = document.getElementById('navLinks');

  if (toggle && links) {
    var setMenu = function (open) {
      links.classList.toggle('is-open', open);
      toggle.setAttribute('aria-expanded', String(open));
    };

    toggle.addEventListener('click', function () {
      setMenu(!links.classList.contains('is-open'));
    });

    links.addEventListener('click', function (e) {
      if (e.target.closest && e.target.closest('a')) setMenu(false);
    });

    document.addEventListener('keydown', function (e) {
      if (e.key === 'Escape') setMenu(false);
    });
  }

  /* ── gentle parallax on the framed mock ───────────────── */

  var art = document.querySelector('.hero__art');
  var frame = art ? art.querySelector('.frame') : null;

  if (frame && !reduceMotion && window.matchMedia('(min-width: 1081px)').matches) {
    var tick = false;
    window.addEventListener('scroll', function () {
      if (tick) return;
      tick = true;
      window.requestAnimationFrame(function () {
        var rect = art.getBoundingClientRect();
        var offset = Math.max(-26, Math.min(26, rect.top * -0.05));
        frame.style.transform = 'rotate(-1.1deg) translateY(' + offset + 'px)';
        tick = false;
      });
    }, { passive: true });
  }

  /* ── work previews ────────────────────────────────────────
     Each preview is the real page, rendered at 1280px and
     scaled down to the tile, so it reads like a screenshot and
     the whole tile stays one link.
     ──────────────────────────────────────────────────────── */

  var screens = Array.prototype.slice.call(document.querySelectorAll('.tile__screen'));

  if (screens.length) {
    var sizeTiles = function () {
      screens.forEach(function (screen) {
        var frame = screen.querySelector('iframe');
        if (!frame || !screen.clientWidth) return;
        var scale = Math.min(1, screen.clientWidth / 1280);
        frame.style.transform = 'scale(' + scale + ')';
        frame.style.height = Math.round(screen.clientHeight / scale) + 'px';
      });
    };

    sizeTiles();
    if ('ResizeObserver' in window) {
      var tileObserver = new ResizeObserver(sizeTiles);
      screens.forEach(function (s) { tileObserver.observe(s); });
    } else {
      window.addEventListener('resize', sizeTiles);
    }
  }

  /* ── one FAQ open at a time ───────────────────────────── */

  var faqs = Array.prototype.slice.call(document.querySelectorAll('.faq__item'));
  faqs.forEach(function (item) {
    item.addEventListener('toggle', function () {
      if (!item.open) return;
      faqs.forEach(function (other) { if (other !== item) other.open = false; });
    });
  });

  /* ── year ─────────────────────────────────────────────── */

  var y = String(new Date().getFullYear());
  ['year', 'year2'].forEach(function (id) {
    var el = document.getElementById(id);
    if (el) el.textContent = y;
  });

  /* ── "how did you hear about us?" ─────────────────────────
     Asked only after someone has actually decided to get in
     touch: the survey waits until the click has settled and the
     page has scrolled. Never a second time per visitor.
     ──────────────────────────────────────────────────────── */

  var survey = document.getElementById('survey');
  var triggers = document.querySelectorAll('[data-survey]');

  if (survey && triggers.length) {
    var ANSWERED_KEY = 'ass.heard';
    var SKIP_KEY = 'ass.heard.skipped';
    var DELAY = 7000;

    var thanks = survey.querySelector('#surveyThanks');
    var options = Array.prototype.slice.call(survey.querySelectorAll('input[name="heard"]'));
    var timer = null;
    var lastFocus = null;
    var answered = read(ANSWERED_KEY);

    function read(key) {
      try { return localStorage.getItem(key) || ''; } catch (e) { return ''; }
    }

    function write(key, value) {
      try { localStorage.setItem(key, value); } catch (e) { /* private mode */ }
    }

    function skipped() {
      try { return sessionStorage.getItem(SKIP_KEY) === '1'; } catch (e) { return false; }
    }

    function decorateLinks(source) {
      var body = 'Hi — I\'d like a site for my business.\n\nHow I heard about you: ' + source + '\n';
      var encoded = encodeURIComponent(body);

      document.querySelectorAll('a[href*="mailto:bhattiabdullah1959@gmail.com"][href*="subject="]').forEach(function (a) {
        a.href = 'mailto:bhattiabdullah1959@gmail.com?subject=Website%20enquiry&body=' + encoded;
      });
      document.querySelectorAll('a[href*="wa.me/61493326059"]').forEach(function (a) {
        a.href = 'https://wa.me/61493326059?text=' + encoded;
      });
    }

    if (answered) {
      options.forEach(function (o) { o.checked = o.value === answered; });
      decorateLinks(answered);
    }

    function openSurvey() {
      if (!survey.hidden) return;
      lastFocus = document.activeElement;
      survey.hidden = false;
      (survey.querySelector('input:checked') || options[0]).focus();
    }

    function closeSurvey() {
      if (survey.hidden) return;
      survey.hidden = true;
      if (!answered) {
        try { sessionStorage.setItem(SKIP_KEY, '1'); } catch (e) { /* ignore */ }
      }
      if (lastFocus && lastFocus.focus) lastFocus.focus();
    }

    triggers.forEach(function (btn) {
      btn.addEventListener('click', function (e) {
        if (answered || skipped() || reduceMotion) return;

        /* let the anchor do its scrolling first, then wait */
        if (btn.getAttribute('href') === '#contact') {
          e.preventDefault();
          var target = document.getElementById('contact');
          if (target) target.scrollIntoView({ behavior: 'smooth', block: 'start' });
          if (history.replaceState) history.replaceState(null, '', '#contact');
        }

        clearTimeout(timer);
        timer = window.setTimeout(openSurvey, DELAY);
      });
    });

    document.addEventListener('keydown', function (e) {
      if (e.key === 'Escape' && !survey.hidden) closeSurvey();
    });

    options.forEach(function (o) {
      o.addEventListener('change', function () {
        answered = o.value;
        write(ANSWERED_KEY, answered);
        decorateLinks(answered);

        /* Counted server-side for the monthly email. If the site is still a
           drag-and-drop deploy there is no function to answer, and that is
           fine — the answer is already saved above either way. */
        fetch('/api/heard', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ source: answered }),
          keepalive: true
        }).catch(function () { /* offline, or not deployed yet */ });

        if (thanks) thanks.textContent = 'Thanks — that tells me where to put the next flyer.';
        window.setTimeout(closeSurvey, 1200);
      });
    });

    survey.querySelectorAll('[data-survey-close]').forEach(function (el) {
      el.addEventListener('click', closeSurvey);
    });
  }
})();
