import { store } from '../../data/store';
import { ACTIVITY_LEVELS, estimatedExpenditure, goalFromProfile, suggestedProtein } from '../../domain/nutrition';
import type { Settings } from '../../domain/types';
import { $, on } from '../dom';
import { fmt } from '../format';
import { toast } from '../components';
import { applyTheme, go, registerView, ui } from '../app';
import { openValue } from '../sheets/value';
import { cloud, onCloudChange, resetPassword, signIn, signOut, signUp, syncNow, updatePassword } from '../../cloud/sync';
import { esc } from '../format';

/* Champs du formulaire de compte, conservés entre deux rendus de l'écran. */
const form = { email: '', password: '', msg: '', err: false, busy: false };

type NumPath = 'kcalGoal' | 'protGoal' | 'tolerance' | 'goalDelta' | 'age' | 'height' | 'weight';
const FIELDS: Record<NumPath, { label: string; unit: string; min: number; max: number; dec: number }> = {
  kcalGoal: { label: 'Objectif calories', unit: 'kcal', min: 800, max: 6000, dec: 0 },
  protGoal: { label: 'Objectif protéines', unit: 'g', min: 20, max: 400, dec: 0 },
  tolerance: { label: 'Marge de la cible', unit: '%', min: 1, max: 20, dec: 0 },
  goalDelta: { label: 'Écart à ta dépense', unit: 'kcal', min: 50, max: 1500, dec: 0 },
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
  if (p === 'goalDelta') return 'Un écart de 300 à 500 kcal par jour est un repère courant pour perdre ou prendre du poids progressivement.';
  if (p === 'tolerance') return 'Une journée à ± ce pourcentage de ton objectif compte comme « dans la cible ».';
  return undefined;
}

export function initSettings() {
  const el = $('#v-moi');
  registerView('moi', renderSettings);
  onCloudChange(() => { if (ui.view === 'moi') renderSettings(); });
  el.addEventListener('input', e => {
    const t = e.target as HTMLInputElement;
    if (t.id === 'acc-email') form.email = t.value;
    if (t.id === 'acc-pass') form.password = t.value;
  });
  const act = async (fn: () => Promise<void>) => { if (form.busy) return; form.busy = true; renderSettings(); try { await fn(); } finally { form.busy = false; renderSettings(); } };
  const say = (msg: string, err = false) => { form.msg = msg; form.err = err; };
  on(el, 'submit', '#acc-form', e => e.preventDefault());
  on(el, 'click', '[data-signin]', () => act(async () => {
    if (!form.email || !form.password) return say('Entre ton e-mail et ton mot de passe.', true);
    const err = await signIn(form.email, form.password);
    if (err) say(err, true); else { say(''); form.password = ''; }
  }));
  on(el, 'click', '[data-signup]', () => act(async () => {
    if (!form.email || !form.password) return say('Entre un e-mail et choisis un mot de passe.', true);
    const r = await signUp(form.email, form.password);
    if (r.error) say(r.error, true);
    else if (r.confirm) say('Compte créé. Ouvre le lien reçu par e-mail pour le confirmer, puis connecte-toi.');
    else { say(''); form.password = ''; }
  }));
  on(el, 'click', '[data-forgot]', () => act(async () => {
    if (!form.email) return say('Entre ton e-mail, puis touche « Mot de passe oublié ».', true);
    const err = await resetPassword(form.email);
    say(err ?? 'E-mail envoyé : ouvre le lien sur cet iPhone pour choisir un nouveau mot de passe.', !!err);
  }));
  on(el, 'click', '[data-newpass]', () => act(async () => {
    const err = await updatePassword(form.password);
    if (err) say(err, true); else { say('Mot de passe modifié.'); form.password = ''; }
  }));
  on(el, 'click', '[data-sync]', () => syncNow());
  on(el, 'click', '[data-signout]', () => act(async () => {
    if (!confirm('Se déconnecter ? Tes données restent sur cet iPhone et dans ton compte.')) return;
    await signOut(); say('');
  }));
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
    else if (key === 'goalMode') store.setSettings({ goalMode: raw as Settings['goalMode'] });
    else if (key === 'activity') store.setSettings({ profile: { ...store.settings.profile, activity: Number(raw) } });
    else if (key === 'unit') store.setSettings({ unit: raw as Settings['unit'] });
    else if (key === 'decimals') store.setSettings({ decimals: raw === 'true' });
    else if (key === 'weekStart') store.setSettings({ weekStart: Number(raw) as 0 | 1 });
    else if (key === 'theme') { store.setSettings({ theme: raw as Settings['theme'] }); applyTheme(); }
  });
  on(el, 'click', '[data-apply]', () => {
    const p = store.settings.profile;
    store.setSettings({ kcalGoal: goalFromProfile(p, store.settings.goalMode, store.settings.goalDelta), protGoal: suggestedProtein(p) });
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
  const target = goalFromProfile(p, s.goalMode, s.goalDelta);
  const sign = s.goalMode === 'deficit' ? '− ' : '+ ';
  const last = s.lastBackup ? new Date(s.lastBackup) : null;
  const days = store.loggedDays();

  $('#v-moi').innerHTML = `
    <header class="vh back"><button type="button" class="rb" data-back aria-label="Retour"><svg width="8" height="14" viewBox="0 0 8 14"><path d="M7 1L1 7l6 6" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg></button><h1 class="h1">Tes réglages</h1></header>
    ${accountHTML()}
    <div class="glabel">Objectifs</div><div class="card">${row('kcalGoal')}${row('protGoal')}${row('tolerance')}</div>
    <div class="glabel">À propos de toi</div><div class="card">
      ${opt('sex', 'Sexe', p.sex, [['h', 'Homme'], ['f', 'Femme']])}${row('age')}${row('height')}${row('weight')}
      <div class="srow col"><span class="l">Activité physique</span><div class="acts">${ACTIVITY_LEVELS.map(a => `<button type="button" data-opt="activity" data-val="${a.v}" class="${a.v === p.activity ? 'on' : ''}" aria-pressed="${a.v === p.activity}">${a.label}</button>`).join('')}</div></div>
      ${opt('goalMode', 'Ton objectif', s.goalMode, [['deficit', 'Déficit'], ['maintien', 'Maintien'], ['surplus', 'Surplus']])}
      ${s.goalMode === 'maintien' ? '' : `<button type="button" class="srow" data-field="goalDelta"><span class="l">${s.goalMode === 'deficit' ? 'Déficit' : 'Surplus'} par jour</span><span class="v num">${sign}${fmt(s.goalDelta)}<small>kcal</small></span></button>`}
      <div class="est">Ta dépense est estimée à <b>${fmt(tdee)} kcal</b> par jour${s.goalMode === 'maintien' ? '' : `. Avec un ${s.goalMode === 'deficit' ? 'déficit' : 'surplus'} de ${fmt(s.goalDelta)} kcal, ton objectif serait <b>${fmt(target)} kcal</b>`}. Repère protéines : <b>${ps} g</b>. C’est une estimation (formule de Mifflin-St Jeor), pas une prescription.
      ${s.kcalGoal !== target || s.protGoal !== ps ? '<br><button type="button" data-apply>Utiliser ces repères</button>' : ''}</div></div>
    <div class="glabel">Affichage</div><div class="card">
      ${opt('unit', 'Unité de poids', s.unit, [['g', 'g'], ['oz', 'oz']])}${opt('decimals', 'Décimales', String(s.decimals), [['true', 'Oui'], ['false', 'Non']])}
      ${opt('weekStart', 'La semaine commence', String(s.weekStart), [['1', 'Lundi'], ['0', 'Dimanche']])}${opt('theme', 'Thème', s.theme, [['auto', 'Auto'], ['light', 'Clair'], ['dark', 'Sombre']])}</div>
    <div class="glabel">Tes données</div><div class="card">
      <button type="button" class="srow" data-backup><span class="l">Sauvegarder<small class="d">${last ? `Dernière : ${last.toLocaleDateString('fr-FR', { day: 'numeric', month: 'long' })}` : 'Jamais sauvegardé'}</small></span><span class="v">JSON</span></button>
      <button type="button" class="srow" data-import><span class="l">Restaurer une sauvegarde</span><span class="v">↺</span></button>
      <button type="button" class="srow" data-csv><span class="l">Exporter le journal<small class="d">Pour un tableur</small></span><span class="v">CSV</span></button>
      <input type="file" id="import-file" accept="application/json,.json" hidden></div>
    <p class="foot-note">${cloud.email ? 'Tes données sont sur cet iPhone et dans ton compte' : 'Tout reste sur cet iPhone, sans compte'} : ${days} jour${days > 1 ? 's' : ''} noté${days > 1 ? 's' : ''}, ${store.foods.size} aliments.${cloud.email ? '' : ' Pense à sauvegarder de temps en temps (dans Fichiers ou iCloud) : si l’app est supprimée, ses données le sont aussi.'}</p>`;
}

function accountHTML(): string {
  if (!cloud.configured) return '';
  const msg = form.msg ? `<p class="acc-msg ${form.err ? 'err' : ''}" role="${form.err ? 'alert' : 'status'}">${esc(form.msg)}</p>` : '';
  const dis = form.busy ? 'disabled' : '';
  if (cloud.recovery) return `<div class="glabel">Ton compte</div><div class="card acc">
    <p class="acc-t">Choisis un nouveau mot de passe</p>
    <form id="acc-form" class="acc-f"><input id="acc-pass" type="password" autocomplete="new-password" placeholder="Nouveau mot de passe (8 caractères min.)" value="${esc(form.password)}">
    <button type="button" class="cta wide" data-newpass ${dis}>Enregistrer</button></form>${msg}</div>`;
  if (cloud.email) {
    const st = cloud.status === 'syncing' ? 'Synchronisation…'
      : cloud.status === 'offline' ? 'Hors ligne : envoi dès le retour du réseau'
      : cloud.status === 'error' ? cloud.message
      : cloud.lastSync ? `Synchronisé à ${cloud.lastSync.toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' })}` : 'Connecté';
    const pending = Object.keys(store.outbox).length;
    return `<div class="glabel">Ton compte</div><div class="card">
      <div class="srow"><span class="l">${esc(cloud.email)}<small class="d"><i class="dot ${cloud.status}"></i>${esc(st)}${pending && cloud.status !== 'syncing' ? ` · ${pending} en attente` : ''}</small></span><button type="button" class="v" data-sync aria-label="Synchroniser maintenant">↻</button></div>
      <button type="button" class="srow" data-signout><span class="l">Se déconnecter</span></button></div>`;
  }
  return `<div class="glabel">Ton compte</div><div class="card acc">
    <p class="acc-t">Connecte-toi pour retrouver tes données sur n’importe quel appareil.</p>
    <form id="acc-form" class="acc-f">
      <input id="acc-email" type="email" inputmode="email" autocomplete="email" autocapitalize="off" spellcheck="false" placeholder="E-mail" value="${esc(form.email)}">
      <input id="acc-pass" type="password" autocomplete="current-password" placeholder="Mot de passe" value="${esc(form.password)}">
      <div class="acc-b"><button type="button" class="cta" data-signin ${dis}>Se connecter</button><button type="button" class="cta ghost" data-signup ${dis}>Créer un compte</button></div>
      <button type="button" class="linkish acc-forgot" data-forgot ${dis}>Mot de passe oublié ?</button>
    </form>${msg}</div>`;
}
