// Who changed what. The list is also used on the overview.
import { $, api, esc, ago, fmtDate } from '../util.js';
import { head, icon } from './ui.js';

export const title = 'Activity';

const AREAS = {
  settings: ['Settings', 'settings'],
  services: ['Services', 'radio-tower'],
  users: ['Accounts', 'users'],
  runs: ['Runs', 'activity'],
  rewards: ['Rewards', 'trophy'],
  news: ['News', 'newspaper'],
  system: ['System', 'server'],
};

const say = (v) => (v === true ? 'on' : v === false ? 'off' : v === '' || v === null || v === undefined ? 'empty' : Array.isArray(v) ? v.join(', ') : typeof v === 'object' ? JSON.stringify(v) : String(v));

function detail(d) {
  if (!d) return '';
  if ('before' in d && 'after' in d) return `<span class="was">${esc(say(d.before))}</span> ${icon('arrow-right')} <span>${esc(say(d.after))}</span>`;
  if (d.reason) return `Reason: ${esc(d.reason)}`;
  if (d.post) return `<details><summary>Show the deleted text</summary><pre>${esc(d.post.body)}</pre></details>`;
  return '';
}

export const activityList = (items) => `<ol class="acts">${items
  .map((a) => `<li>${icon(AREAS[a.area]?.[1] || 'info')}<div><b>${esc(a.action)}</b>${detail(a.detail) ? `<div class="act-detail">${detail(a.detail)}</div>` : ''}
    <small>@${esc(a.actor || 'system')}, <time datetime="${new Date(a.at).toISOString()}" title="${fmtDate(a.at)}">${ago(a.at)}</time></small></div></li>`)
  .join('')}</ol>`;

export async function render(el, ctx) {
  el.innerHTML = `${head('Activity', 'Every change made in this panel, and who made it.')}
    <div class="tools"><label class="pick"><span>Area</span><select class="input" name="area"><option value="">Everything</option>${Object.entries(AREAS)
      .map(([k, [name]]) => `<option value="${k}"${ctx.params.get('area') === k ? ' selected' : ''}>${name}</option>`)
      .join('')}</select></label></div>
    <div id="list"><div class="skeleton tall"></div></div>
    <button class="btn btn-ghost btn-sm hidden" id="more" type="button">Show older</button>`;
  const list = $('#list', el);
  const more = $('#more', el);
  let items = [];

  async function load(older = false) {
    try {
      const area = ctx.params.get('area') || '';
      const data = await api(`/api/admin/activity?area=${area}${older ? `&before=${items.at(-1).id}` : ''}`);
      items = older ? [...items, ...data.items] : data.items;
      list.innerHTML = items.length
        ? activityList(items)
        : '<div class="blank"><h2>No changes yet</h2><p>Anything you change in this panel will be listed here.</p></div>';
      more.classList.toggle('hidden', !data.more);
    } catch (err) {
      ctx.failed(list, err, () => load());
    }
  }
  more.addEventListener('click', () => load(true));
  $('select', el).addEventListener('change', (e) => {
    ctx.query({ area: e.target.value });
    load();
  });
  await load();
}
