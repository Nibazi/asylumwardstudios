(function () {
  'use strict';
  const root = document.documentElement;
  const $ = id => document.getElementById(id);

  $('year').textContent = new Date().getFullYear();

  /* ---------- The hallway: scrolling walks down it ---------- */
  const walk = $('walk'), top = $('top'), desk = $('contact');
  const holds = Array.from(document.querySelectorAll('.stop'), s => [s, s.firstElementChild]);
  const calm = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const plain = () => $('hall').classList.add('plain');
  const hall = window.createImageBitmap && Hallway.start($('hallway'), { still: calm, fail: plain });
  if (!hall) plain();

  /* A little film grain over the picture. */
  (function () {
    const c = document.createElement('canvas'), x = c.getContext('2d'); c.width = c.height = 192;
    const d = x.createImageData(192, 192);
    for (let i = 0; i < d.data.length; i += 4) { d.data[i] = d.data[i + 1] = d.data[i + 2] = Math.random() * 255; d.data[i + 3] = 255; }
    x.putImageData(d, 0, 0);
    document.querySelector('.grain').style.backgroundImage = 'url(' + c.toDataURL() + ')';
  })();

  function onScroll() {
    const room = walk.offsetHeight - innerHeight;
    const p = Math.min(Math.max(scrollY / Math.max(room, 1), 0), 1);
    if (hall) hall.set(p);
    top.classList.toggle('solid', desk.getBoundingClientRect().top < 90);
    /* Each set of words fades as the next one arrives. */
    holds.forEach(([stop, hold], i) => {
      const r = stop.getBoundingClientRect(), h = innerHeight;
      const leaving = i < holds.length - 1 ? 1 - (h - r.bottom) / (h * 0.34) : 1, coming = i ? 1.25 - r.top / (h * 0.42) : 1;
      const o = Math.min(Math.max(Math.min(leaving, coming), 0), 1);
      hold.style.opacity = o; hold.style.visibility = o ? '' : 'hidden';
    });
  }
  let queued = false;
  addEventListener('scroll', () => {
    if (!queued) { queued = true; requestAnimationFrame(() => { queued = false; onScroll(); }); }
  }, { passive: true });
  addEventListener('resize', onScroll);
  onScroll();
  if (hall) { hall.jump(); hall.begin(); }

  /* ---------- Coming in through the door ---------- */
  if (root.classList.contains('arriving')) {
    try { sessionStorage.setItem('aw-arrived', '1'); } catch (e) {}
    let entered = false;
    const wait = ms => new Promise(r => setTimeout(r, ms));
    /* The door opens once the hallway behind it is ready, or after four seconds regardless. */
    Promise.all([wait(1950), Promise.race([hall ? hall.ready : 0, wait(4000)])]).then(enter);
    const skips = ['pointerdown', 'keydown', 'wheel', 'touchmove'];
    function enter() {
      if (entered) return;
      entered = true;
      root.classList.add('enter');
      setTimeout(() => { root.classList.remove('arriving', 'enter'); root.classList.add('settling'); if (hall) hall.arrive(); setTimeout(() => root.classList.remove('settling'), 800); skips.forEach(s => removeEventListener(s, enter)); }, 1310);
    }
    skips.forEach(s => addEventListener(s, enter, { passive: true }));
  } else if (hall) hall.arrive();

  /* ---------- Which section the visitor is in ---------- */
  if ('IntersectionObserver' in window) {
    const links = document.querySelectorAll('.top nav a');
    const here = new IntersectionObserver(list => list.forEach(e => {
      if (!e.isIntersecting) return;
      links.forEach(a => {
        if (a.getAttribute('href') === '#' + e.target.id) a.setAttribute('aria-current', 'true');
        else a.removeAttribute('aria-current');
      });
    }), { rootMargin: '-50% 0px -50% 0px' });
    ['home', 'studio', 'games', 'contact'].forEach(id => here.observe($(id)));
  }

  /* ---------- The address is put together here, so scrapers reading the page don't collect it ---------- */
  $('mail').hidden = false;
  $('showMail').addEventListener('click', function () {
    const a = document.createElement('a');
    const address = ['contact', ['asylumwardstudios', 'com'].join('.')].join('@');
    a.className = 'link'; a.href = 'mailto:' + address; a.textContent = address;
    a.style.display = 'inline-block';
    this.replaceWith(a); a.focus();
  });

  /* ---------- Form ---------- */
  const form = $('form'), send = $('send'), status = $('status'), topic = $('topic');
  const fields = ['topic', 'name', 'email', 'message'].map($);
  form.noValidate = true;

  topic.addEventListener('change', () => {
    const closed = topic.value === 'Work';
    $('closed').hidden = !closed;
    send.disabled = closed;
    if (closed) fields.forEach(f => f.removeAttribute('aria-invalid'));
    else if (topic.hasAttribute('aria-invalid')) check(topic);
    $('subject').value = topic.value ? '[' + topic.value + '] Website message' : 'Website message';
  });

  function check(f) {
    const ok = f.checkValidity() && f.value.trim() !== '';
    if (ok) f.removeAttribute('aria-invalid'); else f.setAttribute('aria-invalid', 'true');
    return ok;
  }
  fields.forEach(f => f.addEventListener('input', () => { if (f.hasAttribute('aria-invalid')) check(f); }));

  form.addEventListener('submit', e => {
    e.preventDefault();
    if (send.disabled) return;
    const bad = fields.filter(f => !check(f));
    if (bad.length) { status.textContent = ''; bad[0].focus(); return; }
    send.disabled = true; status.textContent = 'Sending';
    fetch(form.action, { method: 'POST', body: new FormData(form), headers: { Accept: 'application/json' } })
      .then(r => { if (!r.ok) throw new Error(r.status); form.hidden = true; $('done').hidden = false; $('done').focus(); })
      .catch(() => { send.disabled = false; status.textContent = "That didn't go through. Your message is still here, so try again, or use the email address."; });
  });
})();
