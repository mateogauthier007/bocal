import type { Category, Food, QtyMode } from './types';

export const CATEGORIES: { id: Category; label: string; short: string }[] = [
  { id: 'proteines', label: 'Sources de protéines', short: 'Protéines' },
  { id: 'accompagnements', label: 'Accompagnements', short: 'Accompagnements' },
  { id: 'legumes', label: 'Légumes', short: 'Légumes' },
  { id: 'fruits', label: 'Fruits', short: 'Fruits' },
  { id: 'laitiers', label: 'Fromages & laitiers', short: 'Laitiers' },
  { id: 'fibres', label: 'Fibres & légumineuses', short: 'Fibres' },
  { id: 'gras', label: 'Matières grasses & oléagineux', short: 'Gras' },
  { id: 'autres', label: 'Autres', short: 'Autres' },
];
export const categoryLabel = (c: Category) => CATEGORIES.find(x => x.id === c)?.label ?? 'Autres';

type Seed = [name: string, category: Category, mode: QtyMode, kcal: number, prot: number, unit?: string];

/**
 * Valeurs courantes fournies au premier lancement (moyennes usuelles des tables de composition),
 * modifiables par l'utilisateur. Les produits dont la composition varie selon la marque
 * (viandes préparées, skyr, whey…) ne sont volontairement pas pré-remplis.
 * À l'unité : valeurs pour une pièce moyenne.
 */
const SEED: Seed[] = [
  ['Œuf', 'proteines', 'pc', 70, 6.3, 'œuf'],
  ['Blanc d’œuf', 'proteines', 'pc', 16, 3.5, 'blanc'],
  ['Banane', 'fruits', 'pc', 108, 1.3, 'banane'],
  ['Pomme', 'fruits', 'pc', 78, 0.5, 'pomme'],
  ['Orange', 'fruits', 'pc', 61, 1.2, 'orange'],
  ['Kiwi', 'fruits', 'pc', 46, 0.8, 'kiwi'],
  ['Clémentine', 'fruits', 'pc', 35, 0.6, 'clémentine'],
  ['Poire', 'fruits', 'pc', 96, 0.6, 'poire'],
  ['Fraises', 'fruits', 'g', 33, 0.7],
  ['Avocat', 'fruits', 'pc', 224, 2.8, 'avocat'],
  ['Tomate', 'legumes', 'pc', 22, 1.1, 'tomate'],
  ['Carotte', 'legumes', 'pc', 33, 0.7, 'carotte'],
  ['Brocoli', 'legumes', 'g', 34, 2.8],
  ['Haricots verts', 'legumes', 'g', 31, 1.8],
  ['Courgette', 'legumes', 'g', 17, 1.2],
  ['Épinards', 'legumes', 'g', 23, 2.9],
  ['Salade verte', 'legumes', 'g', 15, 1.4],
  ['Concombre', 'legumes', 'g', 15, 0.7],
  ['Riz blanc cuit', 'accompagnements', 'g', 130, 2.7],
  ['Pâtes cuites', 'accompagnements', 'g', 150, 5.5],
  ['Pomme de terre cuite', 'accompagnements', 'g', 86, 1.9],
  ['Patate douce cuite', 'accompagnements', 'g', 90, 2],
  ['Quinoa cuit', 'accompagnements', 'g', 120, 4.4],
  ['Pain complet', 'accompagnements', 'pc', 86, 3.2, 'tranche'],
  ['Baguette', 'accompagnements', 'g', 270, 9],
  ['Flocons d’avoine', 'fibres', 'g', 372, 13.5],
  ['Lentilles cuites', 'fibres', 'g', 116, 9],
  ['Pois chiches cuits', 'fibres', 'g', 139, 7.6],
  ['Haricots rouges cuits', 'fibres', 'g', 127, 8.7],
  ['Yaourt nature', 'laitiers', 'pc', 70, 5.1, 'pot'],
  ['Fromage blanc 0 %', 'laitiers', 'g', 49, 7.4],
  ['Lait demi-écrémé', 'laitiers', 'g', 46, 3.3],
  ['Emmental', 'laitiers', 'g', 380, 28],
  ['Comté', 'laitiers', 'g', 410, 27],
  ['Mozzarella', 'laitiers', 'g', 254, 18],
  ['Camembert', 'laitiers', 'g', 264, 20],
  ['Feta', 'laitiers', 'g', 264, 14],
  ['Huile d’olive', 'gras', 'pc', 88, 0, 'c. à soupe'],
  ['Beurre', 'gras', 'g', 717, 0.7],
  ['Amandes', 'gras', 'g', 579, 21],
  ['Noix', 'gras', 'g', 654, 15],
  ['Beurre de cacahuète', 'gras', 'g', 590, 25],
  ['Chocolat noir 70 %', 'autres', 'g', 590, 8],
  ['Miel', 'autres', 'g', 304, 0.3],
];

export function seedFoods(): Food[] {
  return SEED.map(([name, category, mode, kcal, prot, unit], i) => ({
    id: 'b' + String(i).padStart(3, '0'), name, category, mode, kcal, prot, unit, builtin: true, uses: 0, last: null,
  }));
}

/** Normalisation pour la recherche : sans accents, sans casse, ligatures dépliées. */
export function normalize(s: string): string {
  return s.toLowerCase().replace(/œ/g, 'oe').replace(/æ/g, 'ae').normalize('NFD').replace(/[̀-ͯ]/g, '').replace(/[’']/g, ' ').trim();
}

/** Recherche : les noms qui commencent par la requête d'abord, puis ceux qui la contiennent. */
export function searchFoods(foods: Food[], query: string, category: Category | 'all' | 'recent' = 'all'): Food[] {
  const q = normalize(query);
  let list = foods;
  if (category === 'recent') list = list.filter(f => f.last).sort((a, b) => (b.last ?? '').localeCompare(a.last ?? '')).slice(0, 12);
  else if (category !== 'all') list = list.filter(f => f.category === category);
  if (!q) return category === 'recent' ? list : [...list].sort(byUsage);
  const scored = list
    .map(f => { const n = normalize(f.name); const i = n.indexOf(q); const word = n.split(/\s+/).some(w => w.startsWith(q)); return { f, s: i === 0 ? 0 : word ? 1 : i > 0 ? 2 : 9 }; })
    .filter(x => x.s < 9);
  return scored.sort((a, b) => a.s - b.s || byUsage(a.f, b.f)).map(x => x.f);
}
function byUsage(a: Food, b: Food) {
  return b.uses - a.uses || a.name.localeCompare(b.name, 'fr');
}

/** Libellé de quantité : « 150 g », « 2 œufs », « 1 tranche ». */
export function plural(unit: string, n: number): string {
  if (n < 2) return unit;
  const [first, ...rest] = unit.split(' ');
  return [/[sxz.]$/.test(first) ? first : first + 's', ...rest].join(' ');
}
