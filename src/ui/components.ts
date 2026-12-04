import { $ } from './dom';

/* =========================================================
   Feuille glissante (bottom sheet) : glisser la poignée vers le bas pour fermer.
   ========================================================= */
export interface Sheet { el: HTMLElement; isOpen: boolean; open(): void; close(): void }
const openSheets: Sheet[] = [];

export function createSheet(el: HTMLElement, onClose?: () => void): Sheet {
  const scrim = document.createElement('div');
  scrim.className = 'scrim';
  el.before(scrim);
  const api: Sheet = {
    el, isOpen: false,
    open() {
      api.isOpen = true; openSheets.push(api);
      scrim.style.zIndex = String(79 + openSheets.length * 10); el.style.zIndex = String(80 + openSheets.length * 10);
      el.classList.add('open'); scrim.classList.add('on');
    },
    close() {
      if (!api.isOpen) return;
      api.isOpen = false; openSheets.splice(openSheets.indexOf(api), 1);
      el.classList.remove('open'); scrim.classList.remove('on');
      onClose?.();
    },
  };
  scrim.addEventListener('click', () => api.close());
  el.querySelectorAll<HTMLElement>('[data-grip]').forEach(grip => {
    let y0: number | null = null, dy = 0;
    grip.addEventListener('pointerdown', e => { y0 = e.clientY; dy = 0; el.style.transition = 'none'; grip.setPointerCapture(e.pointerId); });
    grip.addEventListener('pointermove', e => { if (y0 == null) return; dy = Math.max(0, e.clientY - y0); el.style.transform = `translateY(${dy}px)`; });
    const end = () => { if (y0 == null) return; el.style.transition = ''; el.style.transform = ''; if (dy > 100) api.close(); y0 = null; };
    grip.addEventListener('pointerup', end); grip.addEventListener('pointercancel', end);
  });
  return api;
}
/** La feuille au premier plan (pour le clavier physique et la touche Échap). */
export const topSheet = () => openSheets[openSheets.length - 1];

/* =========================================================
   Toast : confirmation discrète, avec action d'annulation éventuelle.
   ========================================================= */
let toastTimer: number | undefined;
export function toast(html: string, action?: { label: string; fn: () => void }) {
  const t = $('#toast');
  t.innerHTML = html + (action ? `<button type="button">${action.label}</button>` : '');
  t.classList.add('on');
  if (action) t.querySelector('button')!.onclick = () => { action.fn(); t.classList.remove('on'); };
  clearTimeout(toastTimer);
  toastTimer = window.setTimeout(() => t.classList.remove('on'), action ? 5000 : 2600);
}

/* =========================================================
   Pavé numérique et éditeur de champs.
   ========================================================= */
export interface FieldSpec { maxInt: number; maxDec: number }
export interface Editor {
  v: Record<string, string>;
  active: string;
  order: string[];
  shake: string | null;
  num(f: string): number;
  set(f: string, n: number | undefined | null): void;
  focus(f: string): void;
  press(key: string): void;
  bump(): void;
  setOrder(order: string[]): void;
}

export function createEditor(specs: Record<string, FieldSpec>, order: string[], onChange: (e: Editor) => void): Editor {
  const ed: Editor = {
    v: Object.fromEntries(Object.keys(specs).map(k => [k, ''])), active: order[0], order, shake: null,
    num: f => parseFloat((ed.v[f] || '').replace(',', '.')) || 0,
    set(f, n) { ed.v[f] = n == null ? '' : String(n).replace('.', ','); },
    focus(f) { ed.active = f; onChange(ed); },
    setOrder(o) { ed.order = o; if (!o.includes(ed.active)) ed.active = o[0]; },
    bump() { ed.shake = ed.active; onChange(ed); ed.shake = null; },
    press(key) {
      const spec = specs[ed.active];
      let s = ed.v[ed.active] || '';
      if (key === 'next') { ed.active = ed.order[(ed.order.indexOf(ed.active) + 1) % ed.order.length]; return onChange(ed); }
      if (key === 'del') s = s.slice(0, -1);
      else if (key === 'clear') s = '';
      else if (key === ',') { if (s.includes(',') || !spec.maxDec) return ed.bump(); s = (s || '0') + ','; }
      else if (/^\d$/.test(key)) {
        const [a, b] = s.split(',');
        if (b !== undefined) { if (b.length >= spec.maxDec) return ed.bump(); s += key; }
        else { if (a.length >= spec.maxInt) return ed.bump(); s = s === '0' ? key : s + key; }
      } else return;
      ed.v[ed.active] = s; onChange(ed);
    },
  };
  return ed;
}

const DEL_ICON = '<svg width="24" height="18" viewBox="0 0 24 18" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round"><path d="M8 2h13v14H8L2 9z"/><path d="M12 6l5 6M17 6l-5 6" stroke-linecap="round"/></svg>';

/** Pavé 4 colonnes : chiffres, virgule, effacer, suivant et une grande touche de validation. */
export function keypadHTML(name: string, ok: string, { next = true, comma = true } = {}): string {
  return `<div class="pad" data-pad="${name}">
    <button type="button" data-k="1">1</button><button type="button" data-k="2">2</button><button type="button" data-k="3">3</button><button type="button" class="fn" data-k="del" aria-label="Effacer">${DEL_ICON}</button>
    <button type="button" data-k="4">4</button><button type="button" data-k="5">5</button><button type="button" data-k="6">6</button>${next ? '<button type="button" class="fn" data-k="next">Suivant</button>' : '<button type="button" class="fn" data-k="clear">Effacer</button>'}
    <button type="button" data-k="7">7</button><button type="button" data-k="8">8</button><button type="button" data-k="9">9</button><button type="button" class="ok" data-k="ok">${ok}</button>
    <button type="button" data-k=","${comma ? '' : ' disabled style="visibility:hidden"'}>,</button><button type="button" data-k="0">0</button>${next ? '<button type="button" class="fn" data-k="clear">Effacer</button>' : '<span></span>'}
  </div>`;
}

/** Relie un pavé à un éditeur ; la touche OK déclenche onOk. Gère aussi le clavier d'un ordinateur. */
export function bindKeypad(sheet: Sheet, padName: string, getEditor: () => Editor, onOk: () => void) {
  sheet.el.addEventListener('click', e => {
    const b = (e.target as HTMLElement).closest(`[data-pad="${padName}"] [data-k]`) as HTMLElement | null;
    if (!b) return;
    const k = b.dataset.k!;
    if (k === 'ok') onOk(); else getEditor().press(k);
  });
  document.addEventListener('keydown', e => {
    if (topSheet() !== sheet || !sheet.el.querySelector(`[data-pad="${padName}"]`)?.checkVisibility?.()) return;
    if ((document.activeElement as HTMLElement)?.tagName === 'INPUT') {
      if (e.key === 'Enter') { e.preventDefault(); (document.activeElement as HTMLElement).blur(); }
      return;
    }
    const ed = getEditor();
    if (/^\d$/.test(e.key)) ed.press(e.key);
    else if (e.key === ',' || e.key === '.') ed.press(',');
    else if (e.key === 'Backspace') ed.press('del');
    else if (e.key === 'Tab') ed.press('next');
    else if (e.key === 'Enter') onOk();
    else return;
    e.preventDefault();
  });
}

document.addEventListener('keydown', e => { if (e.key === 'Escape') topSheet()?.close(); });
