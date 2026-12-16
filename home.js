/* Portfolio v2 (home.html): menu, current section, entrance, case studies and the contact form. No dependencies. */
(function () {
  'use strict';
  const $ = (s, el = document) => el.querySelector(s), $$ = (s, el = document) => [...el.querySelectorAll(s)];

  // links to the 3D desk's sections from when it was the home page
  const old = { '#timeline': '#experience', '#work': '#projects', '#stack': '#skills' }[location.hash];
  if (location.hash === '#lab') { location.replace('/room#lab'); return; }
  if (old) location.replace(old);

  /* ---------- header ---------- */
  const top = $('#top'), nav = $('#nav'), menu = $('.menu-btn');
  const setMenu = open => { nav.classList.toggle('open', open); menu.setAttribute('aria-expanded', String(open)); };
  menu.addEventListener('click', () => setMenu(!nav.classList.contains('open')));
  nav.addEventListener('click', e => { if (e.target.closest('a')) setMenu(false); });
  addEventListener('keydown', e => { if (e.key === 'Escape' && nav.classList.contains('open')) { setMenu(false); menu.focus(); } });

  const sections = $$('[data-nav]'), links = $$('a[href^="#"]', nav);
  let queued = false;
  function onScroll() {
    queued = false;
    top.classList.toggle('stuck', scrollY > 8);
    // the last section whose top has passed the upper third; at the very bottom, the last one
    const end = innerHeight + scrollY >= document.documentElement.scrollHeight - 4;
    let now = sections[0];
    const y = s => s.getBoundingClientRect().top;
    // About and Skills sit side by side on wide screens: the first counts, unless the other was asked for
    for (const s of sections) if (y(s) <= innerHeight * .34 && y(s) > y(now) + 2) now = s;
    const peer = location.hash && sections.find(s => '#' + s.id === location.hash);
    if (peer && peer !== now && Math.abs(y(peer) - y(now)) < 2) now = peer;
    if (end) now = sections[sections.length - 1];
    for (const a of links) a.hash === '#' + now.id ? a.setAttribute('aria-current', 'true') : a.removeAttribute('aria-current');
  }
  const queue = () => { if (!queued) { queued = true; requestAnimationFrame(onScroll); } };
  addEventListener('scroll', queue, { passive: true });
  addEventListener('resize', queue);
  addEventListener('hashchange', queue);
  onScroll();

  /* ---------- entrance ---------- */
  const reveals = $$('.reveal');
  if ('IntersectionObserver' in window) {
    const io = new IntersectionObserver(es => es.forEach(e => { if (e.isIntersecting) { e.target.classList.add('in'); io.unobserve(e.target); } }), { rootMargin: '0px 0px -6% 0px' });
    reveals.forEach(el => io.observe(el));
  } else reveals.forEach(el => el.classList.add('in'));
  addEventListener('beforeprint', () => reveals.forEach(el => el.classList.add('in')));

  /* ---------- case studies: native dialogs, so focus and Escape are handled by the browser ---------- */
  $$('[data-case]').forEach(b => b.addEventListener('click', () => { const d = document.getElementById(b.dataset.case); d.showModal(); d.scrollTop = 0; }));
  $$('dialog.case').forEach(d => d.addEventListener('click', e => {
    if (e.target.closest('.case-x')) return d.close();
    if (e.target !== d) return;
    const r = d.getBoundingClientRect();   // a click on the backdrop lands on the dialog but outside its box
    if (e.clientX < r.left || e.clientX > r.right || e.clientY < r.top || e.clientY > r.bottom) d.close();
  }));

  /* ---------- contact form: the same rules as lib/contact.js, which has the final say ---------- */
  const form = $('#contactForm'), status = $('p[role="status"]', form), btn = $('button[type="submit"]', form);
  const NAMES = ['name', 'email', 'subject', 'message'];
  const val = n => form.elements[n].value.trim();
  function check(n) {
    const v = val(n);
    if (n === 'name') return v ? '' : 'Please enter your name.';
    if (n === 'email') return !v ? 'Please enter your email address.' : /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v) ? '' : 'Please enter a valid email address, like name@example.com.';
    if (n === 'subject') return v ? '' : 'Please add a subject.';
    return !v ? 'Please write a message.' : v.length < 10 ? 'Please write at least 10 characters.' : '';
  }
  function show(n, msg) {
    form.elements[n].setAttribute('aria-invalid', String(!!msg));
    $('#e-' + n).textContent = msg || '';
  }
  function say(msg, bad) { status.classList.toggle('bad', !!bad); status.textContent = msg; }
  NAMES.forEach(n => form.elements[n].addEventListener('input', () => { if (form.elements[n].getAttribute('aria-invalid') === 'true') show(n, check(n)); }));

  form.addEventListener('submit', async e => {
    e.preventDefault();
    if (btn.disabled) return;
    say('');
    NAMES.forEach(n => show(n, check(n)));
    const first = NAMES.find(check);
    if (first) return form.elements[first].focus();

    btn.disabled = true; $('span', btn).textContent = 'Sending…';
    const direct = ' You can also email prathpatil3@gmail.com.';
    const ctl = new AbortController(), timer = setTimeout(() => ctl.abort(), 20000);
    try {
      const res = await fetch('/api/contact', {
        method: 'POST', headers: { 'Content-Type': 'application/json' }, signal: ctl.signal,
        body: JSON.stringify(Object.fromEntries([...NAMES, 'website'].map(n => [n, form.elements[n].value]))),
      });
      const out = await res.json().catch(() => null);
      if (res.ok && out && out.ok) { form.reset(); say('Message sent. Thanks for reaching out, I’ll reply by email soon.'); }
      else {
        const fields = (out && out.fields) || {};
        NAMES.forEach(n => show(n, fields[n]));
        const bad = NAMES.find(n => fields[n]);
        if (bad) form.elements[bad].focus();
        const msg = (out && out.error) || 'Something went wrong, so your message may not have been sent.';
        say(bad || (out && out.duplicate) ? msg : msg + direct, true);
      }
    } catch (_) {
      say('I couldn’t confirm that your message was sent. Check your connection and try again.' + direct, true);
    } finally {
      clearTimeout(timer);
      btn.disabled = false; $('span', btn).textContent = 'Send message';
    }
  });
})();
