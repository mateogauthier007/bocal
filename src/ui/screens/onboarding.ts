import { store } from '../../data/store';
import { ACTIVITY_LEVELS, estimatedExpenditure, goalFromProfile, suggestedProtein } from '../../domain/nutrition';
import { $, on } from '../dom';
import { fmt } from '../format';
import { jarSVG } from '../jar';
import { dayTotals } from '../../domain/stats';
import { go, render, ui } from '../app';
import { cloud } from '../../cloud/sync';
import { openValue } from '../sheets/value';

/** Premier lancement : fixer ses deux objectifs, avec une estimation facultative. */
export function showOnboarding(root: HTMLElement) {
  root.insertAdjacentHTML('beforeend', '<div class="onboard" id="onboard"></div>');
  const el = $('#onboard');
  paint();
  requestAnimationFrame(() => el.classList.add('on'));

  on(el, 'click', '[data-ob]', (_e, b) => {
    const k = b.dataset.ob!;
    const s = store.settings, p = s.profile;
    const spec: Record<string, [string, string, number, number, number, number]> = {
      kcalGoal: ['Objectif calories', 'kcal', s.kcalGoal, 800, 6000, 0],
      protGoal: ['Objectif protéines', 'g', s.protGoal, 20, 400, 0],
      age: ['Âge', 'ans', p.age, 14, 100, 0],
      height: ['Taille', 'cm', p.height, 120, 230, 0],
      weight: ['Poids', 'kg', p.weight, 30, 300, 1],
    };
    const [title, unit, value, min, max, dec] = spec[k];
    openValue({
      title, unit, value, min, max, dec, onSave: v => {
        const n = dec ? Math.round(v * 10) / 10 : Math.round(v);
        if (k === 'kcalGoal' || k === 'protGoal') store.setSettings({ [k]: n });
        else store.setSettings({ profile: { ...store.settings.profile, [k]: n } });
        paint();
      },
    });
  });
  on(el, 'click', '[data-sex]', (_e, b) => { store.setSettings({ profile: { ...store.settings.profile, sex: b.dataset.sex as 'h' | 'f' } }); paint(); });
  on(el, 'click', '[data-gm]', (_e, b) => { store.setSettings({ goalMode: b.dataset.gm as 'deficit' | 'maintien' | 'surplus' }); paint(); });
  on(el, 'click', '[data-act]', (_e, b) => { store.setSettings({ profile: { ...store.settings.profile, activity: Number(b.dataset.act) } }); paint(); });
  on(el, 'click', '[data-estimate]', () => { el.classList.add('est-open'); paint(); });
  on(el, 'click', '[data-use]', () => {
    const p = store.settings.profile;
    store.setSettings({ kcalGoal: goalFromProfile(p, store.settings.goalMode, store.settings.goalDelta), protGoal: suggestedProtein(p) });
    el.classList.remove('est-open'); paint();
  });
  on(el, 'click', '[data-login]', () => {
    el.classList.remove('on');
    setTimeout(() => el.remove(), 450);
    go('moi');
  });
  on(el, 'click', '[data-start]', () => {
    store.setSettings({ onboarded: true });
    el.classList.remove('on');
    setTimeout(() => el.remove(), 450);
    render();
  });
}

function paint() {
  const el = $('#onboard'); if (!el) return;
  const s = store.settings, p = s.profile;
  const open = el.classList.contains('est-open');
  const t = dayTotals(ui.today, undefined, s, ui.today);
  const tdee = estimatedExpenditure(p), ps = suggestedProtein(p), target = goalFromProfile(p, s.goalMode, s.goalDelta);
  el.innerHTML = `
    <div class="ob-in">
      <div class="ob-jar">${jarSVG(t, { width: 92, lidOpen: true, label: false })}</div>
      <h1 class="ob-h">Un bocal par jour.</h1>
      <p class="ob-p">Chaque repas le remplit d’une couche de couleur. Quand tu atteins ton objectif, le couvercle se ferme. Un jour au-dessus ou en dessous, c’est noté, rien de plus.</p>
      <div class="glabel">Tes deux objectifs</div>
      <div class="card">
        <button type="button" class="srow" data-ob="kcalGoal"><span class="l">Calories par jour</span><span class="v num">${fmt(s.kcalGoal)}<small>kcal</small></span></button>
        <button type="button" class="srow" data-ob="protGoal"><span class="l">Protéines par jour</span><span class="v num">${fmt(s.protGoal)}<small>g</small></span></button>
      </div>
      ${open ? `<div class="card ob-est">
        <div class="srow"><span class="l">Sexe</span><div class="sseg">${[['h', 'Homme'], ['f', 'Femme']].map(([v, l]) => `<button type="button" data-sex="${v}" class="${p.sex === v ? 'on' : ''}">${l}</button>`).join('')}</div></div>
        <button type="button" class="srow" data-ob="age"><span class="l">Âge</span><span class="v num">${fmt(p.age)}<small>ans</small></span></button>
        <button type="button" class="srow" data-ob="height"><span class="l">Taille</span><span class="v num">${fmt(p.height)}<small>cm</small></span></button>
        <button type="button" class="srow" data-ob="weight"><span class="l">Poids</span><span class="v num">${fmt(p.weight, 1)}<small>kg</small></span></button>
        <div class="srow col"><span class="l">Activité physique</span><div class="acts">${ACTIVITY_LEVELS.map(a => `<button type="button" data-act="${a.v}" class="${a.v === p.activity ? 'on' : ''}">${a.label}</button>`).join('')}</div></div>
        <div class="srow"><span class="l">Ton objectif</span><div class="sseg">${[['deficit', 'Déficit'], ['maintien', 'Maintien'], ['surplus', 'Surplus']].map(([v, l]) => `<button type="button" data-gm="${v}" class="${s.goalMode === v ? 'on' : ''}">${l}</button>`).join('')}</div></div>
        <div class="est">Dépense estimée : <b>${fmt(tdee)} kcal</b> par jour${s.goalMode === 'maintien' ? '' : `, soit <b>${fmt(target)} kcal</b> avec un ${s.goalMode === 'deficit' ? 'déficit' : 'surplus'} de ${fmt(s.goalDelta)} kcal (modifiable ensuite)`}. Repère protéines : <b>${ps} g</b>.<br><button type="button" data-use>Prendre ces valeurs</button></div>
      </div>` : `<button type="button" class="linkish ob-link" data-estimate>Je ne sais pas, aide-moi à estimer</button>`}
      <p class="foot-note">Tu pourras tout changer plus tard depuis le bouton en haut à droite.</p>
      ${cloud.configured ? '<button type="button" class="linkish ob-link" data-login>J’ai déjà un compte : me connecter</button>' : ''}
    </div>
    <div class="ob-foot"><button type="button" class="cta wide" data-start>C’est parti</button></div>`;
}
