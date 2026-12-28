// Questions that need an answer before something happens. Uses <dialog>, which
// keeps the focus inside, closes on Escape and gives the focus back.
import { esc } from './util.js';

/**
 * Ask before an action. Resolves to false, or to { value } when confirmed.
 * @param {{ title: string, text?: string, points?: string[], confirm: string,
 *   cancel?: string, danger?: boolean, input?: { label: string, placeholder?: string },
 *   type?: string }} q  `type` asks for that word before the button works.
 */
export function ask(q) {
  return new Promise((resolve) => {
    const box = document.createElement('dialog');
    box.className = 'dialog';
    box.setAttribute('aria-labelledby', 'dlg-title');
    box.innerHTML = `<form method="dialog">
      <h2 id="dlg-title">${esc(q.title)}</h2>
      ${q.text ? `<p>${esc(q.text)}</p>` : ''}
      ${q.points ? `<ul>${q.points.map((p) => `<li>${esc(p)}</li>`).join('')}</ul>` : ''}
      ${q.input ? `<label class="field"><span>${esc(q.input.label)}</span><input name="value" maxlength="200" placeholder="${esc(q.input.placeholder || '')}"></label>` : ''}
      ${q.type ? `<label class="field"><span>Type <b>${esc(q.type)}</b> to continue</span><input name="check" autocomplete="off" autocapitalize="off" spellcheck="false"></label>` : ''}
      <div class="dialog-actions">
        <button class="btn btn-ghost" value="no" formnovalidate>${esc(q.cancel || 'Cancel')}</button>
        <button class="btn ${q.danger ? 'btn-danger-solid' : 'btn-primary'}" value="yes">${esc(q.confirm)}</button>
      </div>
    </form>`;
    document.body.append(box);

    const form = box.querySelector('form');
    const yes = box.querySelector('[value="yes"]');
    if (q.type) {
      yes.disabled = true;
      form.check.addEventListener('input', () => (yes.disabled = form.check.value.trim() !== q.type));
    }
    // Enter in a text field must confirm, not press the first button (Cancel).
    form.addEventListener('keydown', (e) => {
      if (e.key !== 'Enter' || e.target.tagName !== 'INPUT') return;
      e.preventDefault();
      if (!yes.disabled) yes.click();
    });
    box.addEventListener('click', (e) => e.target === box && box.close('no'));
    box.addEventListener('close', () => {
      const value = form.value?.value?.trim() ?? '';
      const confirmed = box.returnValue === 'yes';
      box.remove();
      resolve(confirmed ? { value } : false);
    });
    box.returnValue = 'no';
    box.showModal();
    (form.value || form.check || box.querySelector('[value="no"]')).focus?.();
  });
}
