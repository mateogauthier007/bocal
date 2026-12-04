import { store } from '../../data/store';
import { ACTIVITY_LEVELS, estimatedExpenditure, suggestedProtein } from '../../domain/nutrition';
import type { Settings } from '../../domain/types';
import { $, on } from '../dom';
import { fmt } from '../format';
import { toast } from '../components';
import { applyTheme, go, registerView, ui } from '../app';
import { openValue } from '../sheets/value';

type NumPath = 'kcalGoal' | 'protGoal' | 'tolerance' | 'age' | 'height' | 'weight';
const FIELDS: Record<NumPath, { label: string; unit: string; min: number; max: number; dec: number }> = {
  kcalGoal: { label: 'Objectif calories', unit: 'kcal', min: 800, max: 6000, dec: 0 },
  protGoal: { label: 'Objectif protéines', unit: 'g', min: 20, max: 400, dec: 0 },
  tolerance: { label: 'Marge de la cible', unit: '%', min: 1, max: 20, dec: 0 },
  age: { label: 'Âge', unit: 'ans', min: 14, max: 100, dec: 0 },
  height: { label: 'Taille', unit: 'cm', min: 120, max: 230, dec: 0 },
  weight: { label: 'Poids', unit: 'kg', min: 30, max: 300, dec: 1 },
};
const isProfile = (p: NumPath): p is 'age' | 'height' | 'weight' => p === 'age' || p === 'height' || p === 'weight';
const valueOf = (p: NumPath) => (isProfile(p) ? store.settings.profile[p] : store.settings[p]);

function hint(p: NumPath): string | undefined {
  const pr = store.settings.profile;
  if (p === 'kcalGoal') return `D’après ton profil, ta dépense tourne autour de ${fmt(estimatedExpenditure(pr))} kcal.`;
  if (p === 'protGoal') return `Repère courant : 1,6 à 2,2 g par kilo, soit ${fmt(pr.weight * 1.6)} à ${fmt(pr.weight * 2.2)} g pour toi.`;
  if (p === 'tolerance') return 'Une journée à ± ce pourcentage de ton objectif compte comme « dans la cible ».';
  return undefined;
}

export function initSettings() {
  const el = $('#v-moi');
  registerView('moi', renderSettings);
  on(el, 'click', '[data-back]', () => go(ui.back === 'moi' ? 'jour' : ui.back));
  on(el, 'click', '[data-field]', (_e, b) => {
    const p = b.dataset.field as NumPath, f = FIELDS[p];
    openValue({
      title: f.label, unit: f.unit, value: valueOf(p), min: f.min, max: f.max, dec: f.dec, hint: hint(p),
      onSave: v => {
        const n = f.dec ? Math.round(v * 10) / 10 : Math.round(v);
        store.setSettings(isProfile(p) ? { profile: { ...store.settings.profile, [p]: n } } : { [p]: n } as Partial<Settings>);
      },
    });
  });
  on(el, 'click', '[data-opt]', (_e, b) => {
    const key = b.dataset.opt!, raw = b.dataset.val!;
    if (key === 'sex') store.setSettings({ profile: { ...store.settings.profile, sex: raw as 'h' | 'f' } });
    else if (key === 'activity') store.setSettings({ profile: { ...store.settings.profile, activity: Number(raw) } });
    else if (key === 'unit') store.setSettings({ unit: raw as Settings['unit'] });
    else if (key === 'decimals') store.setSettings({ decimals: raw === 'true' });
    else if (key === 'weekStart') store.setSettings({ weekStart: Number(raw) as 0 | 1 });
    else if (key === 'theme') { store.setSettings({ theme: raw as Settings['theme'] }); applyTheme(); }
  });
  on(el, 'click', '[data-apply]', () => {
    const p = store.settings.profile;
    store.setSettings({ kcalGoal: estimatedExpenditure(p), protGoal: suggestedProtein(p) });
    toast('<span>Objectifs mis à jour</span>');
  });
  on(el, 'click', '[data-backup]', exportBackup);
  on(el, 'click', '[data-csv]', () => share(new Blob(['﻿' + store.exportCSV()], { type: 'text/csv;charset=utf-8' }), `bocal-journal-${ui.today}.csv`));
  on(el, 'click', '[data-import]', () => ($('#import-file') as HTMLInputElement).click());
  el.addEventListener('change', async e => {
    const input = e.target as HTMLInputElement;
    if (input.id !== 'import-file' || !input.files?.[0]) return;
    const file = input.files[0];
    input.value = '';
    if (!confirm('Remplacer toutes les données de cet iPhone par celles de la sauvegarde ?')) return;
    try {
      const r = await store.importBackup(await file.text());
      applyTheme();
      toast(`<span>Sauvegarde restaurée · ${r.days} jour${r.days > 1 ? 's' : ''}, ${r.foods} aliments</span>`);
    } catch (err) {
      toast(`<span>${(err as Error).message}</span>`);
    }
  });
}

async function share(blob: Blob, name: string): Promise<boolean> {
  const file = new File([blob], name, { type: blob.type });
  // Sur iPhone : la feuille de partage permet d'enregistrer dans Fichiers, iCloud ou de l'envoyer.
  if (navigator.canShare?.({ files: [file] })) {
    try { await navigator.share({ files: [file] }); return true; }
    catch (err) { if ((err as Error).name === 'AbortError') return false; }
  }
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob); a.download = name;
  document.body.append(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 2000);
  return true;
}

async function exportBackup() {
  const ok = await share(new Blob([store.exportBackup()], { type: 'application/json' }), `bocal-sauvegarde-${ui.today}.json`);
  if (ok) { store.setSettings({ lastBackup: new Date().toISOString() }); toast('<span>Sauvegarde prête</span>'); }
}

export function renderSettings() {
  const s = store.settings, p = s.profile;
  const row = (path: NumPath) => {
    const f = FIELDS[path];
    return `<button type="button" class="srow" data-field="${path}"><span class="l">${f.label}</span><span class="v num">${path === 'tolerance' ? '± ' : ''}${fmt(valueOf(path), f.dec)}<small>${f.unit}</small></span></button>`;
  };
  const opt = (key: string, label: string, cur: string, o: [string, string][]) =>
    `<div class="srow"><span class="l">${label}</span><div class="sseg" role="radiogroup" aria-label="${label}">${o.map(([v, l]) => `<button type="button" role="radio" aria-checked="${cur === v}" data-opt="${key}" data-val="${v}" class="${cur === v ? 'on' : ''}">${l}</button>`).join('')}</div></div>`;
  const tdee = estimatedExpenditure(p), ps = suggestedProtein(p);
  const last = s.lastBackup ? new Date(s.lastBackup) : null;
  const days = store.loggedDays();

  $('#v-moi').innerHTML = `
    <header class="vh back"><button type="button" class="rb" data-back aria-label="Retour"><svg width="8" height="14" viewBox="0 0 8 14"><path d="M7 1L1 7l6 6" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg></button><h1 class="h1">Tes réglages</h1></header>
    <div class="glabel">Objectifs</div><div class="card">${row('kcalGoal')}${row('protGoal')}${row('tolerance')}</div>
    <div class="glabel">À propos de toi</div><div class="card">
      ${opt('sex', 'Sexe', p.sex, [['h', 'Homme'], ['f', 'Femme']])}${row('age')}${row('height')}${row('weight')}
      <div class="srow col"><span class="l">Activité physique</span><div class="acts">${ACTIVITY_LEVELS.map(a => `<button type="button" data-opt="activity" data-val="${a.v}" class="${a.v === p.activity ? 'on' : ''}" aria-pressed="${a.v === p.activity}">${a.label}</button>`).join('')}</div></div>
      <div class="est">D’après ces infos, ta dépense est d’environ <b>${fmt(tdee)} kcal</b> par jour et un bon repère protéines serait <b>${ps} g</b>. C’est une estimation (formule de Mifflin-St Jeor), pas une prescription.
      ${s.kcalGoal !== tdee || s.protGoal !== ps ? '<br><button type="button" data-apply>Utiliser ces repères</button>' : ''}</div></div>
    <div class="glabel">Affichage</div><div class="card">
      ${opt('unit', 'Unité de poids', s.unit, [['g', 'g'], ['oz', 'oz']])}${opt('decimals', 'Décimales', String(s.decimals), [['true', 'Oui'], ['false', 'Non']])}
      ${opt('weekStart', 'La semaine commence', String(s.weekStart), [['1', 'Lundi'], ['0', 'Dimanche']])}${opt('theme', 'Thème', s.theme, [['auto', 'Auto'], ['light', 'Clair'], ['dark', 'Sombre']])}</div>
    <div class="glabel">Tes données</div><div class="card">
      <button type="button" class="srow" data-backup><span class="l">Sauvegarder<small class="d">${last ? `Dernière : ${last.toLocaleDateString('fr-FR', { day: 'numeric', month: 'long' })}` : 'Jamais sauvegardé'}</small></span><span class="v">JSON</span></button>
      <button type="button" class="srow" data-import><span class="l">Restaurer une sauvegarde</span><span class="v">↺</span></button>
      <button type="button" class="srow" data-csv><span class="l">Exporter le journal<small class="d">Pour un tableur</small></span><span class="v">CSV</span></button>
      <input type="file" id="import-file" accept="application/json,.json" hidden></div>
    <p class="foot-note">Tout reste sur cet iPhone, sans compte ni serveur : ${days} jour${days > 1 ? 's' : ''} noté${days > 1 ? 's' : ''}, ${store.foods.size} aliments. Pense à sauvegarder de temps en temps (dans Fichiers ou iCloud) : si l’app est supprimée, ses données le sont aussi.</p>`;
}
