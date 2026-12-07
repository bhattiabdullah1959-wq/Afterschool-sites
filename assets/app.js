/* After School Sites — interactions */

(function () {
  'use strict';

  var reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

  /* ── reveal on scroll ─────────────────────────────────── */
  var revealEls = document.querySelectorAll('.reveal');

  revealEls.forEach(function (el) {
    var d = el.getAttribute('data-delay');
    if (d) el.style.setProperty('--d', d);
  });

  if (reduceMotion || !('IntersectionObserver' in window)) {
    revealEls.forEach(function (el) { el.classList.add('is-in'); });
  } else {
    var io = new IntersectionObserver(function (entries) {
      entries.forEach(function (entry) {
        if (entry.isIntersecting) {
          entry.target.classList.add('is-in');
          io.unobserve(entry.target);
        }
      });
    }, { rootMargin: '0px 0px -8% 0px', threshold: 0.12 });

    revealEls.forEach(function (el) { io.observe(el); });
  }

  /* ── sticky nav state ─────────────────────────────────── */
  var nav = document.getElementById('nav');
  var onScroll = function () {
    if (window.scrollY > 24) nav.classList.add('is-stuck');
    else nav.classList.remove('is-stuck');
  };
  onScroll();
  window.addEventListener('scroll', onScroll, { passive: true });

  /* ── mobile menu ──────────────────────────────────────── */
  var toggle = document.getElementById('navToggle');
  var links = document.querySelector('.nav__links');

  if (toggle && links) {
    toggle.addEventListener('click', function () {
      var open = links.classList.toggle('is-open');
      toggle.setAttribute('aria-expanded', String(open));
    });

    links.addEventListener('click', function (e) {
      if (e.target.tagName === 'A') {
        links.classList.remove('is-open');
        toggle.setAttribute('aria-expanded', 'false');
      }
    });
  }

  /* ── cursor spotlight ─────────────────────────────────── */
  var spot = document.querySelector('.spotlight');
  var hasFinePointer = window.matchMedia('(hover: hover) and (pointer: fine)').matches;

  if (spot && hasFinePointer && !reduceMotion) {
    var sx = window.innerWidth / 2;
    var sy = window.innerHeight / 2;
    var cx = sx;
    var cy = sy;
    var raf = null;

    document.body.classList.add('has-pointer');

    var render = function () {
      cx += (sx - cx) * 0.09;
      cy += (sy - cy) * 0.09;
      spot.style.transform = 'translate3d(' + cx + 'px,' + cy + 'px,0)';
      if (Math.abs(sx - cx) > 0.4 || Math.abs(sy - cy) > 0.4) {
        raf = requestAnimationFrame(render);
      } else {
        raf = null;
      }
    };

    window.addEventListener('pointermove', function (e) {
      sx = e.clientX;
      sy = e.clientY;
      if (!raf) raf = requestAnimationFrame(render);
    }, { passive: true });
  }

  /* ── card light follow ────────────────────────────────── */
  document.querySelectorAll('.card').forEach(function (card) {
    card.addEventListener('pointermove', function (e) {
      var r = card.getBoundingClientRect();
      card.style.setProperty('--mx', (e.clientX - r.left) + 'px');
      card.style.setProperty('--my', (e.clientY - r.top) + 'px');
    });
  });

  /* ── hero mockup parallax ─────────────────────────────── */
  var mock = document.getElementById('mock');
  if (mock && hasFinePointer && !reduceMotion) {
    var visual = mock.closest('.hero__visual');
    visual.addEventListener('pointermove', function (e) {
      var r = visual.getBoundingClientRect();
      var px = (e.clientX - r.left) / r.width - 0.5;
      var py = (e.clientY - r.top) / r.height - 0.5;
      mock.style.transform =
        'rotateY(' + (-9 + px * 7) + 'deg) rotateX(' + (4 - py * 6) + 'deg) translateZ(0)';
    });
    visual.addEventListener('pointerleave', function () {
      mock.style.transform = '';
    });
  }

  /* ── number counters ──────────────────────────────────── */
  var counters = document.querySelectorAll('[data-count]');

  if (counters.length) {
    var animate = function (el) {
      var target = parseInt(el.getAttribute('data-count'), 10);
      var suffix = el.getAttribute('data-suffix') || '';
      var dur = 1100;
      var start = null;

      if (reduceMotion) {
        el.textContent = target + suffix;
        return;
      }

      var tick = function (ts) {
        if (start === null) start = ts;
        var p = Math.min((ts - start) / dur, 1);
        var eased = 1 - Math.pow(1 - p, 3);
        el.textContent = Math.round(target * eased) + suffix;
        if (p < 1) requestAnimationFrame(tick);
      };

      requestAnimationFrame(tick);
    };

    if ('IntersectionObserver' in window) {
      var cio = new IntersectionObserver(function (entries) {
        entries.forEach(function (entry) {
          if (entry.isIntersecting) {
            animate(entry.target);
            cio.unobserve(entry.target);
          }
        });
      }, { threshold: 0.6 });

      counters.forEach(function (el) { cio.observe(el); });
    } else {
      counters.forEach(animate);
    }
  }

  /* ── single-open accordion ────────────────────────────── */
  var items = document.querySelectorAll('.faq__item');
  items.forEach(function (item) {
    item.addEventListener('toggle', function () {
      if (!item.open) return;
      items.forEach(function (other) {
        if (other !== item) other.open = false;
      });
    });
  });

  /* ── year ─────────────────────────────────────────────── */
  var year = document.getElementById('year');
  if (year) year.textContent = String(new Date().getFullYear());

  /* ── "how did you hear about us?" ─────────────────────── */
  var survey = document.getElementById('survey');
  var triggers = document.querySelectorAll('[data-survey]');

  if (survey && triggers.length) {
    var SEEN_KEY = 'ass.heard';
    var SKIP_KEY = 'ass.heard.skipped';
    var DELAY = 3000;

    var card = survey.querySelector('.survey__card');
    var thanks = survey.querySelector('#surveyThanks');
    var options = Array.prototype.slice.call(survey.querySelectorAll('input[name="heard"]'));
    var timer = null;
    var lastFocus = null;
    var answered = read(SEEN_KEY);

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
      document.body.classList.add('has-survey');
      var pick = survey.querySelector('input:checked') || options[0];
      if (pick) pick.focus();
      else if (card) card.focus();
    }

    function closeSurvey() {
      if (survey.hidden) return;
      survey.hidden = true;
      document.body.classList.remove('has-survey');
      if (!answered) {
        try { sessionStorage.setItem(SKIP_KEY, '1'); } catch (e) { /* ignore */ }
      }
      if (lastFocus && lastFocus.focus) lastFocus.focus();
    }

    triggers.forEach(function (btn) {
      btn.addEventListener('click', function () {
        if (answered || skipped()) return;
        clearTimeout(timer);
        timer = setTimeout(openSurvey, DELAY);
      });
    });

    options.forEach(function (o) {
      o.addEventListener('change', function () {
        answered = o.value;
        write(SEEN_KEY, answered);
        decorateLinks(answered);

        /* Counted server-side for the monthly email. If the site is still a
           drag-and-drop deploy there is no function to answer, and that is
           fine — the answer is already saved above either way. */
        try {
          fetch('/api/heard', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ source: answered }),
            keepalive: true
          }).catch(function () { /* offline or not deployed yet */ });
        } catch (e) { /* ignore */ }
        if (thanks) thanks.textContent = 'Thanks — that tells me where to put the next flyer.';
        setTimeout(closeSurvey, 1100);
      });
    });

    survey.querySelectorAll('[data-survey-close]').forEach(function (el) {
      el.addEventListener('click', closeSurvey);
    });

    document.addEventListener('keydown', function (e) {
      if (e.key === 'Escape' && !survey.hidden) closeSurvey();
    });
  }
})();
