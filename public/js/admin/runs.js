import { api, esc, fmt, fmtDate, latencyTone, medianOf, toast } from '../util.js';
import { ask } from '../dialog.js';
import { listView, table, expander, person, place, samplesMarkup, icon, busy } from './ui.js';

export const title = 'Runs';

export function render(el, ctx) {
  const view = listView(el, ctx, {
    title: 'Runs',
    text: 'Every latency test that was saved. Open one to see each service.',
    actions: `<a class="btn btn-ghost btn-sm" href="/api/admin/runs.csv" download>${icon('download')}Download CSV</a>`,
    url: '/api/admin/runs',
    search: 'Username, provider or country',
    noun: ['run', 'runs'],
    empty: ['No runs yet', 'They appear here as soon as someone finishes the latency test.'],
    filters: [{ name: 'only', label: 'Show', options: [['', 'All runs'], ['signed-in', 'From Pi accounts'], ['unranked', 'Not ranked']] }],
    render: ({ items, names }) => table(
      [
        { label: 'When', cell: (r) => fmtDate(r.created_at) },
        { label: 'Who', cell: (r) => person(r.user_id, r.username) },
        { label: 'Median', num: true, cell: (r) => { const m = medianOf(r.samples); return `<span data-tone="${latencyTone(m)}">${m === null ? 'no reply' : `${fmt(m)} ms`}</span>`; } },
        { label: 'Answered', num: true, cell: (r) => `${r.samples.filter((s) => s.ok).length} of ${r.samples.length}` },
        { label: 'Provider', cell: (r) => esc(r.isp) || 'Unknown' },
        { label: 'Place', cell: (r) => esc(place(r)) },
        { label: 'Device', cell: (r) => esc([r.browser, r.platform].filter(Boolean).join(', ')) || 'Unknown' },
        { name: 'Actions', cell: (r, i) => `${expander(i, 'Show every service')}<button class="icon-btn small danger" type="button" data-remove="${r.id}" aria-label="Delete this run">${icon('trash-2')}</button>` },
      ],
      items,
      { expand: (r) => samplesMarkup(r, names) + (r.duration_ms ? `<p class="muted small">Took ${fmt(r.duration_ms / 1000)} seconds.</p>` : '<p class="muted small">Without a duration, so it is not ranked.</p>') }
    ),
  });

  view.body.addEventListener('click', async (e) => {
    const button = e.target.closest('[data-remove]');
    if (!button || !(await removeRun(button))) return;
    view.load();
  });
}

export async function removeRun(button) {
  const yes = await ask({
    title: 'Delete this run?',
    text: 'It disappears from the statistics, from that person\'s history and from the leaderboard of that day.',
    points: ['This cannot be undone.'],
    confirm: 'Delete the run',
    danger: true,
  });
  if (!yes) return false;
  return busy(button, async () => {
    await api(`/api/admin/runs/${button.dataset.remove}`, { method: 'DELETE' });
    toast('The run is deleted.');
    return true;
  });
}
