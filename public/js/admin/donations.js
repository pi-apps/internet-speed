import { esc, fmtDate, fmtInt, fmtPi } from '../util.js';
import { listView, table, badge, person, icon } from './ui.js';

export const title = 'Donations';

export const DONATION = {
  completed: ['ok', 'Received'],
  approved: ['warn', 'Waiting for the wallet'],
  pending: ['warn', 'Started'],
  cancelled: ['none', 'Cancelled'],
  error: ['bad', 'Failed'],
};
export const donationBadge = (status) => badge(...(DONATION[status] || ['none', status]));
const shortId = (id) => (id ? `<code title="${esc(id)}">${esc(id.slice(0, 12))}</code>` : '<span class="muted">none</span>');

export function render(el, ctx) {
  listView(el, ctx, {
    title: 'Donations',
    text: 'Pi sent by visitors to the app wallet.',
    actions: `<a class="btn btn-ghost btn-sm" href="/api/admin/donations.csv" download>${icon('download')}Download CSV</a>`,
    url: '/api/admin/donations',
    search: 'Username, message or transaction',
    noun: ['donation', 'donations'],
    empty: ['No donations yet', 'When someone supports the site, it will be listed here.'],
    filters: [{ name: 'status', label: 'State', options: [['', 'All'], ...Object.entries(DONATION).map(([k, [, text]]) => [k, text])] }],
    top(host, { byStatus }) {
      const done = byStatus.find((s) => s.status === 'completed') || { n: 0, amount: 0 };
      const open = byStatus.filter((s) => ['pending', 'approved'].includes(s.status)).reduce((n, s) => n + s.n, 0);
      const lost = byStatus.filter((s) => ['cancelled', 'error'].includes(s.status)).reduce((n, s) => n + s.n, 0);
      host.innerHTML = `<div class="kpis three">
        <div class="kpi"><span>Received</span><b class="num">${fmtPi(done.amount)} <small>π</small></b><em>from ${fmtInt(done.n)} donation${done.n === 1 ? '' : 's'}</em></div>
        <div class="kpi"><span>Average donation</span><b class="num">${done.n ? fmtPi(Number((done.amount / done.n).toFixed(2))) : 'none'}${done.n ? ' <small>π</small>' : ''}</b><em>of those received</em></div>
        <div class="kpi"><span>Not finished</span><b class="num">${fmtInt(open)}</b><em>${fmtInt(lost)} more were cancelled or failed</em></div>
      </div>`;
    },
    render: ({ items }) => table(
      [
        { label: 'When', cell: (d) => fmtDate(d.created_at) },
        { label: 'From', cell: (d) => person(d.user_id, d.username) },
        { label: 'Amount', num: true, cell: (d) => `${fmtPi(d.amount)} π` },
        { label: 'State', cell: (d) => donationBadge(d.status) },
        { label: 'Message', cell: (d) => (d.memo ? `<span class="clip" title="${esc(d.memo)}">${esc(d.memo)}</span>` : '<span class="muted">none</span>') },
        { label: 'Transaction', cell: (d) => shortId(d.txid) },
        { label: 'Payment', cell: (d) => shortId(d.payment_id) },
      ],
      items
    ),
  });
}
