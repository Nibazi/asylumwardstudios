/* Plays the hallway by scroll position. */
window.Hallway = (function () {
  'use strict';
  const COUNT = 180;

  function start(canvas, options) {
    const g = canvas.getContext('2d', { alpha: false });
    if (!g) return null;
    const still = options.still, fail = options.fail;
    const local = location.protocol === 'file:';
    const saving = navigator.connection && navigator.connection.saveData;
    const tall = () => innerWidth / innerHeight < 0.9;
    const pick = () => tall() ? 'tall' : Math.max(innerWidth * Math.min(devicePixelRatio || 1, 2), 0) > 1700 ? 'large' : 'small';

    let set = pick(), run = 0;
    let files, frames, busy, loading, decoding;
    let goal = 0, pos = 0, last = 0, ticking = false, drawn = '';
    let alt = null, turn = [0, 0], lean = [0, 0];
    let settle; const ready = new Promise(r => { settle = r; });
    const near = 5, coarse = 20;

    function reset() {
      if (frames) frames.forEach(f => f.close && f.close());
      if (alt) alt.close(); alt = null;
      run++; files = new Array(COUNT); frames = new Map(); busy = new Set(); loading = 0; decoding = 0; drawn = '';
    }
    reset();

    const url = i => 'hall/' + set + '/' + (i < 0 ? 'out' : String(i + 1).padStart(3, '0')) + '.avif';
    const get = i => local
      ? new Promise((ok, no) => { const im = new Image(); im.onload = () => ok(im); im.onerror = no; im.src = url(i); })
      : fetch(url(i)).then(r => { if (!r.ok) throw new Error(r.status); return r.blob(); });

    /* Loading: a rough pass over the whole walk first, then the gaps, always nearest to the visitor first. */
    const order = (function () {
      const list = [0], seen = new Set(list);
      for (const step of saving ? [coarse, 10] : [coarse, 10, 5, 2, 1])
        for (let i = 0; i < COUNT; i += step) if (!seen.has(i)) { seen.add(i); list.push(i); }
      if (!seen.has(COUNT - 1)) list.splice(1, 0, COUNT - 1);
      return list;
    })();
    const level = new Map(order.map(i => [i, i % coarse === 0 || i === COUNT - 1 ? 0 : i % 10 === 0 ? 1 : i % 5 === 0 ? 2 : i % 2 === 0 ? 3 : 4]));

    function next() {
      let best = -1, score = Infinity;
      for (const i of order) {
        if (files[i] !== undefined) continue;
        const s = level.get(i) * 40 + Math.abs(i - pos);
        if (s < score) { score = s; best = i; }
      }
      return best;
    }

    function load(i) {
      const mine = run;
      files[i] = null; loading++;
      return get(i).then(f => { if (mine === run) files[i] = f; }, () => { if (mine === run) files[i] = false; })
        .then(() => { if (mine === run) { loading--; feed(); wake(); } });
    }
    let open = false;
    function feed() {
      while (open && loading < 6) { const i = next(); if (i < 0) break; load(i); }
    }

    function decode(i) {
      const mine = run;
      busy.add(i); decoding++;
      return createImageBitmap(files[i]).then(b => {
        if (mine !== run) { b.close(); return; }
        frames.set(i, b);
      }, () => { if (mine === run) files[i] = false; }).then(() => { if (mine === run) { busy.delete(i); decoding--; wake(); } });
    }

    function keep() {
      const at = Math.round(pos), ahead = Math.sign(goal - pos);
      const want = [];
      for (let k = 0; k <= near; k++) for (const s of k ? [ahead || 1, -(ahead || 1)] : [0]) want.push(at + s * k);
      for (let i = 0; i < COUNT; i += coarse) want.push(i);
      want.push(COUNT - 1);
      for (const i of want) {
        if (decoding >= 4) break;
        if (i >= 0 && i < COUNT && files[i] && !frames.has(i) && !busy.has(i)) decode(i);
      }
      frames.forEach((b, i) => {
        if (Math.abs(i - pos) > near + 2 && i % coarse && i !== COUNT - 1) { b.close(); frames.delete(i); }
      });
    }

    function paint() {
      let a = -1, b = COUNT;
      frames.forEach((_, i) => { if (i <= pos && i > a) a = i; if (i >= pos && i < b) b = i; });
      if (a < 0 && b === COUNT) return;
      let mix = 0;
      if (a < 0) a = b; else if (b === COUNT) b = a;
      if (b - a <= 2) mix = b === a ? 0 : (pos - a) / (b - a);
      else if (pos - a > b - pos) a = b;
      const w = canvas.width, h = canvas.height, key = a + ':' + b + ':' + mix.toFixed(3) + ':' + w + 'x' + h;
      if (key === drawn) return;
      drawn = key;
      put(frames.get(a), 1, w, h);
      if (mix > 0.004) put(frames.get(b), mix, w, h);
      g.globalAlpha = 1;
    }
    function put(f, alpha, w, h) {
      const s = Math.max(w / f.width, h / f.height), fw = f.width * s, fh = f.height * s;
      const fx = set === 'tall' ? 0.5 : 0.685, fy = set === 'tall' ? 0.12 : 0.5;
      g.globalAlpha = alpha;
      g.drawImage(f, (w - fw) * fx, (h - fh) * fy, fw, fh);
    }

    function size() {
      const k = Math.min(devicePixelRatio || 1, 2), w = canvas.clientWidth * k, h = canvas.clientHeight * k;
      const most = set === 'large' ? 2560 : set === 'small' ? 1600 : 1600, s = Math.min(1, most / Math.max(w, h));
      const cw = Math.round(w * s), ch = Math.round(h * s);
      if (cw && (canvas.width !== cw || canvas.height !== ch)) { canvas.width = cw; canvas.height = ch; g.imageSmoothingQuality = 'high'; drawn = ''; }
    }

    function tick(now) {
      const dt = Math.min((now - last) / 1000, 0.05); last = now;
      const d = goal - pos;
      pos = Math.abs(d) < 0.012 || still ? goal : pos + d * (1 - Math.exp(-dt * 7.5));
      keep(); paint();
      let moving = false;
      for (const k of [0, 1]) {
        const m = turn[k] - lean[k];
        if (Math.abs(m) > 0.05) { lean[k] += m * (1 - Math.exp(-dt * 3)); moving = true; }
      }
      if (moving) canvas.style.transform = 'translate3d(' + lean[0].toFixed(2) + 'px,' + lean[1].toFixed(2) + 'px,0)';
      if (moving || pos !== goal) requestAnimationFrame(tick); else ticking = false;
    }
    function wake() { if (!ticking) { ticking = true; last = performance.now(); requestAnimationFrame(tick); } }

    function begin() {
      const mine = run;
      const first = Math.round(pos);
      return load(first).then(() => {
        if (mine !== run) return;
        if (!files[first]) { fail(); settle(); return; }
        return decode(first).then(() => {
          if (mine !== run) return;
          if (!frames.has(first)) { fail(); settle(); return; }
          size(); paint(); canvas.classList.add('up'); settle();
          dim();
          const go = () => { open = true; feed(); };
          const calm = () => setTimeout(go, document.documentElement.classList.contains('arriving') ? 1400 : 0);
          if (document.readyState === 'complete') calm(); else addEventListener('load', calm, { once: true });
        });
      });
    }

    /* The view leans slightly with the pointer. */
    if (!still && matchMedia('(pointer: fine)').matches) addEventListener('pointermove', e => {
      turn = [(0.5 - e.clientX / innerWidth) * 18, (0.5 - e.clientY / innerHeight) * 12]; wake();
    }, { passive: true });

    /* The lamp by the entrance is on its way out. */
    const atDoor = () => alt && pos === 0 && goal === 0 && !document.hidden && frames.has(0);
    const lamp = on => { if (!alt) return; drawn = ''; if (on || pos !== 0) paint(); else { put(alt, 1, canvas.width, canvas.height); g.globalAlpha = 1; } };
    let due = Infinity, away = false;
    function flicker() { [[0, 0], [90, 1], [190, 0], [720, 1], [800, 0], [870, 1]].forEach(([t, on]) => setTimeout(() => lamp(on), t)); }
    if (!still) setInterval(() => {
      if (pos > 0) away = true;
      if (!atDoor()) return;
      const now = performance.now();
      if (away) { away = false; due = now + 900; }
      if (now >= due) { flicker(); due = now + 5000 + Math.random() * 4000; }
    }, 100);
    function dim() {
      const mine = run;
      if (still || saving) return;
      get(-1).then(f => createImageBitmap(f)).then(b => { if (mine === run) alt = b; else b.close(); }, () => {});
    }

    addEventListener('resize', () => {
      const s = pick();
      if (s !== set && (s === 'tall' || set === 'tall' || s === 'large')) { set = s; reset(); begin(); }
      size(); wake();
    });

    return {
      ready, begin,
      /* p runs from 0 at the entrance to 1 at the last door. */
      set(p) { goal = Math.round((still ? Math.round(p * 2) / 2 : p) * (COUNT - 1)); wake(); },
      jump() { pos = goal; },
      /* The visitor can see the hallway now. */
      arrive() { due = performance.now() + 1100; }
    };
  }
  return { start };
})();
