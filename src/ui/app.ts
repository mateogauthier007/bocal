import { store } from '../data/store';
import { todayKey } from '../domain/dates';
import { $, $$, on } from './dom';
import { toast } from './components';

export type View = 'jour' | 'cal' | 'lib' | 'prog' | 'moi';

/** État de navigation partagé entre les écrans. */
export const ui = {
  view: 'jour' as View,
  back: 'jour' as View,
  /** Journée affichée sur l'écran principal. */
  cur: todayKey(),
  today: todayKey(),
  /** Ligne tout juste ajoutée : animée au prochain rendu. */
  justAdded: null as string | null,
};

const renderers: Partial<Record<View, () => void>> = {};
export const registerView = (v: View, fn: () => void) => { renderers[v] = fn; };

export function go(v: View) {
  if (v === 'moi' && ui.view !== 'moi') ui.back = ui.view;
  ui.view = v;
  $$('.view').forEach(x => x.classList.toggle('active', x.id === 'v-' + v));
  $$('.tabbar .t').forEach(b => b.classList.toggle('on', b.dataset.go === v));
  render();
  $('#v-' + v)?.scrollTo({ top: 0 });
}
export function render() { renderers[ui.view]?.(); }

/** Bouton « Moi » (réglages) en haut à droite des écrans. */
export const meButton = () => `<button type="button" class="me" data-go="moi" aria-label="Réglages et profil"><svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2"><circle cx="12" cy="8" r="3.6"/><path d="M5 20c.8-3.6 3.6-5.6 7-5.6s6.2 2 7 5.6" stroke-linecap="round"/></svg></button>`;

const ICONS = {
  jour: '<path d="M6 8h12v10a3 3 0 0 1-3 3H9a3 3 0 0 1-3-3z"/><path d="M5 4.5h14v3.5H5z"/><path d="M6 15h12" stroke-width="1.6"/>',
  cal: '<rect x="3.5" y="5" width="17" height="15.5" rx="4"/><path d="M3.5 10h17M8 3v4M16 3v4"/>',
  lib: '<path d="M5 4.5h3.5v15H5zM10.5 4.5H14v15h-3.5z"/><path d="M16 5.6l3.3-.9 3.8 14.3-3.3.9z" transform="translate(-1.6 .3)"/>',
  prog: '<path d="M5 20v-6M12 20V5M19 20v-9"/>',
};
const tab = (v: keyof typeof ICONS, label: string) =>
  `<button type="button" class="t" data-go="${v}"><svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">${ICONS[v]}</svg><span>${label}</span></button>`;

export function mountShell(root: HTMLElement, onAdd: () => void) {
  root.innerHTML = `
    <div class="views">
      <section class="view active" id="v-jour"></section>
      <section class="view" id="v-cal"></section>
      <section class="view" id="v-lib"></section>
      <section class="view" id="v-prog"></section>
      <section class="view" id="v-moi"></section>
    </div>
    <div class="topfade"></div>
    <nav class="tabbar" aria-label="Navigation">
      ${tab('jour', 'Bocal')}${tab('cal', 'Calendrier')}
      <button type="button" class="add" data-add-main aria-label="Ajouter un aliment"><svg width="22" height="22" viewBox="0 0 22 22"><path d="M11 3.5v15M3.5 11h15" stroke="currentColor" stroke-width="2.6" stroke-linecap="round"/></svg></button>
      ${tab('lib', 'Bibliothèque')}${tab('prog', 'Progrès')}
    </nav>
    <div class="toast" id="toast" role="status" aria-live="polite"></div>`;
  on(root, 'click', '[data-go]', (_e, b) => go(b.dataset.go as View));
  on(root, 'click', '[data-add-main]', () => onAdd());
  store.onError = msg => toast(`<span>${msg}</span>`);
  store.subscribe(() => render());

  // L'app peut rester ouverte en arrière-plan : on bascule sur le nouveau jour au retour.
  document.addEventListener('visibilitychange', () => {
    if (document.visibilityState !== 'visible') return;
    const t = todayKey();
    if (t !== ui.today) { if (ui.cur === ui.today) ui.cur = t; ui.today = t; render(); }
  });
}

/** Applique le thème (clair, sombre ou automatique) et la couleur de la barre d'état iOS. */
export function applyTheme() {
  const pref = store.settings.theme;
  const dark = pref === 'dark' || (pref === 'auto' && matchMedia('(prefers-color-scheme: dark)').matches);
  document.documentElement.dataset.theme = dark ? 'dark' : 'light';
  try { localStorage.setItem('bocal-theme', JSON.stringify(pref)); } catch { /* facultatif */ }
  $('meta[name="theme-color"]')?.setAttribute('content', dark ? '#1B1815' : '#FFF8EE');
}
matchMedia('(prefers-color-scheme: dark)').addEventListener('change', () => applyTheme());
