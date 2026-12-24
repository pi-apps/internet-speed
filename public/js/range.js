// The range chart: you are the island in the middle, and every service sits on
// its own bearing at a distance set by its round trip. Drawn at real pixel size
// so labels stay readable on a phone. It listens to the latency test's events
// and never measures anything itself.
import { fmt } from './util.js';

const NS = 'http://www.w3.org/2000/svg';
const RINGS = [25, 50, 100, 200, 400];
const MAX = 400;
// Log scale: the difference between 10 and 50 ms matters more than 310 and 350.
const scale = (ms) => Math.min(1.03, Math.log1p(ms / 20) / Math.log1p(MAX / 20));
const still = () =>
  matchMedia('(prefers-reduced-motion: reduce)').matches || document.documentElement.dataset.motion === 'off';

const ISLAND = 'M-15 3C-17-5-10-9-6-13C-1-18 6-14 9-9C13-6 18-3 15 4C13 10 8 9 4 13C0 17-6 14-8 10C-10 7-14 8-15 3Z';

export function initRange(targets) {
  const host = document.getElementById('range');
  if (!host || !targets.length) return null;

  const caption = document.getElementById('range-caption');
  const items = targets.map((t, i) => ({
    ...t,
    angle: ((i + 0.5) / targets.length) * Math.PI * 2 - Math.PI / 2,
    ms: null,
    shown: scale(MAX),
    state: 'idle',
  }));
  const byId = new Map(items.map((t) => [t.id, t]));
  let mode = 'empty';
  let geo = null;
  let svg = null;
  let pings = [];
  let frame = 0;
  let visible = true;
  let nextIdle = 0;
  let idleIndex = 0;
  let last = 0;

  const el = (name, attrs = {}, parent = svg) => {
    const node = document.createElementNS(NS, name);
    for (const [k, v] of Object.entries(attrs)) node.setAttribute(k, v);
    parent?.append(node);
    return node;
  };

  function draw() {
    const w = host.clientWidth;
    const h = host.clientHeight;
    if (!w || !h) return;
    const side = w < 460 ? 74 : 96;
    const R = Math.max(70, Math.min(w / 2 - side, h / 2 - 52));
    geo = { w, h, cx: w / 2, cy: h / 2, R };

    host.replaceChildren();
    svg = document.createElementNS(NS, 'svg');
    svg.setAttribute('viewBox', `0 0 ${w} ${h}`);
    svg.setAttribute('role', 'img');
    host.append(svg);

    // Water gets paler with distance, as soundings deepen on a printed chart.
    [...RINGS].reverse().forEach((ms, i) =>
      el('circle', { cx: geo.cx, cy: geo.cy, r: R * scale(ms), class: `rg-water rg-water-${i}` })
    );

    const rose = el('g', { class: 'rg-rose' });
    for (let d = 0; d < 360; d += 5) {
      if (d > 262 && d < 278) continue; // room for the outer ring's figure
      const a = (d * Math.PI) / 180;
      const len = d % 30 === 0 ? 11 : d % 10 === 0 ? 7 : 4;
      const r0 = R + 5;
      el('line', {
        x1: geo.cx + Math.cos(a) * r0, y1: geo.cy + Math.sin(a) * r0,
        x2: geo.cx + Math.cos(a) * (r0 + len), y2: geo.cy + Math.sin(a) * (r0 + len),
      }, rose);
    }

    for (const t of items) {
      const cos = Math.cos(t.angle);
      const sin = Math.sin(t.angle);
      const g = el('g', { class: 'rg-item', 'data-id': t.id });
      t.g = g;
      t.spoke = el('line', { class: 'rg-spoke', x1: geo.cx + cos * 22, y1: geo.cy + sin * 22, x2: geo.cx + cos * R, y2: geo.cy + sin * R }, g);
      t.line = el('line', { class: 'rg-line', x1: geo.cx + cos * 18, y1: geo.cy + sin * 18 }, g);
      t.echo = el('circle', { class: 'rg-echo', r: 0 }, g);
      t.mark = el('g', { class: 'rg-mark' }, g);
      el('circle', { r: 7 }, t.mark);
      el('circle', { r: 2.2, class: 'rg-mark-dot' }, t.mark);

      // Two lines of text: clear of the compass ticks above, below and beside.
      const steep = Math.abs(cos) < 0.45;
      const lx = geo.cx + cos * (R + 24) + (steep ? Math.sign(cos) * 14 : 0);
      const ly = geo.cy + (steep ? sin * R + (sin < 0 ? -35 : 34) : sin * (R + 26));
      const anchor = steep ? 'middle' : cos > 0 ? 'start' : 'end';
      const label = el('text', { class: 'rg-label', x: lx, y: ly - 2, 'text-anchor': anchor }, g);
      const name = el('tspan', { x: lx }, label);
      name.textContent = t.name;
      t.value = el('tspan', { x: lx, dy: 17, class: 'rg-value' }, label);
    }

    // Ring figures run down the gap between the last bearing and the first.
    for (const ms of RINGS.slice(1)) {
      const text = el('text', { class: 'rg-ring', x: geo.cx, y: geo.cy - R * scale(ms) + 4, 'text-anchor': 'middle' });
      text.textContent = ms === MAX ? `${ms} ms` : ms;
    }

    const you = el('g', { class: 'rg-you', transform: `translate(${geo.cx} ${geo.cy})` });
    el('path', { d: ISLAND }, you);
    el('circle', { r: 2.6 }, you);
    const label = el('text', { y: 32, 'text-anchor': 'middle' }, you);
    label.textContent = 'You';

    pings = [];
    items.forEach(place);
    describe();
  }

  function place(t) {
    if (!geo || !t.g) return;
    const r = geo.R * t.shown;
    const x = geo.cx + Math.cos(t.angle) * r;
    const y = geo.cy + Math.sin(t.angle) * r;
    t.x = x;
    t.y = y;
    t.mark.setAttribute('transform', `translate(${x} ${y})`);
    t.line.setAttribute('x2', x);
    t.line.setAttribute('y2', y);
    t.echo.setAttribute('cx', x);
    t.echo.setAttribute('cy', y);
    t.g.dataset.state = t.state;
    t.g.dataset.known = String(t.ms !== null);
    t.value.textContent =
      t.state === 'failed' ? 'no reply' : t.ms !== null ? `${fmt(t.ms)} ms` : t.state === 'busy' ? 'measuring' : '';
  }

  function describe() {
    const known = items.filter((t) => t.ms !== null);
    svg?.setAttribute(
      'aria-label',
      known.length
        ? `Distance to each service in round-trip time. ${known.map((t) => `${t.name} ${fmt(t.ms)} milliseconds`).join(', ')}.`
        : 'Range chart with you in the centre. Run the latency test to place each service at its distance.'
    );
    if (!caption) return;
    caption.textContent = {
      empty: 'Run the latency test to see where each service really sits.',
      average: 'Average round trip for everyone who tested here in the last 30 days.',
      measuring: 'Measuring from your browser…',
      yours: 'Your round trips, measured just now. Closer to the centre is better.',
    }[mode];
  }

  function ping(t) {
    if (!geo || still() || t.ms === null) return;
    const dot = el('circle', { r: 3.4, class: 'rg-ping' });
    // Slowed about eight times so the eye can follow it, but still in proportion.
    pings.push({ t, dot, start: performance.now(), span: Math.max(260, Math.min(3200, t.ms * 8)) });
  }

  function tick(now) {
    frame = 0;
    const dt = Math.min(64, now - last || 16);
    last = now;
    let moving = false;

    for (const t of items) {
      const goal = t.ms === null ? (t.state === 'failed' ? 1 : t.shown) : scale(t.ms);
      const gap = goal - t.shown;
      if (Math.abs(gap) > 0.0008) {
        t.shown = still() ? goal : t.shown + gap * (1 - Math.exp(-dt / 150));
        place(t);
        moving = true;
      }
    }

    pings = pings.filter((p) => {
      const k = (now - p.start) / p.span;
      if (k >= 1) {
        p.dot.remove();
        return false;
      }
      const leg = k < 0.5 ? k * 2 : (1 - k) * 2;
      p.dot.setAttribute('cx', geo.cx + (p.t.x - geo.cx) * leg);
      p.dot.setAttribute('cy', geo.cy + (p.t.y - geo.cy) * leg);
      if (k > 0.5 && !p.hit) {
        p.hit = true;
        p.t.echo.animate([{ r: '6px', opacity: 0.9 }, { r: '24px', opacity: 0 }], { duration: 700, easing: 'ease-out' });
      }
      return true;
    });

    if (mode !== 'measuring' && !still() && now > nextIdle) {
      const known = items.filter((t) => t.ms !== null);
      if (known.length) ping(known[idleIndex++ % known.length]);
      nextIdle = now + 850;
    }

    if (visible && !document.hidden && (moving || pings.length || (!still() && mode !== 'empty'))) request();
  }
  const request = () => { if (!frame) frame = requestAnimationFrame(tick); };

  new ResizeObserver(() => { draw(); request(); }).observe(host);
  new IntersectionObserver(([e]) => { visible = e.isIntersecting; if (visible) request(); }).observe(host);
  document.addEventListener('visibilitychange', request);
  draw();

  document.addEventListener('latency:averages', (e) => {
    if (mode !== 'empty' && mode !== 'average') return;
    const found = items.filter((t) => Number.isFinite(e.detail?.[t.id]));
    if (!found.length) return;
    mode = 'average';
    found.forEach((t) => { t.ms = e.detail[t.id]; place(t); });
    describe();
    request();
  });

  document.addEventListener('latency:start', () => {
    mode = 'measuring';
    items.forEach((t) => { t.ms = null; t.state = 'idle'; place(t); });
    describe();
    request();
  });
  document.addEventListener('latency:target', (e) => {
    const t = byId.get(e.detail?.id);
    if (!t) return;
    t.state = 'busy';
    place(t);
  });
  document.addEventListener('latency:sample', (e) => {
    const t = byId.get(e.detail?.id);
    if (!t) return;
    t.state = e.detail.ok ? 'done' : 'failed';
    t.ms = e.detail.ok ? e.detail.latency : null;
    place(t);
    request();
    if (e.detail.ok) ping(t);
  });
  document.addEventListener('latency:done', () => {
    mode = items.some((t) => t.ms !== null) ? 'yours' : 'empty';
    describe();
    request();
  });

  return { redraw: draw };
}

/* ---------- Feel the delay ---------- */

// Two marks: one follows the pointer at once, the other arrives as late as the
// chosen round trip. With nobody touching it, a slow figure-of-eight keeps the
// lag visible.
export function initDelayPad() {
  const pad = document.getElementById('delay-pad');
  const slider = document.getElementById('delay-range');
  if (!pad || !slider) return;
  const near = pad.querySelector('.dp-near');
  const far = pad.querySelector('.dp-far');
  const tether = pad.querySelector('.dp-tether line');
  const out = document.getElementById('delay-value');
  const cost = document.getElementById('delay-cost');
  const word = document.getElementById('delay-word');
  const mine = document.getElementById('delay-mine');

  let delay = Number(slider.value);
  let pointer = null;
  let trail = [];
  let running = false;

  const TRIPS = 20;
  const paint = () => {
    delay = Number(slider.value);
    slider.setAttribute('aria-valuetext', `${delay} milliseconds`);
    out.textContent = delay;
    cost.textContent = `${((delay * TRIPS) / 1000).toFixed(1)} s`;
    word.textContent =
      delay < 40 ? 'You cannot feel this. It might as well be on your desk.'
      : delay < 100 ? 'Just noticeable if you look for it. Calls and games are fine.'
      : delay < 200 ? 'People start talking over each other on calls.'
      : delay < 350 ? 'Every tap feels like it needs a second one.'
      : 'This is satellite territory. You stop, wait, and check whether it worked.';
  };
  slider.addEventListener('input', paint);
  paint();

  mine?.addEventListener('click', () => {
    slider.value = mine.dataset.ms;
    paint();
  });
  document.addEventListener('latency:done', (e) => {
    const ms = Math.round(e.detail?.median);
    if (!mine || !Number.isFinite(ms) || ms <= 0) return;
    mine.dataset.ms = String(Math.min(600, Math.max(10, ms)));
    mine.textContent = `Use my ${ms} ms`;
    mine.classList.remove('hidden');
  });

  pad.addEventListener('pointermove', (e) => {
    const r = pad.getBoundingClientRect();
    pointer = { x: e.clientX - r.left, y: e.clientY - r.top };
    start();
  });
  pad.addEventListener('pointerleave', () => { pointer = null; });

  function step(now) {
    const w = pad.clientWidth;
    const h = pad.clientHeight;
    const at = pointer || (still()
      ? { x: w * 0.5, y: h * 0.5 }
      : { x: w / 2 + Math.sin(now / 900) * w * 0.34, y: h / 2 + Math.sin(now / 450) * h * 0.24 });
    trail.push({ t: now, ...at });
    while (trail.length > 2 && trail[1].t <= now - delay) trail.shift();
    const late = trail[0];
    near.style.transform = `translate(${at.x}px, ${at.y}px)`;
    far.style.transform = `translate(${late.x}px, ${late.y}px)`;
    tether.setAttribute('x1', at.x); tether.setAttribute('y1', at.y);
    tether.setAttribute('x2', late.x); tether.setAttribute('y2', late.y);
    if (running) requestAnimationFrame(step);
  }
  function start() {
    if (running) return;
    running = true;
    trail = [];
    requestAnimationFrame(step);
  }
  new IntersectionObserver(([e]) => (e.isIntersecting ? start() : (running = false))).observe(pad);
}
