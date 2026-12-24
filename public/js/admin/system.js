import { $, api, esc, fmtDate, fmtInt, toast } from '../util.js';
import { ask } from '../dialog.js';
import { head, icon, busy, badge } from './ui.js';

export const title = 'System';

const megabytes = (n) => `${(n / 1048576).toFixed(n > 10485760 ? 0 : 1)} MB`;
const span = (s) => (s >= 86400 ? `${Math.floor(s / 86400)} d ${Math.floor((s % 86400) / 3600)} h` : s >= 3600 ? `${Math.floor(s / 3600)} h ${Math.floor((s % 3600) / 60)} min` : `${Math.max(1, Math.floor(s / 60))} min`);
const TABLES = {
  runs: 'Runs', samples: 'Measurements in those runs', users: 'Accounts', sessions: 'Sessions', donations: 'Donations',
  rewards: 'Payouts', posts: 'News posts', ad_views: 'Advert views', audit_log: 'Activity entries',
};

export async function render(el, ctx) {
  let d;
  let state;
  try {
    [d, state] = await Promise.all([api('/api/admin/system'), api('/api/admin/state')]);
  } catch (err) {
    return ctx.failed(el, err, () => render(el, ctx));
  }
  if (!el.isConnected) return;
  const { runtime: r, storage: s } = d;
  const row = (k, v, note = '') => `<li>${k}<b>${v}</b>${note ? `<small>${note}</small>` : ''}</li>`;
  const ads = state.ads;

  el.innerHTML = `${head('System', 'What this server is running on, and whether it has what it needs.')}
    <div class="cols uneven">
      <section>
        <h2>Environment</h2>
        <p>Set in the .env file on the server. Secrets are never shown here, only whether they are present.</p>
        <ul class="env">${d.environment.map((e) => `<li>${icon(e.ok ? 'circle-check' : 'circle-alert')}<div data-ok="${e.ok}"><code>${esc(e.name)}</code>${e.ok ? '' : badge('bad', 'Missing')}
          <span>${esc(e.need)}</span>${e.value ? `<small>${esc(e.value)}</small>` : ''}</div></li>`).join('')}</ul>
      </section>
      <div>
        <section><h2>Server</h2><ul class="fact-list">
          ${row('Running for', span(r.uptime))}
          ${row('Memory in use', megabytes(r.memory))}
          ${row('Node', esc(r.node))}
          ${row('Platform', esc(r.platform))}
          ${row('Reached over https', r.secure ? 'Yes' : 'No', r.secure ? '' : 'Pi sign-in and the wallet need https. Behind a proxy, check TRUST_PROXY.')}
          ${row('Leaderboard day', esc(d.today))}
        </ul></section>
        ${ads.enabled || ads.totals?.total ? `<section><h2>Adverts, last 30 days</h2><ul class="fact-list">
          ${ads.byPlacement?.length ? ads.byPlacement.map((p) => row(esc(p.placement), fmtInt(p.total ?? p.n ?? 0))).join('') : row('Rewarded views', fmtInt(ads.totals?.total || 0))}</ul></section>` : ''}
      </div>
    </div>
    <div class="cols uneven">
      <section><h2>Database</h2><ul class="fact-list">
        ${row('Size on disk', megabytes(s.bytes), 'To back it up, stop the server and copy the data folder.')}
        ${Object.entries(s.tables).map(([k, n]) => row(TABLES[k] || esc(k), fmtInt(n))).join('')}
        ${row('Oldest run', s.oldestRun ? fmtDate(s.oldestRun) : 'none')}
      </ul></section>
      <section><h2>Housekeeping</h2>
        <p>${s.expiredSessions ? `${fmtInt(s.expiredSessions)} sign-ins have expired and can be cleared. Nobody is signed out by this.` : 'No expired sign-ins to clear.'}</p>
        <div class="button-row"><button class="btn btn-ghost btn-sm" type="button" id="clear"${s.expiredSessions ? '' : ' disabled'}>Clear expired sign-ins</button></div>
        <h2>Take your data with you</h2>
        <div class="button-row"><a class="btn btn-ghost btn-sm" href="/api/admin/runs.csv" download>${icon('download')}Runs</a>
        <a class="btn btn-ghost btn-sm" href="/api/admin/donations.csv" download>${icon('download')}Donations</a></div>
      </section>
    </div>`;

  $('#clear', el).addEventListener('click', async (e) => {
    const button = e.currentTarget;
    if (!(await ask({ title: 'Clear expired sign-ins?', text: 'Only entries that no longer work are removed.', confirm: 'Clear them' }))) return;
    busy(button, async () => {
      const { removed } = await api('/api/admin/system/clear-sessions', { method: 'POST', body: {} });
      toast(`${fmtInt(removed)} expired sign-in${removed === 1 ? '' : 's'} cleared.`);
      render(el, ctx);
    });
  });
}
