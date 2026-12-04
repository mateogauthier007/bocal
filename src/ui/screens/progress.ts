import { store } from '../../data/store';
import { fromKey, lastKeys, shiftKey } from '../../domain/dates';
import { classify, months, periodStats, weeks } from '../../domain/stats';
import { $, on } from '../dom';
import { fmt, STATUS_COLOR, STATUS_TINT } from '../format';
import { meButton, registerView, ui } from '../app';

let period: 7 | 30 = 7;

export function initProgress() {
  const el = $('#v-prog');
  registerView('prog', renderProgress);
  on(el, 'click', '[data-p]', (_e, b) => { period = Number(b.dataset.p) as 7 | 30; renderProgress(); });
}

const W = 353, H = 150, BASE = H - 18, CAP = 1.3;
const yOf = (r: number) => BASE - (Math.min(CAP, r) / CAP) * (BASE - 6);

export function renderProgress() {
  const s = store.settings, today = ui.today, get = store.getDay;
  const yesterday = shiftKey(today, -1);
  const keys = lastKeys(period, yesterday);
  const st = periodStats(keys, get, s, today);
  const tol = s.tolerance / 100;

  // Barres : chaque journée rapportée à son objectif (le pointillé = 100 %).
  const gap = period === 7 ? 12 : 3, bw = (W - gap * (period - 1)) / period;
  let bars = '';
  st.days.forEach((d, i) => {
    const x = i * (bw + gap);
    if (d.count) {
      const yy = yOf(d.kcal / d.goal);
      bars += `<rect x="${x}" y="${yy}" width="${bw}" height="${BASE - yy}" rx="${Math.min(bw / 2, 10)}" fill="${STATUS_TINT[d.status]}"/><rect x="${x}" y="${yy}" width="${bw}" height="${Math.min(5, BASE - yy)}" rx="${Math.min(bw / 2, 3)}" fill="${STATUS_COLOR[d.status]}"/>`;
    } else bars += `<rect x="${x}" y="${BASE - 6}" width="${bw}" height="6" rx="3" fill="var(--bg2)"/>`;
    const date = fromKey(d.key);
    const lab = period === 7 ? date.toLocaleDateString('fr-FR', { weekday: 'narrow' }).toUpperCase() : i % 7 === 6 || i === 0 ? String(date.getDate()) : '';
    if (lab) bars += `<text x="${x + bw / 2}" y="${H - 2}" text-anchor="middle" font-size="11" font-weight="600" fill="var(--ink3)">${lab}</text>`;
  });
  bars += `<line x1="0" x2="${W}" y1="${yOf(1)}" y2="${yOf(1)}" stroke="var(--ink)" stroke-width="1.6" stroke-dasharray="5 4"/>`;

  const delta = st.avgDelta;
  const verdict = Math.abs(delta) <= st.avgGoal * tol ? 'Pile dans ta cible'
    : delta < 0 ? `Soit <b>${fmt(-delta)} kcal</b> sous ton objectif` : `Soit <b>${fmt(delta)} kcal</b> au-dessus de ton objectif`;

  const wk = weeks(6, get, s, today).reverse();
  const WMAX = 1.3;
  const wrows = wk.map((w, i) => {
    const d = fromKey(w.start);
    // La semaine en cours ne compte que les jours terminés.
    const stt = w.n ? classify(w.avgKcal, w.avgGoal, s.tolerance) : null;
    const r = w.n ? w.avgKcal / w.avgGoal : 0;
    return `<div class="wrow"><span>${i === 0 ? 'Cette semaine' : `Sem. du ${d.getDate()} ${d.toLocaleDateString('fr-FR', { month: 'short' })}`}</span>
      <span class="bar">${stt ? `<b style="width:${(Math.min(r, WMAX) / WMAX) * 100}%;background:${STATUS_TINT[stt]};box-shadow:inset -4px 0 0 ${STATUS_COLOR[stt]}"></b>` : ''}<i style="left:${(1 / WMAX) * 100}%"></i></span>
      <span class="v num">${w.n ? fmt(w.avgKcal) : '—'}</span></div>`;
  }).join('');

  const mo = months(3, get, s, today).reverse();
  const w12 = weeks(12, get, s, today);
  const cells = w12.map(w => w.keys.map(k => `<i class="${k > today ? 'fut' : get(k)?.entries.length ? 'on' : ''}"></i>`).join('')).join('');
  const r4 = periodStats(lastKeys(28, yesterday), get, s, today);
  const regMsg = r4.n >= 24 ? 'Belle constance.' : r4.n >= 14 ? 'Chaque jour noté compte.' : r4.n ? 'Reviens quand tu veux, ton bocal t’attend.' : 'Ton premier jour complet apparaîtra ici demain.';

  const dist = (['deficit', 'equilibre', 'surplus'] as const);
  const label = { deficit: 'sous l’objectif', equilibre: 'dans la cible', surplus: 'au-dessus' };

  $('#v-prog').innerHTML = `
    <header class="vh"><div><h1 class="h1">Ta progression</h1><div class="sub">Journées terminées, hors aujourd’hui</div></div>${meButton()}</header>
    <div class="seg" role="tablist"><button type="button" data-p="7" class="${period === 7 ? 'on' : ''}" role="tab" aria-selected="${period === 7}">7 jours</button><button type="button" data-p="30" class="${period === 30 ? 'on' : ''}" role="tab" aria-selected="${period === 30}">30 jours</button></div>
    ${st.n ? `<p class="state">En moyenne, <b class="num">${fmt(st.avgKcal)}</b> kcal par jour<br>et <b class="p num">${fmt(st.avgProt)}</b> g de protéines.</p>
    <p class="state-sub">${verdict}, sur ${st.n} jour${st.n > 1 ? 's' : ''} noté${st.n > 1 ? 's' : ''}. Objectif protéines atteint <b>${st.protHits} fois</b>.</p>
    <svg class="chart" viewBox="0 0 ${W} ${H}" width="100%" role="img" aria-label="Calories de chaque jour rapportées à l’objectif">${bars}</svg>`
    : `<div class="nodata"><p class="state-sub">Pas encore de journée terminée sur cette période. Les moyennes apparaissent dès le lendemain de ton premier jour noté.</p></div>`}
    <div class="sec"><h2 class="h2">Comment se répartissent tes journées</h2>
      <div class="dist">${st.n ? dist.map(k => `<i style="flex-grow:${st.counts[k]};background:${STATUS_COLOR[k]}"></i>`).join('') : '<i style="flex-grow:1;background:var(--bg2)"></i>'}</div>
      <div class="dlab">${dist.map(k => `<div><b class="num">${st.counts[k]}</b>${label[k]}</div>`).join('')}</div></div>
    <div class="sec"><h2 class="h2">Tes semaines</h2><div class="wrows">${wrows}</div>
      <p class="facts small">Moyenne par jour noté. Le trait noir marque ton objectif.</p></div>
    <div class="sec"><h2 class="h2">Tes mois</h2><div class="months">${mo.map(x => `<div><span class="ml">${x.label}</span><b class="num">${x.n ? fmt(x.avgKcal) : '—'}</b><small>kcal / jour</small><small class="p">${x.n ? fmt(x.avgProt) + ' g prot.' : '&nbsp;'}</small><small>${x.n} jour${x.n > 1 ? 's' : ''}</small></div>`).join('')}</div></div>
    <div class="sec"><h2 class="h2">Ta régularité</h2>
      <p class="state-sub">Tu as noté <b>${r4.n} jour${r4.n > 1 ? 's' : ''}</b> sur les 28 derniers. ${regMsg}</p>
      <div class="weeks12" aria-hidden="true">${cells}</div><div class="caption"><span>il y a 12 semaines</span><span>cette semaine</span></div></div>`;
}
