// Runs before first paint (blocking, tiny). Sets the saved theme so pages never
// flash the wrong one, and holds the home page's opening until fx.js plays it.
// If fx.js never starts, the hold is released after 2 s.
(function () {
  var root = document.documentElement;
  var ids = ['daylight', 'neon', 'synthwave', 'toxic'];
  var saved = null;
  try { saved = localStorage.getItem('ng-theme'); } catch (e) {}
  var preset = root.getAttribute('data-default-theme');
  root.dataset.theme =
    ids.indexOf(saved) >= 0 ? saved
    : ids.indexOf(preset) >= 0 ? preset
    : window.matchMedia && matchMedia('(prefers-color-scheme: dark)').matches ? 'neon'
    : 'daylight';
  if (root.dataset.motion === 'off' || !window.matchMedia || matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  root.classList.add('fx-pending');
  setTimeout(function () { root.classList.remove('fx-pending'); }, 2000);
})();
