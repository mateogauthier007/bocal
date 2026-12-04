import '@fontsource-variable/bricolage-grotesque/standard.css';
import './styles.css';
import { store } from './data/store';
import { applyTheme, go, mountShell, ui } from './ui/app';
import { initAddSheet, openAdd } from './ui/sheets/add';
import { initFoodSheet } from './ui/sheets/food';
import { initValueSheet } from './ui/sheets/value';
import { initToday } from './ui/screens/today';
import { initCalendar } from './ui/screens/calendar';
import { initLibrary } from './ui/screens/library';
import { initProgress } from './ui/screens/progress';
import { initSettings } from './ui/screens/settings';
import { showOnboarding } from './ui/screens/onboarding';
import { cloud, initCloud } from './cloud/sync';

async function start() {
  const root = document.getElementById('app')!;
  try {
    await store.init();
  } catch (err) {
    console.error(err);
    root.innerHTML = `<div class="fatal"><h1 class="h1">Stockage indisponible</h1><p class="sub">Bocal enregistre tout sur ton iPhone, mais Safari refuse l’accès au stockage (navigation privée ?). Ouvre l’app normalement depuis l’écran d’accueil.</p></div>`;
    return;
  }
  applyTheme();
  mountShell(root, () => openAdd({ key: ui.view === 'jour' ? ui.cur : ui.today }));
  initAddSheet(root); initFoodSheet(root); initValueSheet(root);
  initToday(); initCalendar(); initLibrary(); initProgress(); initSettings();
  go('jour');
  try { await initCloud(); } catch (err) { console.warn('Cloud', err); }
  // Premier lancement sans compte connecté : on propose de fixer ses objectifs.
  if (!store.settings.onboarded && !cloud.email) showOnboarding(root);

  // Hors ligne : uniquement en production et en contexte sécurisé (HTTPS ou localhost).
  if (import.meta.env.PROD && 'serviceWorker' in navigator && isSecureContext) {
    navigator.serviceWorker.register('./sw.js').catch(err => console.warn('Service worker', err));
  }
}

start();
