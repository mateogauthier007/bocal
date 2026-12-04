import { store } from '../../data/store';
import { CATEGORIES, searchFoods } from '../../domain/foods';
import type { Category, Food } from '../../domain/types';
import { $, on } from '../dom';
import { baseLabel, CAT_COLOR, CAT_ON, esc, fmt } from '../format';
import { meButton, registerView } from '../app';
import { openFoodEditor } from '../sheets/food';

let cat: Category | 'all' = 'all';
let query = '';

export function initLibrary() {
  const el = $('#v-lib');
  registerView('lib', renderLibrary);
  on(el, 'click', '[data-cat]', (_e, b) => { cat = b.dataset.cat as typeof cat; paintList(); paintCats(); });
  on(el, 'click', '[data-food]', (_e, b) => { const f = store.foods.get(b.dataset.food!); if (f) openFoodEditor({ food: f }); });
  on(el, 'click', '[data-new]', () => openFoodEditor({ name: query.trim(), category: cat === 'all' ? undefined : cat }));
  on(el, 'click', '[data-clear]', () => { query = ''; const i = $('#lib-q') as HTMLInputElement; i.value = ''; i.focus(); paintList(); paintCats(); });
  el.addEventListener('input', e => {
    if ((e.target as HTMLElement).id !== 'lib-q') return;
    query = (e.target as HTMLInputElement).value; paintList(); paintCats();
  });
}

export function renderLibrary() {
  const el = $('#v-lib');
  const n = store.foods.size;
  // On garde le champ de recherche tel quel s'il existe déjà (pas de perte de focus pendant la saisie).
  if (!$('#lib-q', el)) {
    el.innerHTML = `
      <header class="vh"><div><h1 class="h1">Bibliothèque</h1><div class="sub" id="lib-sub"></div></div>${meButton()}</header>
      <div class="lib-search">
        <label class="search big-s"><svg width="18" height="18" viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"><circle cx="8.5" cy="8.5" r="6"/><path d="M13 13l5 5"/></svg>
        <input id="lib-q" type="search" placeholder="Chercher un aliment" autocomplete="off" autocorrect="off" enterkeyhint="search"><button type="button" class="clr" data-clear aria-label="Effacer la recherche" hidden>×</button></label>
        <button type="button" class="add-food" data-new><svg width="14" height="14" viewBox="0 0 14 14"><path d="M7 1.5v11M1.5 7h11" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"/></svg>Aliment</button>
      </div>
      <div class="cats lib-cats" id="lib-cats"></div>
      <div id="lib-list" class="lib-list"></div>`;
    $('#lib-q', el).addEventListener('keydown', e => { if ((e as KeyboardEvent).key === 'Enter') (e.target as HTMLInputElement).blur(); });
  }
  $('#lib-sub').textContent = `${n} aliment${n > 1 ? 's' : ''} · touche pour modifier`;
  paintCats(); paintList();
}

function paintCats() {
  const foods = store.foodList();
  const count = (c: Category) => foods.filter(f => f.category === c).length;
  $('#lib-cats').innerHTML = [`<button type="button" data-cat="all" class="${cat === 'all' ? 'on' : ''}">Tout</button>`,
    ...CATEGORIES.map(c => `<button type="button" data-cat="${c.id}" class="${c.id === cat ? 'on' : ''}" style="--cc:${CAT_COLOR[c.id]};--con:${CAT_ON[c.id]}"><i></i>${c.short}<small>${count(c.id)}</small></button>`)].join('');
  ($('[data-clear]') as HTMLElement).hidden = !query;
}

function row(f: Food): string {
  return `<button type="button" class="lrow" data-food="${f.id}">
    <span class="nm">${esc(f.name)}${f.builtin ? '' : '<em>perso</em>'}</span>
    <span class="vals"><b class="num">${fmt(f.kcal, 1)}</b> kcal<span class="sep"></span><b class="num p">${fmt(f.prot, 1)}</b> g</span>
    <span class="base">${esc(baseLabel(f.mode, f.unit))}</span></button>`;
}

function paintList() {
  const list = searchFoods(store.foodList(), query, cat);
  const box = $('#lib-list');
  if (!list.length) {
    box.innerHTML = query
      ? `<div class="lib-empty"><p>Pas de « ${esc(query)} » ${cat === 'all' ? 'dans ta bibliothèque' : 'dans cette catégorie'}.</p><button type="button" class="primary" data-new>Créer « ${esc(query)} »</button></div>`
      : `<div class="lib-empty"><p>Rien dans cette catégorie pour l’instant.</p><button type="button" class="primary" data-new>Ajouter un aliment</button></div>`;
    return;
  }
  const groups = cat === 'all' ? CATEGORIES.map(c => ({ c, items: list.filter(f => f.category === c.id) })).filter(g => g.items.length)
    : [{ c: CATEGORIES.find(c => c.id === cat)!, items: list }];
  // Sans recherche : ordre alphabétique dans chaque groupe (on cherche plus vite dans une liste stable).
  if (!query) groups.forEach(g => g.items.sort((a, b) => a.name.localeCompare(b.name, 'fr')));
  box.innerHTML = groups.map(g => `<section class="lgroup" style="--cc:${CAT_COLOR[g.c.id]};--con:${CAT_ON[g.c.id]}">
    <h2 class="lgh"><i></i>${g.c.label}<small>${g.items.length}</small></h2>
    <div class="lcard">${g.items.map(row).join('')}</div></section>`).join('');
}
