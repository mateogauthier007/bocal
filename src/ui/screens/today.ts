import { store } from '../../data/store';
import { addDays, cap, dayLetter, fromKey, keyOf } from '../../domain/dates';
import { dayTotals, MEAL_ORDER } from '../../domain/stats';
import { $, countUp, nextFrame, on } from '../dom';
import { esc, fmt, fmtN, MEAL_COLOR, MEAL_ON, MEALS, qtyLabel, STATUS_COLOR, STATUS_LABEL, fmtSigned } from '../format';
import { emptyLayers, jarSVG, layers, paintLayers, type Layer } from '../jar';
import { meButton, registerView, ui } from '../app';
import { openAdd, openEditEntry } from '../sheets/add';

let prev: { key: string; layers: Layer[]; kcal: number; prot: number } | null = null;

export function initToday() {
  const el = $('#v-jour');
  registerView('jour', renderToday);
  on(el, 'click', '[data-day]', (_e, b) => { ui.cur = b.dataset.day!; renderToday(); });
  on(el, 'click', '[data-add]', (_e, b) => openAdd({ key: ui.cur, meal: b.dataset.add as any }));
  on(el, 'click', '[data-edit]', (_e, b) => {
    const entry = store.getDay(ui.cur)?.entries.find(x => x.id === b.dataset.edit);
    if (entry) openEditEntry(ui.cur, entry);
  });
  on(el, 'click', '[data-today]', () => { ui.cur = ui.today; renderToday(); });
}

function pillRange(): string[] {
  const today = fromKey(ui.today), cur = fromKey(ui.cur);
  const daysBack = Math.round((today.getTime() - cur.getTime()) / 864e5);
  const end = daysBack > 20 ? addDays(cur, Math.min(10, daysBack)) : today;
  return Array.from({ length: 21 }, (_, i) => keyOf(addDays(end, i - 20)));
}

export function renderToday() {
  const el = $('#v-jour');
  const s = store.settings, key = ui.cur, isToday = key === ui.today;
  const t = dayTotals(key, store.getDay(key), s, ui.today);
  const same = prev?.key === key;
  const geom = layers(t);
  const tol = (t.goal * s.tolerance) / 100;
  const closed = t.count > 0 && t.kcal >= t.goal - tol;

  const pills = pillRange().map(k => {
    const d = fromKey(k), st = dayTotals(k, store.getDay(k), s, ui.today).status;
    return `<button type="button" class="dp ${k === key ? 'sel' : ''}" data-day="${k}" aria-label="${d.toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long' })}">
      <span class="l">${k === ui.today ? 'Auj.' : dayLetter(d)}</span><span class="n">${d.getDate()}</span><span class="s" style="background:${STATUS_COLOR[st]}"></span></button>`;
  }).join('');

  let rest: string;
  if (!t.count) rest = isToday ? 'Ton bocal est vide pour l’instant' : 'Rien de noté ce jour-là';
  else if (!isToday) rest = STATUS_LABEL[t.status] + (t.status === 'equilibre' ? '' : ` · ${fmtSigned(Math.round(t.delta))} kcal`);
  // Calculé sur le total arrondi affiché, pour que « 380 » + « reste » tombe juste.
  else if (t.remaining > tol) rest = `Il te reste ${fmt(t.goal - Math.round(t.kcal))} kcal`;
  else if (t.remaining >= -tol) rest = 'Objectif atteint, bocal fermé';
  else rest = `${fmt(-t.remaining)} kcal au-delà, c’est noté`;

  const pmax = Math.max(t.pgoal, t.prot, 1);
  const notches = Array.from({ length: Math.floor(pmax / 20) }, (_, i) => `<i style="left:${(((i + 1) * 20) / pmax) * 100}%"></i>`).join('');
  const pDone = t.prot >= t.pgoal;
  const pCross = pDone && same && prev!.prot < t.pgoal;
  const fromK = same ? prev!.kcal : 0, fromP = same ? prev!.prot : 0;

  const meals = MEALS.map(m => {
    const M = t.meals[m.id];
    const items = M.items.map(it => `<button type="button" class="it ${it.id === ui.justAdded ? 'new' : ''}" data-edit="${it.id}">
      <span class="nm">${esc(it.name)}</span><span class="q">${qtyLabel(it.mode, it.qty, it.unit)}</span><span class="kk">${fmt(it.kcalT)}</span></button>`).join('');
    return `<div class="meal" style="--c:${MEAL_COLOR[m.id]};--on:${MEAL_ON[m.id]}">
      <div class="m-head"><h2 class="h2">${m.label}</h2><span class="k">${M.kcal ? fmtN(M.kcal) + ' kcal' : ''}</span></div>
      ${items || '<div class="empty">Rien pour le moment.</div>'}
      <button type="button" class="m-add" data-add="${m.id}"><i><svg width="10" height="10" viewBox="0 0 10 10"><path d="M5 1v8M1 5h8" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></svg></i>Ajouter</button>
    </div>`;
  }).join('');

  const title = isToday ? 'Aujourd’hui' : cap(fromKey(key).toLocaleDateString('fr-FR', { weekday: 'long' }));
  const sub = fromKey(key).toLocaleDateString('fr-FR', { weekday: isToday ? 'long' : undefined, day: 'numeric', month: 'long', year: fromKey(key).getFullYear() !== new Date().getFullYear() ? 'numeric' : undefined });

  el.innerHTML = `
    <header class="vh"><div><h1 class="h1">${title}</h1><div class="sub">${sub}${isToday ? '' : ' · <button type="button" class="linkish" data-today>revenir à aujourd’hui</button>'}</div></div>${meButton()}</header>
    <div class="days" id="days">${pills}</div>
    <div class="hero">
      <div id="jarwrap">${jarSVG(t, { lidOpen: !closed })}</div>
      <div class="info">
        <div class="k num" id="j-k">${fmt(fromK)}</div>
        <div class="of">kcal sur ${fmt(t.goal)}</div>
        <div class="rest">${rest}</div>
        <div class="prot"><div class="row"><span>Protéines</span><span><b class="num" id="j-p">${fmtN(fromP)}</b> / ${fmt(t.pgoal)} g</span></div>
          <div class="tube ${pDone ? 'done' : ''}"><b id="tube" style="width:${Math.min(100, (fromP / pmax) * 100)}%"></b>${notches}</div>
          ${pDone ? `<div class="burst ${pCross ? 'pop' : ''}"><svg width="16" height="16" viewBox="0 0 16 16"><circle cx="8" cy="8" r="7.2" fill="var(--prot)"/><path d="M4.8 8.2l2.2 2.2 4.2-4.6" fill="none" stroke="#fff" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/></svg>Objectif protéines atteint</div>` : ''}
        </div>
      </div>
    </div>
    <div class="legend">${MEAL_ORDER.map(id => `<span><i style="background:${MEAL_COLOR[id]}"></i>${MEALS.find(m => m.id === id)!.short}<b class="num">${fmt(t.meals[id].kcal)}</b></span>`).join('')}</div>
    <div class="meals">${meals}</div>`;

  paintLayers($('#jarwrap svg') as unknown as SVGSVGElement, geom, same ? prev!.layers : emptyLayers());
  nextFrame(() => {
    const tube = $('#tube'); if (tube) tube.style.width = Math.min(100, (t.prot / pmax) * 100) + '%';
    countUp($('#j-k'), t.kcal, fromK, n => fmt(n));
    countUp($('#j-p'), t.prot, fromP, n => fmtN(n));
  });
  prev = { key, layers: geom, kcal: t.kcal, prot: t.prot };

  const days = $('#days'), sel = days.querySelector('.sel') as HTMLElement | null;
  if (sel) days.scrollLeft = sel.offsetLeft - days.clientWidth / 2 + sel.clientWidth / 2;
  if (ui.justAdded) {
    const row = el.querySelector(`[data-edit="${ui.justAdded}"]`) as HTMLElement | null;
    if (row) el.scrollTo({ top: Math.max(0, (row.closest('.meal') as HTMLElement).offsetTop - 220), behavior: 'smooth' });
    ui.justAdded = null;
  }
}
