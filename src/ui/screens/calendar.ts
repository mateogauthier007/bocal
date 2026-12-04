import { store } from '../../data/store';
import { fromKey, longDate, monthLabel, weekLetters } from '../../domain/dates';
import { dayTotals, MEAL_ORDER, monthGrid, periodStats } from '../../domain/stats';
import { $, on } from '../dom';
import { esc, fmt, fmtN, fmtSigned, MEAL_COLOR, qtyLabel, STATUS_COLOR, STATUS_LABEL, STATUS_TINT } from '../format';
import { jarSVG, layers, paintLayers } from '../jar';
import { go, meButton, registerView, ui } from '../app';
import { openAdd } from '../sheets/add';

let y = new Date().getFullYear(), m = new Date().getMonth();
let sel = ui.today;

const CHEV = (d: string) => `<svg width="8" height="14" viewBox="0 0 8 14"><path d="${d}" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg>`;

export function initCalendar() {
  const el = $('#v-cal');
  registerView('cal', renderCalendar);
  on(el, 'click', '[data-month]', (_e, b) => {
    const d = new Date(y, m + Number(b.dataset.month), 1);
    y = d.getFullYear(); m = d.getMonth();
    renderCalendar();
  });
  on(el, 'click', '[data-cal]', (_e, b) => {
    sel = b.dataset.cal!;
    const d = fromKey(sel);
    if (d.getMonth() !== m || d.getFullYear() !== y) { y = d.getFullYear(); m = d.getMonth(); }
    renderCalendar();
    $('#cal-detail')?.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
  });
  on(el, 'click', '[data-open]', (_e, b) => { ui.cur = b.dataset.open!; go('jour'); });
  on(el, 'click', '[data-add-date]', (_e, b) => openAdd({ key: b.dataset.addDate! }));
}

export function renderCalendar() {
  const s = store.settings, today = ui.today;
  if (sel > today) sel = today;
  const t0 = new Date();
  const isCur = y === t0.getFullYear() && m === t0.getMonth();
  const cells = monthGrid(y, m, store.getDay, s, today);
  const ms = periodStats(cells.filter(c => c.inMonth && !c.future).map(c => c.key), store.getDay, s, today);

  const grid = weekLetters(s.weekStart).map(l => `<div class="wl">${l}</div>`).join('') + cells.map(c => {
    const st = c.future ? 'fut' : c.status;
    const fp = c.count ? Math.min(100, (c.kcal / c.goal) * 100) : 0;
    const label = `${fromKey(c.key).toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long' })}${c.count ? ` : ${fmt(c.kcal)} kcal, ${STATUS_LABEL[c.status]}` : ''}`;
    return `<button type="button" class="cell ${st} ${c.inMonth ? '' : 'out'} ${c.isToday ? 'today' : ''} ${c.key === sel ? 'sel' : ''}" style="--fc:${STATUS_TINT[c.status]};--fp:${fp}%" data-cal="${c.key}" ${c.future ? 'disabled' : ''} aria-label="${label}">${c.date}</button>`;
  }).join('');

  const t = dayTotals(sel, store.getDay(sel), s, today);
  const detail = t.count ? `
    <div class="dd"><div id="minijar">${jarSVG(t, { width: 66, lidOpen: t.status !== 'equilibre' && t.status !== 'surplus', label: false })}</div>
      <div><h2 class="h2">${sel === today ? 'Aujourd’hui' : longDate(sel)}</h2>
        <div class="pill-row"><span class="pill" style="background:${STATUS_TINT[t.status]}"><i style="background:${STATUS_COLOR[t.status]}"></i>${STATUS_LABEL[t.status]}</span></div>
        <div class="facts"><b>${fmt(t.kcal)} kcal</b> sur ${fmt(t.goal)}${t.status === 'encours' ? '' : `, écart <b>${fmtSigned(Math.round(t.delta))}</b>`}<br><b class="p">${fmtN(t.prot)} g</b> de protéines sur ${fmt(t.pgoal)}</div></div></div>
    <div class="minis">${MEAL_ORDER.flatMap(id => t.meals[id].items.map(it => `<div class="mini"><i style="background:${MEAL_COLOR[id]}"></i><span class="nm">${esc(it.name)}</span><span class="q">${qtyLabel(it.mode, it.qty, it.unit)}</span><span class="kk num">${fmt(it.kcalT)}</span></div>`)).join('')}</div>
    <button type="button" class="cta" data-open="${sel}">Ouvrir cette journée<svg width="14" height="10" viewBox="0 0 14 10"><path d="M1 5h12M9 1l4 4-4 4" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></svg></button>`
    : `<h2 class="h2">${sel === today ? 'Aujourd’hui' : longDate(sel)}</h2>
      <p class="facts">${sel === today ? 'Rien de noté pour l’instant.' : 'Rien n’a été noté ce jour-là. Tu peux le compléter après coup si tu t’en souviens.'}</p>
      <button type="button" class="cta" data-add-date="${sel}">${sel === today ? 'Ajouter un aliment' : 'Ajouter à cette date'}</button>`;

  $('#v-cal').innerHTML = `
    <header class="vh"><div><h1 class="h1">Calendrier</h1><div class="sub">${ms.n ? `${ms.n} jour${ms.n > 1 ? 's' : ''} noté${ms.n > 1 ? 's' : ''} ce mois-ci` : 'Touche un jour pour le revoir'}</div></div>${meButton()}</header>
    <div class="mnav"><button type="button" class="rb" data-month="-1" aria-label="Mois précédent">${CHEV('M7 1L1 7l6 6')}</button>
      <b>${monthLabel(y, m)}</b>
      <button type="button" class="rb" data-month="1" ${isCur ? 'disabled' : ''} aria-label="Mois suivant">${CHEV('M1 1l6 6-6 6')}</button></div>
    <div class="grid">${grid}</div>
    <div class="leg">${(['deficit', 'equilibre', 'surplus'] as const).map(st => `<span><i style="background:${STATUS_TINT[st]};box-shadow:inset 0 0 0 1.5px ${STATUS_COLOR[st]}"></i>${STATUS_LABEL[st]}<b class="num">${ms.counts[st]}</b></span>`).join('')}</div>
    <p class="facts small">Chaque pastille se remplit selon la part de l’objectif atteinte. « Dans la cible » : à ± ${fmt(s.tolerance)} % de l’objectif.</p>
    <div class="sec" id="cal-detail">${detail}</div>`;
  if (t.count) paintLayers($('#minijar svg') as unknown as SVGSVGElement, layers(t), null);
}
