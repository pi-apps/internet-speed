// News: the list, and an editor that shows the post as readers will see it.
import { $, api, esc, ago, toast } from '../util.js';
import { ask } from '../dialog.js';
import { head, icon, badge, table, busy, debounce } from './ui.js';

export const title = 'News';

export async function render(el, ctx) {
  if (ctx.rest[0]) return edit(el, ctx, ctx.rest[0]);
  el.innerHTML = `${head('News', 'Updates on the News page and on the front page.', `<a class="btn btn-primary btn-sm" href="/admin/news/new">${icon('plus')}Write a post</a>`)}
    <div id="posts"><div class="skeleton tall"></div></div>`;
  const box = $('#posts', el);
  try {
    const { items } = await api('/api/admin/news');
    box.innerHTML = items.length
      ? table([
          { label: 'Title', cell: (p) => `<a href="/admin/news/${p.id}"><b>${esc(p.title)}</b></a>` },
          { label: 'State', cell: (p) => `${p.published ? badge('ok', 'Published') : badge('none', 'Draft')} ${p.pinned ? badge('info', 'Pinned') : ''}` },
          { label: 'By', cell: (p) => (p.author ? `@${esc(p.author)}` : 'Unknown') },
          { label: 'Changed', cell: (p) => ago(p.updated_at) },
          { name: 'Open', cell: (p) => (p.published ? `<a class="icon-btn small" href="/news/${esc(p.slug)}" target="_blank" rel="noopener" aria-label="Open ${esc(p.title)} on the site">${icon('external-link')}</a>` : '') },
        ], items)
      : '<div class="blank"><h2>No posts yet</h2><p>Tell people what is new. A post can stay a draft until you are happy with it.</p><a class="btn btn-primary" href="/admin/news/new">Write the first one</a></div>';
  } catch (err) {
    ctx.failed(box, err, () => render(el, ctx));
  }
}

const TOOLS = [
  ['heading-2', 'Heading', (s) => ({ line: '## ', text: s || 'Heading' })],
  ['bold', 'Bold', (s) => ({ wrap: '**', text: s || 'bold text' })],
  ['list', 'List', (s) => ({ lines: '- ', text: s || 'First point' })],
  ['quote', 'Quote', (s) => ({ lines: '> ', text: s || 'Quote' })],
  ['code', 'Code', (s) => ({ wrap: '`', text: s || 'code' })],
  ['link', 'Link', (s) => ({ link: true, text: s || 'link text' })],
];

async function edit(el, ctx, ref) {
  const isNew = ref === 'new';
  let post = { title: '', slug: '', summary: '', body: '', published: 0, pinned: 0 };
  if (!isNew) {
    el.innerHTML = '<div class="skeleton tall"></div>';
    try {
      post = (await api('/api/admin/news')).items.find((p) => p.id === Number(ref));
    } catch (err) {
      return ctx.failed(el, err, () => edit(el, ctx, ref));
    }
    if (!post) {
      el.innerHTML = '<div class="blank"><h1>No such post</h1><p>It may have been deleted.</p><a class="btn btn-primary" href="/admin/news">All posts</a></div>';
      return;
    }
  }
  if (!el.isConnected) return;
  ctx.title(isNew ? 'New post' : post.title);

  el.innerHTML = `<a class="back" href="/admin/news">${icon('arrow-left')}All posts</a>
    ${head(isNew ? 'New post' : 'Edit post', post.published ? `${badge('ok', 'Published')} <a href="/news/${esc(post.slug)}" target="_blank" rel="noopener">See it on the site</a>` : badge('none', 'Draft'), `
      ${isNew ? '' : `<button class="btn btn-danger btn-sm" type="button" id="delete">${icon('trash-2')}Delete</button>`}
      <button class="btn btn-ghost btn-sm" type="button" data-save="0">${post.published ? 'Unpublish' : 'Save draft'}</button>
      <button class="btn btn-primary btn-sm" type="button" data-save="1">${post.published ? 'Update' : 'Publish'}</button>`)}
    <div class="writer">
      <form id="post" novalidate>
        <label class="field"><span>Title</span><input name="title" dir="auto" maxlength="160" value="${esc(post.title)}"></label>
        <div class="field"><label for="post-body">Text</label>
          <div class="writer-tools" role="toolbar" aria-label="Formatting">${TOOLS.map(([glyph, name], i) => `<button type="button" data-tool="${i}" aria-label="${name}" title="${name}">${icon(glyph)}</button>`).join('')}</div>
          <textarea id="post-body" dir="auto" name="body" maxlength="40000" rows="16">${esc(post.body)}</textarea></div>
        <details class="acc"${isNew ? '' : ' open'}><summary>Summary, address and pinning</summary><div class="acc-body">
          <label class="field"><span>Summary</span><input name="summary" dir="auto" maxlength="300" value="${esc(post.summary || '')}"><small class="muted">Shown in lists and in search results. Left empty, the first paragraph is used.</small></label>
          <label class="field"><span>Address</span><input name="slug" maxlength="80" value="${esc(post.slug)}"><small class="muted">/news/<span id="slug-live">${esc(post.slug)}</span></small></label>
          <label class="set-bool"><span><b>Pin to the top</b><small>It stays above newer posts.</small></span><input class="switch" type="checkbox" role="switch" name="pinned"${post.pinned ? ' checked' : ''}></label>
        </div></details>
        <p class="form-error" role="alert"></p>
      </form>
      <section class="writer-view" aria-label="Preview"><h2 class="muted">Preview</h2><article class="news-article"><h1 id="p-title" dir="auto"></h1><div class="post-body" id="p-body" dir="auto"></div></article></section>
    </div>`;

  const form = $('#post', el);
  const f = form.elements;
  const read = () => ({ title: f.title.value, body: f.body.value, summary: f.summary.value, slug: f.slug.value, pinned: f.pinned.checked });
  const first = JSON.stringify(read());
  let done = false;
  ctx.guard(() => !done && JSON.stringify(read()) !== first);

  async function preview() {
    $('#p-title', el).textContent = f.title.value || 'Title';
    // The server renders and escapes it, with the same code as the public page.
    const p = await api('/api/admin/news/preview', { method: 'POST', body: { title: f.slug.value || f.title.value, body: f.body.value } }).catch(() => null);
    if (!p || !el.isConnected) return;
    $('#p-body', el).innerHTML = p.html || '<p class="muted">The text will appear here as you write.</p>';
    $('#slug-live', el).textContent = p.slug;
  }
  form.addEventListener('input', debounce(preview, 300));
  form.addEventListener('input', () => ($('#post > .form-error', el).textContent = ''));
  form.addEventListener('submit', (e) => e.preventDefault());
  preview();

  $('.writer-tools', el).addEventListener('click', (e) => {
    const button = e.target.closest('[data-tool]');
    if (!button) return;
    const box = f.body;
    const [from, to] = [box.selectionStart, box.selectionEnd];
    const t = TOOLS[button.dataset.tool][2](box.value.slice(from, to));
    const startOfLine = !from || box.value[from - 1] === '\n' ? '' : '\n\n';
    let out;
    if (t.link) out = `[${t.text}](https://)`;
    else if (t.wrap) out = t.wrap + t.text + t.wrap;
    else out = startOfLine + (t.line ? t.line + t.text : t.text.split('\n').map((l) => t.lines + l).join('\n'));
    box.focus();
    // execCommand keeps the browser's own undo working, which setRangeText does not.
    if (!document.execCommand('insertText', false, out)) box.setRangeText(out, from, to, 'end');
    if (t.link) box.setSelectionRange(box.selectionStart - 1, box.selectionStart - 1);
    box.dispatchEvent(new Event('input', { bubbles: true }));
  });

  el.addEventListener('click', async (e) => {
    const button = e.target.closest('[data-save]');
    if (!button) return;
    const values = read();
    const error = $('#post > .form-error', el);
    error.textContent = !values.title.trim() ? 'Give the post a title.' : !values.body.trim() ? 'Write some text first.' : '';
    if (error.textContent) return (values.title.trim() ? f.body : f.title).focus();
    const publish = button.dataset.save === '1';
    if (post.published && !publish) {
      const yes = await ask({ title: 'Take this post offline?', text: 'It becomes a draft again. Links to it stop working until you publish it.', confirm: 'Unpublish' });
      if (!yes) return;
    }
    busy(button, async () => {
      const body = { ...values, published: publish };
      const saved = isNew ? await api('/api/admin/news', { method: 'POST', body }) : await api(`/api/admin/news/${post.id}`, { method: 'PUT', body });
      done = true;
      toast(publish ? 'The post is live.' : 'Saved as a draft.');
      ctx.go(`/admin/news/${saved.post.id}`, { replace: true });
    });
  });

  $('#delete', el)?.addEventListener('click', async (e) => {
    const button = e.currentTarget;
    const yes = await ask({ title: `Delete "${post.title}"?`, text: 'It disappears from the site at once. The text stays in the activity log.', confirm: 'Delete the post', danger: true });
    if (!yes) return;
    busy(button, async () => {
      await api(`/api/admin/news/${post.id}`, { method: 'DELETE' });
      done = true;
      toast('The post is deleted.');
      ctx.go('/admin/news', { replace: true });
    });
  });
}
