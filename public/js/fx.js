// Motion layer: GSAP (ScrollTrigger, SplitText) and Lenis, vendored under /vendor.
// It decorates pages that already work. Nothing below the fold is hidden before the
// library is running, and with reduced motion (or motion switched off in the admin
// settings) none of this starts.

const root = document.documentElement;
const quiet = () => matchMedia('(prefers-reduced-motion: reduce)').matches || root.dataset.motion === 'off';

function boot() {
  const ready = () => window.gsap && window.ScrollTrigger;
  const go = () => {
    try {
      if (ready() && !quiet()) start();
    } finally {
      root.classList.remove('fx-pending');
    }
  };
  if (ready()) go();
  else addEventListener('load', go, { once: true });
}

function start() {
  const { gsap, ScrollTrigger, SplitText } = window;
  gsap.registerPlugin(...[ScrollTrigger, SplitText].filter(Boolean));
  gsap.defaults({ ease: 'expo.out', duration: 0.9 });

  if (matchMedia('(min-width: 1121px) and (hover: hover) and (pointer: fine)').matches) smoothScroll();
  opening();
  reveals();
  arrivals();
  figures();

  let timer = 0;
  new ResizeObserver(() => {
    clearTimeout(timer);
    timer = setTimeout(() => ScrollTrigger.refresh(), 200);
  }).observe(document.body);
}

function smoothScroll() {
  if (!window.Lenis) return;
  const { gsap, ScrollTrigger } = window;
  const lenis = new window.Lenis({
    lerp: 0.14,
    allowNestedScroll: true,
    anchors: { offset: -((document.getElementById('header')?.offsetHeight || 64) + 12) },
    autoRaf: false,
  });
  lenis.on('scroll', ScrollTrigger.update);
  gsap.ticker.add((t) => lenis.raf(t * 1000));
  gsap.ticker.lagSmoothing(0);
}

/* The headline is laid down line by line, then the chart rings open outwards. */
function opening() {
  const { gsap, SplitText } = window;
  const copy = document.querySelector('.hero-copy');
  const h1 = copy?.querySelector('h1') || document.querySelector('.section-head h1, .legal-doc h1');
  if (!h1) return;

  root.classList.remove('fx-pending');
  if (SplitText) {
    SplitText.create(h1, {
      type: 'lines',
      mask: 'lines',
      autoSplit: true,
      // The line masks clip descenders, so the plain heading comes back at the end.
      onSplit: (self) => gsap.from(self.lines, { yPercent: 108, duration: 0.95, stagger: 0.09, onComplete: () => self.revert() }),
    });
  }
  if (!copy) return;

  gsap.from([...copy.children].filter((el) => el !== h1 && !el.classList.contains('hidden')), {
    autoAlpha: 0, y: 16, duration: 0.7, stagger: 0.07, delay: 0.25, clearProps: 'all',
  });
  const rings = document.querySelectorAll('.rg-water');
  if (rings.length) {
    gsap.from([...rings].reverse(), { attr: { r: 0 }, duration: 1.3, stagger: 0.09, ease: 'expo.out' });
    gsap.from('.rg-label, .rg-ring', { autoAlpha: 0, duration: 0.6, delay: 0.7, stagger: 0.03, clearProps: 'all' });
  }
}

/* Blocks below the fold lift into place once. */
function reveals() {
  const { gsap, ScrollTrigger } = window;
  const fold = innerHeight * 0.95;
  const blocks = [...document.querySelectorAll('[data-rise]')].filter((el) => el.getBoundingClientRect().top > fold);
  if (!blocks.length) return;
  gsap.set(blocks, { autoAlpha: 0, y: 28 });
  const show = (batch) =>
    gsap.to(batch, { autoAlpha: 1, y: 0, duration: 0.85, stagger: 0.08, overwrite: true, clearProps: 'transform,opacity,visibility' });
  ScrollTrigger.batch(blocks, { start: 'top 94%', once: true, onEnter: show, onEnterBack: show });
}

/* Rows that load later, and standings that change order, move instead of blinking. */
function arrivals() {
  const { gsap } = window;
  document.querySelectorAll('[data-arrive]').forEach((list) => {
    let before = new Map();
    const keyOf = (n) => n.dataset?.key;
    const snap = () => {
      before = new Map([...list.children].filter(keyOf).map((n) => [keyOf(n), n.getBoundingClientRect().top]));
    };
    new MutationObserver(() => {
      const fresh = [];
      [...list.children].forEach((n) => {
        const was = before.get(keyOf(n));
        if (was === undefined) return fresh.push(n);
        const shift = was - n.getBoundingClientRect().top;
        if (Math.abs(shift) > 2) gsap.fromTo(n, { y: shift }, { y: 0, duration: 0.7, clearProps: 'transform' });
      });
      if (fresh.length) gsap.from(fresh.slice(0, 24), { autoAlpha: 0, y: 12, duration: 0.55, stagger: 0.035, clearProps: 'all' });
      snap();
    }).observe(list, { childList: true });
  });
}

/* Headline figures count up when they first come into view. */
function figures() {
  const { gsap, ScrollTrigger } = window;
  const run = (el) => {
    if (el.dataset.counted) return;
    el.dataset.counted = '1';
    const final = el.textContent;
    const m = final.match(/^([\d,]+(?:\.\d+)?)(.*)$/);
    if (!m) return;
    const goal = Number(m[1].replace(/,/g, ''));
    const digits = (m[1].split('.')[1] || '').length;
    const c = { v: goal * 0.6 };
    gsap.to(c, {
      v: goal, duration: 1, ease: 'power3.out',
      onUpdate: () => (el.textContent = c.v.toLocaleString('en-US', { minimumFractionDigits: digits, maximumFractionDigits: digits }) + m[2]),
      onComplete: () => (el.textContent = final),
    });
  };
  const watch = (scope) => scope.querySelectorAll('.stat-value').forEach((el) =>
    ScrollTrigger.create({ trigger: el, start: 'top 95%', once: true, onEnter: () => run(el) })
  );
  document.querySelectorAll('[data-figures]').forEach((host) => {
    watch(host);
    new MutationObserver(() => watch(host)).observe(host, { childList: true });
  });
}

boot();
