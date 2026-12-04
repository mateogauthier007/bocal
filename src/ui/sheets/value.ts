import { $ } from '../dom';
import { esc, fmt } from '../format';
import { bindKeypad, createEditor, createSheet, keypadHTML, type Editor } from '../components';

export interface ValueOpts {
  title: string;
  unit: string;
  value: number;
  min: number;
  max: number;
  /** Décimales autorisées (0 = entier). */
  dec?: number;
  hint?: string;
  onSave: (v: number) => void;
}

let opts: ValueOpts;
let sheet: ReturnType<typeof createSheet>;
let ed: Editor;
let fresh = true;

const X = '<svg width="12" height="12" viewBox="0 0 12 12"><path d="M1 1l10 10M11 1L1 11" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></svg>';

export function initValueSheet(root: HTMLElement) {
  root.insertAdjacentHTML('beforeend', `
  <div class="sheet" id="sheet-val" role="dialog" aria-modal="true" aria-labelledby="val-title">
    <div class="band plain">
      <div class="grip" data-grip><i></i></div>
      <div class="s-head"><span></span><span class="h2" id="val-title"></span><button type="button" class="x" data-close aria-label="Fermer">${X}</button></div>
      <div class="big"><span class="num" id="val-v"></span><span id="val-u"></span></div>
      <div class="s-hint" id="val-hint"></div>
      <div class="s-err" id="val-err" role="alert"></div>
    </div>
    <div class="body">${keypadHTML('val', 'Valider', { next: false })}</div>
  </div>`);
  const el = $('#sheet-val');
  sheet = createSheet(el);
  // Un champ unique : la première touche remplace la valeur affichée.
  ed = createEditor({ v: { maxInt: 4, maxDec: 1 } }, ['v'], paint);
  const press = ed.press;
  ed.press = k => { if (fresh && /^\d$/.test(k)) { ed.v.v = ''; } fresh = false; press(k); };
  bindKeypad(sheet, 'val', () => ed, save);
  el.addEventListener('click', e => { if ((e.target as HTMLElement).closest('[data-close]')) sheet.close(); });
}

export function openValue(o: ValueOpts) {
  opts = o; fresh = true;
  ed.set('v', o.value);
  $('#val-title').textContent = o.title;
  $('#val-u').textContent = o.unit;
  $('#val-hint').innerHTML = o.hint ?? `Entre ${fmt(o.min)} et ${fmt(o.max)} ${esc(o.unit)}`;
  paint(ed);
  sheet.open();
}

function check(): string | null {
  const n = ed.num('v');
  if (ed.v.v === '') return 'Entre une valeur.';
  if (n < opts.min || n > opts.max) return `Choisis une valeur entre ${fmt(opts.min)} et ${fmt(opts.max)}.`;
  if (!opts.dec && ed.v.v.includes(',')) return 'Un nombre entier suffit ici.';
  return null;
}

function paint(e: Editor) {
  $('#val-v').textContent = e.v.v || '0';
  $('#val-v').classList.toggle('fresh', fresh);
  $('#val-err').textContent = !fresh && e.v.v !== '' ? check() ?? '' : '';
  $('[data-pad="val"] [data-k="ok"]').classList.toggle('off', !!check());
  ($('[data-pad="val"] [data-k=","]') as HTMLElement).style.visibility = opts?.dec ? '' : 'hidden';
  if (e.shake) { const v = $('#val-v'); v.classList.remove('shake'); void v.offsetWidth; v.classList.add('shake'); }
}

function save() {
  const err = check();
  if (err) { $('#val-err').textContent = err; ed.bump(); return; }
  sheet.close();
  opts.onSave(ed.num('v'));
}
