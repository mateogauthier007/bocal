import { store } from '../../data/store';
import { CATEGORIES, plural, searchFoods } from '../../domain/foods';
import { gramsToUnit, nutrients, unitToGrams, validateQty } from '../../domain/nutrition';
import { mealForHour, shortDate } from '../../domain/dates';
import type { Category, Entry, Food, MealId } from '../../domain/types';
import { $, on, replay } from '../dom';
import { baseLabel, CAT_COLOR, esc, fmt, fmtN, MEAL_COLOR, MEAL_ON, MEALS, meal, qtyLabel } from '../format';
import { bindKeypad, createEditor, createSheet, keypadHTML, toast, type Editor } from '../components';
import { go, render, ui } from '../app';
import { openFoodEditor } from './food';

type Snapshot = Pick<Food, 'name' | 'mode' | 'kcal' | 'prot' | 'unit'> & { id: string };
interface Ctx { key: string; meal: MealId; entry?: Entry; food?: Snapshot }

let ctx: Ctx = { key: ui.today, meal: 'dej' };
let step: 'pick' | 'qty' | 'meal' = 'pick';
let cat: Category | 'all' | 'recent' = 'all';
let sheet: ReturnType<typeof createSheet>;
let ed: Editor;
let fresh = true;
/** Repas complet : seulement le total kcal et protéines (photo estimée, restaurant…). */
let med: Editor;
let medFresh: string | null = null;
export const WHOLE_MEAL_UNIT = 'repas';
const isWholeMeal = (e: Entry) => !e.foodId && e.mode === 'pc' && e.unit === WHOLE_MEAL_UNIT;

const SEARCH_ICON = '<svg width="18" height="18" viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"><circle cx="8.5" cy="8.5" r="6"/><path d="M13 13l5 5"/></svg>';
const X = '<svg width="12" height="12" viewBox="0 0 12 12"><path d="M1 1l10 10M11 1L1 11" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></svg>';
const BACK = '<svg width="10" height="16" viewBox="0 0 10 16"><path d="M8 2L2 8l6 6" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/></svg>';

export function initAddSheet(root: HTMLElement) {
  root.insertAdjacentHTML('beforeend', `
  <div class="sheet tall" id="sheet-add" role="dialog" aria-modal="true" aria-labelledby="add-title">
    <div class="band">
      <div class="grip" data-grip><i></i></div>
      <div class="s-head"><button type="button" class="x" data-back aria-label="Retour à la bibliothèque">${BACK}</button><span class="h2" id="add-title"></span><button type="button" class="x" data-close aria-label="Fermer">${X}</button></div>
      <div class="chips" id="add-meals"></div>
      <div class="only-pick"><label class="search">${SEARCH_ICON}<input id="add-q" type="search" placeholder="Chercher un aliment" autocomplete="off" autocorrect="off" enterkeyhint="search"></label></div>
      <div class="only-qty"><div class="fname" id="add-fname"></div><p class="lib" id="add-phrase"></p><div class="res" id="add-res"></div></div>
      <div class="only-meal"><input class="name-in" id="meal-name" type="text" placeholder="Repas complet" maxlength="40" autocomplete="off" enterkeyhint="done" aria-label="Nom du repas (facultatif)"><p class="lib" id="meal-phrase"></p></div>
    </div>
    <div class="body">
      <div class="only-pick pick">
        <div class="cats" id="add-cats"></div>
        <div class="flist" id="add-list"></div>
      </div>
      <div class="only-qty qty">
        <div class="finfo" id="add-info"></div>
        <div class="quick" id="add-quick"></div>
        <div class="s-err" id="add-err" role="alert"></div>
        <button type="button" class="s-del" id="add-del">Retirer de ce repas</button>
        ${keypadHTML('add', 'Ajouter', { next: false })}
      </div>
      <div class="only-meal qty">
        <div class="finfo">Pour un repas dont tu connais seulement le total : estimation à partir d’une photo, d’un menu, d’une étiquette… Le nom est facultatif.</div>
        <div class="s-err" id="meal-err" role="alert"></div>
        <button type="button" class="s-del" id="meal-del">Retirer de ce repas</button>
        ${keypadHTML('meal', 'Ajouter')}
      </div>
    </div>
  </div>`);
  const el = $('#sheet-add');
  sheet = createSheet(el, () => { $('#add-q').blur(); $('#meal-name').blur(); });
  ed = createEditor({ q: { maxInt: 4, maxDec: 1 } }, ['q'], paintQty);
  // La quantité proposée (1 œuf, la dernière fois…) est remplacée par la première touche tapée.
  const press = ed.press;
  ed.press = k => { if (fresh && (/^\d$/.test(k) || k === ',')) ed.v.q = ''; fresh = false; press(k); };
  bindKeypad(sheet, 'add', () => ed, submit);

  med = createEditor({ kcal: { maxInt: 4, maxDec: 1 }, prot: { maxInt: 3, maxDec: 1 } }, ['kcal', 'prot'], paintMeal);
  const mpress = med.press;
  med.press = k => {
    if (medFresh === med.active && (/^\d$/.test(k) || k === ',')) med.v[med.active] = '';
    if (k === 'next') { mpress(k); medFresh = med.active; return; }
    medFresh = null; mpress(k);
  };
  const mfocus = med.focus;
  med.focus = fl => { medFresh = fl; mfocus(fl); };
  bindKeypad(sheet, 'meal', () => med, submitMeal);
  on(el, 'click', '#meal-phrase [data-f]', (_e, b) => med.focus(b.dataset.f!));
  on(el, 'click', '[data-wholemeal]', () => openWholeMeal());
  $('#meal-name').addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); ($('#meal-name') as HTMLInputElement).blur(); } });
  $('#meal-del').addEventListener('click', removeEntry);

  on(el, 'click', '[data-close]', () => sheet.close());
  on(el, 'click', '[data-back]', () => { if (!ctx.entry) setStep('pick'); });
  on(el, 'click', '[data-meal]', (_e, b) => { ctx.meal = b.dataset.meal as MealId; paintHead(); });
  on(el, 'click', '[data-cat]', (_e, b) => { cat = b.dataset.cat as typeof cat; paintPicker(); });
  on(el, 'click', '[data-pick]', (_e, b) => { const f = store.foods.get(b.dataset.pick!); if (f) choose(f); });
  on(el, 'click', '[data-new]', () => openFoodEditor({ name: ($('#add-q') as HTMLInputElement).value.trim(), category: cat !== 'all' && cat !== 'recent' ? cat : undefined, onSaved: f => choose(f) }));
  on(el, 'click', '[data-editfood]', () => {
    const f = ctx.food && store.foods.get(ctx.food.id);
    if (f) openFoodEditor({ food: f, onSaved: nf => { ctx.food = snapshot(nf); paintQty(ed); paintHead(); } });
  });
  on(el, 'click', '[data-quick]', (_e, b) => { ed.set('q', Number(b.dataset.quick)); fresh = true; paintQty(ed); });
  $('#add-q').addEventListener('input', () => paintPicker());
  $('#add-q').addEventListener('keydown', e => { if (e.key === 'Enter') { e.preventDefault(); ($('#add-q') as HTMLInputElement).blur(); } });
  $('#add-del').addEventListener('click', removeEntry);
}

const snapshot = (f: Food): Snapshot => ({ id: f.id, name: f.name, mode: f.mode, kcal: f.kcal, prot: f.prot, unit: f.unit });

/** Ouvre l'ajout : choix dans la bibliothèque, puis quantité. */
export function openAdd({ key = ui.today, meal: m }: { key?: string; meal?: MealId } = {}) {
  ctx = { key, meal: m ?? mealForHour(new Date().getHours() + new Date().getMinutes() / 60) };
  ($('#add-q') as HTMLInputElement).value = '';
  cat = store.foodList().some(f => f.last) ? 'recent' : 'all';
  setStep('pick');
  paintHead(); paintPicker();
  $('#add-list').scrollTop = 0;
  sheet.open();
}

/** Ouvre directement la quantité d'une ligne existante. */
export function openEditEntry(key: string, entry: Entry) {
  if (isWholeMeal(entry)) {
    ctx = { key, meal: entry.meal, entry };
    openWholeMeal(entry);
    sheet.open();
    return;
  }
  ctx = { key, meal: entry.meal, entry, food: { id: entry.foodId ?? '', name: entry.name, mode: entry.mode, kcal: entry.kcal, prot: entry.prot, unit: entry.unit } };
  ed.set('q', entry.mode === 'g' ? gramsToUnit(entry.qty, store.settings.unit) : entry.qty);
  fresh = true;
  setStep('qty');
  paintHead(); paintQty(ed);
  sheet.open();
}

function choose(f: Food) {
  ctx.food = snapshot(f);
  ed.set('q', f.lastQty != null ? (f.mode === 'g' ? gramsToUnit(f.lastQty, store.settings.unit) : f.lastQty) : f.mode === 'pc' ? 1 : null);
  ed.active = 'q'; fresh = true;
  setStep('qty'); paintHead(); paintQty(ed);
}

function setStep(s: typeof step) {
  step = s;
  const el = $('#sheet-add');
  el.classList.toggle('is-pick', s === 'pick');
  el.classList.toggle('is-qty', s === 'qty');
  el.classList.toggle('is-meal', s === 'meal');
  ($('[data-back]', el) as HTMLElement).style.visibility = s !== 'pick' && !ctx.entry ? 'visible' : 'hidden';
  $('#add-del').hidden = !ctx.entry;
  $('#meal-del').hidden = !ctx.entry;
  $('[data-pad="add"] [data-k="ok"]').textContent = ctx.entry ? 'Enregistrer' : 'Ajouter';
  $('[data-pad="meal"] [data-k="ok"]').textContent = ctx.entry ? 'Enregistrer' : 'Ajouter';
  if (s === 'pick') { $('#add-err').textContent = ''; $('#meal-err').textContent = ''; }
}

function paintHead() {
  const el = $('#sheet-add');
  el.style.setProperty('--mc', MEAL_COLOR[ctx.meal]);
  el.style.setProperty('--mon', MEAL_ON[ctx.meal]);
  const when = ctx.key === ui.today ? '' : ` · ${shortDate(ctx.key)}`;
  $('#add-title').textContent = (ctx.entry ? 'Modifier' : 'Ajouter ' + meal(ctx.meal).to) + when;
  $('#add-meals').innerHTML = MEALS.map(m => `<button type="button" data-meal="${m.id}" class="${m.id === ctx.meal ? 'on' : ''}" aria-pressed="${m.id === ctx.meal}">${m.short}</button>`).join('');
}

/* ---------- Étape 1 : la bibliothèque ---------- */
function paintPicker() {
  const q = ($('#add-q') as HTMLInputElement).value;
  const foods = store.foodList();
  const hasRecent = foods.some(f => f.last);
  if (cat === 'recent' && !hasRecent) cat = 'all';
  const effective = q ? 'all' : cat;
  $('#add-cats').innerHTML = [
    ...(hasRecent ? [['recent', 'Récents'] as const] : []), ['all', 'Tout'] as const,
    ...CATEGORIES.map(c => [c.id, c.short] as const),
  ].map(([id, label]) => `<button type="button" data-cat="${id}" class="${id === effective ? 'on' : ''}" ${q ? 'disabled' : ''}>${id !== 'all' && id !== 'recent' ? `<i style="background:${CAT_COLOR[id as Category]}"></i>` : ''}${label}</button>`).join('');

  const list = searchFoods(foods, q, effective);
  let html = '';
  if (!list.length && q) {
    html = `<div class="nores">Rien ne s’appelle « ${esc(q)} » dans ta bibliothèque.</div><button type="button" class="newfood primary" data-new>Créer « ${esc(q)} »</button>`;
  } else if (effective === 'all' && !q) {
    html = CATEGORIES.map(c => {
      const items = list.filter(f => f.category === c.id);
      return items.length ? `<div class="fgroup"><div class="fgh"><i style="background:${CAT_COLOR[c.id]}"></i>${c.label}</div>${items.map(foodRow).join('')}</div>` : '';
    }).join('') + `<button type="button" class="newfood" data-new>+ Nouvel aliment</button>`;
  } else {
    html = list.map(foodRow).join('') + `<button type="button" class="newfood" data-new>+ Nouvel aliment${q ? ` « ${esc(q)} »` : ''}</button>`;
  }
  if (!q) html = `<button type="button" class="wholemeal" data-wholemeal><span class="wm-i" aria-hidden="true"><svg width="20" height="20" viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><circle cx="10" cy="10" r="7.5"/><path d="M10 2.5v15M3.5 6.5l13 7M3.5 13.5l13-7"/></svg></span><span class="nm">Repas complet<small>Tu connais seulement le total : kcal et protéines</small></span></button>` + html;
  $('#add-list').innerHTML = html;
}

function foodRow(f: Food): string {
  const last = f.lastQty != null ? ` · dernière fois ${qtyLabel(f.mode, f.lastQty, f.unit)}` : '';
  return `<button type="button" class="food" data-pick="${f.id}">
    <i class="cdot" style="background:${CAT_COLOR[f.category]}"></i>
    <span class="nm">${esc(f.name)}<small>${fmt(f.kcal, 1)} kcal · ${fmt(f.prot, 1)} g prot. ${esc(baseLabel(f.mode, f.unit))}${last}</small></span>
    <span class="go" aria-hidden="true"><svg width="12" height="12" viewBox="0 0 12 12"><path d="M6 1v10M1 6h10" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></svg></span></button>`;
}

/* ---------- Étape 2 : la quantité ---------- */
function grams(): number {
  const v = ed.num('q');
  return ctx.food?.mode === 'g' ? unitToGrams(v, store.settings.unit) : v;
}

function paintQty(e: Editor) {
  const f = ctx.food; if (!f) return;
  const u = store.settings.unit;
  const v = e.v.q, n = e.num('q');
  const unitWord = f.mode === 'pc' ? plural(f.unit || 'pièce', n || 1) : u;
  $('#add-fname').textContent = f.name;
  $('#add-phrase').innerHTML = `<button type="button" class="tok num on ${e.shake ? 'shake' : ''}" data-f="q">${esc(v)}</button> ${esc(unitWord)}`;
  const r = nutrients(f.mode, grams(), f.kcal, f.prot);
  $('#add-res').innerHTML = `= <b class="num">${fmtN(r.kcal)}</b> kcal · <b class="num p">${fmtN(r.prot)}</b> g de protéines`;
  $('#add-info').innerHTML = `${fmt(f.kcal, 1)} kcal et ${fmt(f.prot, 1)} g de protéines ${f.mode === 'pc' ? `par ${esc(f.unit || 'pièce')}` : 'pour 100 g'}${!ctx.entry && store.foods.has(f.id) ? ' · <button type="button" class="linkish" data-editfood>modifier l’aliment</button>' : ''}`;
  const lib = store.foods.get(f.id);
  const quick = f.mode === 'pc' ? [1, 2, 3, 4] : u === 'oz' ? [1, 2, 4, 6] : [50, 100, 150, 200];
  const lastQ = lib?.lastQty != null && !ctx.entry ? (f.mode === 'g' ? gramsToUnit(lib.lastQty, u) : lib.lastQty) : null;
  $('#add-quick').innerHTML = (lastQ != null && !quick.includes(lastQ) ? `<button type="button" data-quick="${lastQ}" class="last">Comme la dernière fois · ${fmt(lastQ, 2)}</button>` : '')
    + quick.map(q => `<button type="button" data-quick="${q}" class="${n === q ? 'on' : ''}">${fmt(q)}${f.mode === 'g' ? ' ' + u : ''}</button>`).join('');
  const issues = validateQty(f.mode, grams());
  $('#add-err').textContent = issues[0]?.message ?? '';
  $('[data-pad="add"] [data-k="ok"]').classList.toggle('off', !(n > 0) || issues.length > 0);
  if (e.shake) replay($('#add-phrase .tok'), 'shake');
}

function submit() {
  const f = ctx.food; if (!f) return;
  const qty = grams();
  if (!(qty > 0)) { $('#add-err').textContent = f.mode === 'pc' ? 'Combien en as-tu pris ?' : 'Indique la quantité.'; ed.bump(); return; }
  if (validateQty(f.mode, qty).length) { ed.bump(); return; }
  const r = nutrients(f.mode, qty, f.kcal, f.prot);
  if (ctx.entry) {
    store.updateEntry(ctx.key, ctx.entry.id, { qty, meal: ctx.meal });
    ui.justAdded = ctx.entry.id;
  } else {
    ui.justAdded = store.addEntry(ctx.key, ctx.meal, f, qty).id;
  }
  sheet.close();
  toast(`<i style="background:${MEAL_COLOR[ctx.meal]}"></i><span>${ctx.entry ? 'Modifié' : `${esc(qtyLabel(f.mode, qty, f.unit))} ${meal(ctx.meal).to}`} · ${fmtN(r.kcal)} kcal</span>`);
  ui.cur = ctx.key;
  if (ui.view !== 'jour') go('jour'); else render();
}

function removeEntry() {
  if (!ctx.entry) return;
  const key = ctx.key;
  const removed = store.removeEntry(key, ctx.entry.id);
  sheet.close();
  if (removed) toast(`<span>${esc(removed.entry.name)} retiré</span>`, { label: 'Annuler', fn: () => store.restoreEntry(key, removed) });
}

/* ---------- Repas complet ---------- */
function openWholeMeal(entry?: Entry) {
  ($('#meal-name') as HTMLInputElement).value = entry && entry.name !== 'Repas complet' ? entry.name : '';
  med.set('kcal', entry?.kcal); med.set('prot', entry?.prot);
  med.active = 'kcal'; medFresh = entry ? 'kcal' : null;
  setStep('meal'); paintHead(); paintMeal(med);
}

function mealProblem(): string | null {
  if (med.v.kcal === '' || !(med.num('kcal') > 0)) return 'Indique les calories du repas.';
  if (med.v.prot === '') return 'Indique les protéines (0 si aucune).';
  if (med.num('kcal') > 5000) return 'Plus de 5 000 kcal pour un repas ? Vérifie la valeur.';
  if (med.num('prot') > 400) return 'Plus de 400 g de protéines pour un repas ? Vérifie la valeur.';
  if (med.num('prot') * 4 > med.num('kcal') * 1.05) return 'Les protéines dépassent l’énergie indiquée : les deux valeurs sont-elles inversées ?';
  return null;
}

function paintMeal(e: Editor) {
  const tok = (f: string) => `<button type="button" class="tok num ${e.active === f ? 'on' : ''} ${e.shake === f ? 'shake' : ''}" data-f="${f}">${esc(e.v[f]) || '&nbsp;'}</button>`;
  $('#meal-phrase').innerHTML = `${tok('kcal')} kcal et ${tok('prot')} g de protéines`;
  const p = mealProblem();
  const shown = e.v.kcal !== '' && e.v.prot !== '' ? p : null;
  $('#meal-err').textContent = shown ?? '';
  $('[data-pad="meal"] [data-k="ok"]').classList.toggle('off', !!p);
  const sh = $('#meal-phrase .tok.shake'); if (sh) replay(sh as HTMLElement, 'shake');
}

function submitMeal() {
  const p = mealProblem();
  if (p) { $('#meal-err').textContent = p; if (med.v.kcal !== '' && med.v.prot === '') med.active = 'prot'; med.bump(); return; }
  const name = ($('#meal-name') as HTMLInputElement).value.trim() || 'Repas complet';
  const kcal = med.num('kcal'), prot = med.num('prot');
  if (ctx.entry) {
    store.updateEntry(ctx.key, ctx.entry.id, { name, kcal, prot, meal: ctx.meal });
    ui.justAdded = ctx.entry.id;
  } else {
    ui.justAdded = store.addEntry(ctx.key, ctx.meal, { id: '', name, mode: 'pc', kcal, prot, unit: WHOLE_MEAL_UNIT }, 1).id;
  }
  sheet.close();
  toast(`<i style="background:${MEAL_COLOR[ctx.meal]}"></i><span>${ctx.entry ? 'Modifié' : `${esc(name)} ${meal(ctx.meal).to}`} · ${fmtN(kcal)} kcal</span>`);
  ui.cur = ctx.key;
  if (ui.view !== 'jour') go('jour'); else render();
}
