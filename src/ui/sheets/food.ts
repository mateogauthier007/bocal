import { store } from '../../data/store';
import { CATEGORIES, normalize } from '../../domain/foods';
import { validateFoodValues } from '../../domain/nutrition';
import type { Category, Food, QtyMode } from '../../domain/types';
import { $, on, replay } from '../dom';
import { CAT_COLOR, CAT_ON, esc } from '../format';
import { bindKeypad, createEditor, createSheet, keypadHTML, toast, type Editor } from '../components';

interface Opts { food?: Food; name?: string; category?: Category; onSaved?: (f: Food) => void }

let opts: Opts = {};
let mode: QtyMode = 'g';
let category: Category = 'proteines';
let sheet: ReturnType<typeof createSheet>;
let ed: Editor;
let tried = false;
let fresh: string | null = null;

const X = '<svg width="12" height="12" viewBox="0 0 12 12"><path d="M1 1l10 10M11 1L1 11" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></svg>';

export function initFoodSheet(root: HTMLElement) {
  root.insertAdjacentHTML('beforeend', `
  <div class="sheet tall" id="sheet-food" role="dialog" aria-modal="true" aria-labelledby="food-title">
    <div class="band">
      <div class="grip" data-grip><i></i></div>
      <div class="s-head"><span></span><span class="h2" id="food-title"></span><button type="button" class="x" data-close aria-label="Fermer">${X}</button></div>
      <input class="name-in" id="food-name" type="text" placeholder="Nom de l’aliment" maxlength="48" autocomplete="off" enterkeyhint="done" aria-label="Nom de l’aliment">
      <div class="seg" role="radiogroup" aria-label="Comment tu le comptes">
        <button type="button" data-mode="g" role="radio">Au poids</button><button type="button" data-mode="pc" role="radio">À l’unité</button>
      </div>
    </div>
    <div class="body">
      <div class="fe-scroll">
        <div class="cats wrap" id="food-cats" role="radiogroup" aria-label="Catégorie"></div>
        <label class="unit-row" id="food-unitrow"><span>Une unité, c’est</span><input id="food-unit" type="text" placeholder="œuf, tranche, pot…" maxlength="20" autocomplete="off" enterkeyhint="done"></label>
        <p class="lib" id="food-phrase"></p>
        <div class="s-err" id="food-err" role="alert"></div>
        <div class="s-note" id="food-note"></div>
        <button type="button" class="s-del" id="food-del">Retirer de la bibliothèque</button>
      </div>
      ${keypadHTML('food', 'Enregistrer')}
    </div>
  </div>`);
  const el = $('#sheet-food');
  sheet = createSheet(el, () => { ($('#food-name') as HTMLInputElement).blur(); ($('#food-unit') as HTMLInputElement).blur(); });
  ed = createEditor({ kcal: { maxInt: 4, maxDec: 1 }, prot: { maxInt: 3, maxDec: 1 } }, ['kcal', 'prot'], paint);
  // Une valeur existante est remplacée par la première touche tapée dans son champ.
  const press = ed.press;
  ed.press = k => {
    if (fresh === ed.active && (/^\d$/.test(k) || k === ',')) ed.v[ed.active] = '';
    if (k === 'next') { press(k); fresh = ed.active; return; }
    fresh = null; press(k);
  };
  const focus = ed.focus;
  ed.focus = f => { fresh = f; focus(f); };
  bindKeypad(sheet, 'food', () => ed, save);

  on(el, 'click', '[data-close]', () => sheet.close());
  on(el, 'click', '[data-mode]', (_e, b) => {
    mode = b.dataset.mode as QtyMode;
    if (mode === 'pc' && !($('#food-unit') as HTMLInputElement).value) ($('#food-unit') as HTMLInputElement).focus();
    paint(ed);
  });
  on(el, 'click', '[data-cat]', (_e, b) => { category = b.dataset.cat as Category; paint(ed); });
  on(el, 'click', '[data-f]', (_e, b) => ed.focus(b.dataset.f!));
  $('#food-name').addEventListener('input', () => paint(ed));
  $('#food-unit').addEventListener('input', () => paint(ed));
  $('#food-del').addEventListener('click', remove);
}

/** Création (avec un nom pré-rempli éventuel) ou modification d'un aliment de la bibliothèque. */
export function openFoodEditor(o: Opts) {
  opts = o; tried = false;
  const f = o.food;
  mode = f?.mode ?? 'g';
  category = f?.category ?? o.category ?? 'proteines';
  ($('#food-name') as HTMLInputElement).value = f?.name ?? (o.name ? o.name.charAt(0).toUpperCase() + o.name.slice(1) : '');
  ($('#food-unit') as HTMLInputElement).value = f?.unit ?? '';
  ed.set('kcal', f?.kcal); ed.set('prot', f?.prot);
  ed.active = 'kcal'; fresh = 'kcal';
  $('#food-title').textContent = f ? 'Modifier l’aliment' : 'Nouvel aliment';
  $('#food-del').hidden = !f;
  $('#food-note').textContent = f?.builtin ? 'Valeurs moyennes courantes. Ajuste-les à ton produit si tu as l’étiquette.' : f ? 'Modifier un aliment ne change pas ce que tu as déjà noté.' : '';
  paint(ed);
  sheet.open();
  if (!f && !o.name) setTimeout(() => ($('#food-name') as HTMLInputElement).focus(), 320);
}

function problems(): string | null {
  const name = ($('#food-name') as HTMLInputElement).value.trim();
  if (!name) return 'Donne un nom à l’aliment.';
  const twin = store.foodList().find(x => x.id !== opts.food?.id && normalize(x.name) === normalize(name));
  if (twin) return `« ${twin.name} » existe déjà dans ta bibliothèque.`;
  if (ed.v.kcal === '') return 'Indique les calories.';
  if (ed.v.prot === '') return 'Indique les protéines (0 si aucune).';
  const blocking = validateFoodValues(mode, ed.num('kcal'), ed.num('prot')).find(i => i.blocking);
  return blocking?.message ?? null;
}

function paint(e: Editor) {
  const el = $('#sheet-food');
  el.style.setProperty('--mc', CAT_COLOR[category]);
  el.style.setProperty('--mon', CAT_ON[category]);
  el.querySelectorAll<HTMLElement>('[data-mode]').forEach(b => { b.classList.toggle('on', b.dataset.mode === mode); b.setAttribute('aria-checked', String(b.dataset.mode === mode)); });
  $('#food-cats').innerHTML = CATEGORIES.map(c => `<button type="button" data-cat="${c.id}" role="radio" aria-checked="${c.id === category}" class="${c.id === category ? 'on' : ''}" style="--cc:${CAT_COLOR[c.id]};--con:${CAT_ON[c.id]}"><i></i>${c.label}</button>`).join('');
  $('#food-unitrow').hidden = mode !== 'pc';
  const unit = ($('#food-unit') as HTMLInputElement).value.trim() || 'pièce';
  const tok = (f: string) => `<button type="button" class="tok num ${e.active === f ? 'on' : ''} ${e.shake === f ? 'shake' : ''} ${e.v[f] === '' ? 'empty' : ''}" data-f="${f}">${esc(e.v[f]) || '&nbsp;'}</button>`;
  $('#food-phrase').innerHTML = `${mode === 'pc' ? `Pour 1 ${esc(unit)}` : 'Pour 100 g'}&nbsp;: ${tok('kcal')} kcal et ${tok('prot')} g de protéines`;
  const issues = validateFoodValues(mode, e.num('kcal'), e.num('prot'));
  const p = problems();
  $('#food-err').textContent = (tried && p) || issues[0]?.message || '';
  $('#food-err').classList.toggle('warn', !tried && !!issues[0] && !issues[0].blocking);
  $('[data-pad="food"] [data-k="ok"]').classList.toggle('off', !!p);
  const sh = el.querySelector('.tok.shake'); if (sh) replay(sh as HTMLElement, 'shake');
}

function save() {
  tried = true;
  const p = problems();
  if (p) {
    if (p.includes('nom') || p.includes('existe')) ($('#food-name') as HTMLInputElement).focus();
    else ed.bump();
    paint(ed); return;
  }
  const food = store.saveFood({
    id: opts.food?.id, name: ($('#food-name') as HTMLInputElement).value, category, mode,
    kcal: ed.num('kcal'), prot: ed.num('prot'), unit: ($('#food-unit') as HTMLInputElement).value,
  });
  sheet.close();
  toast(`<i style="background:${CAT_COLOR[category]}"></i><span>${esc(food.name)} ${opts.food ? 'mis à jour' : 'ajouté à ta bibliothèque'}</span>`);
  opts.onSaved?.(food);
}

function remove() {
  const f = opts.food && store.deleteFood(opts.food.id);
  sheet.close();
  if (f) toast(`<span>${esc(f.name)} retiré de la bibliothèque</span>`, { label: 'Annuler', fn: () => store.restoreFood(f) });
}
