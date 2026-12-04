import { store } from '../data/store';
import { plural } from '../domain/foods';
import { gramsToUnit } from '../domain/nutrition';
import type { Category, DayStatus, MealId, QtyMode } from '../domain/types';

/* ---------- Nombres ---------- */
export const fmt = (n: number, dec = 0) =>
  Number(n || 0).toLocaleString('fr-FR', { minimumFractionDigits: 0, maximumFractionDigits: dec });
/** kcal et protéines : une décimale si la préférence « décimales » est active. */
export const fmtN = (n: number) => fmt(n, store.settings.decimals ? 1 : 0);
export const fmtSigned = (n: number) => (n > 0 ? '+' : n < 0 ? '−' : '±') + fmt(Math.abs(n));
/** Valeur saisie au pavé (virgule française). */
export const toField = (n: number | undefined | null) => (n == null ? '' : String(n).replace('.', ','));

export const esc = (s: string) => s.replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]!));

/** « 150 g », « 5,29 oz », « 2 œufs ». */
export function qtyLabel(mode: QtyMode, qty: number, unit?: string): string {
  // Repas complet saisi par son total : pas de quantité à afficher.
  if (mode === 'pc' && unit === 'repas' && qty === 1) return 'estimé';
  if (mode === 'pc') return `${fmt(qty, 1)} ${plural(unit || 'pièce', qty)}`;
  const u = store.settings.unit;
  return `${fmt(gramsToUnit(qty, u), u === 'oz' ? 2 : 1)} ${u}`;
}
/** « / 100 g » ou « / œuf ». */
export const baseLabel = (mode: QtyMode, unit?: string) => (mode === 'pc' ? `/ ${unit || 'pièce'}` : '/ 100 g');

/* ---------- Repas ---------- */
export const MEALS: { id: MealId; label: string; short: string; to: string }[] = [
  { id: 'pdj', label: 'Petit-déjeuner', short: 'Matin', to: 'au petit-déj' },
  { id: 'dej', label: 'Déjeuner', short: 'Midi', to: 'au déjeuner' },
  { id: 'col', label: 'Collations', short: 'Goûter', to: 'aux collations' },
  { id: 'din', label: 'Dîner', short: 'Soir', to: 'au dîner' },
];
export const meal = (id: MealId) => MEALS.find(m => m.id === id)!;
export const MEAL_COLOR: Record<MealId, string> = { pdj: 'var(--pdj)', dej: 'var(--dej)', col: 'var(--col)', din: 'var(--din)' };
export const MEAL_ON: Record<MealId, string> = { pdj: 'var(--on-light)', dej: 'var(--on-dark)', col: 'var(--on-dark)', din: 'var(--on-dark)' };

/* ---------- Catégories ---------- */
export const CAT_COLOR: Record<Category, string> = {
  proteines: 'var(--c-prot)', accompagnements: 'var(--c-acc)', legumes: 'var(--c-leg)', fruits: 'var(--c-fru)',
  laitiers: 'var(--c-lai)', fibres: 'var(--c-fib)', gras: 'var(--c-gra)', autres: 'var(--c-aut)',
};
export const CAT_ON: Record<Category, string> = {
  proteines: 'var(--on-dark)', accompagnements: 'var(--on-light)', legumes: 'var(--on-dark)', fruits: 'var(--on-dark)',
  laitiers: 'var(--on-light)', fibres: 'var(--on-dark)', gras: 'var(--on-dark)', autres: 'var(--on-dark)',
};

/* ---------- Statuts ---------- */
export const STATUS_COLOR: Record<DayStatus, string> = { deficit: 'var(--def)', equilibre: 'var(--eq)', surplus: 'var(--sur)', encours: 'var(--ink3)', vide: 'transparent' };
export const STATUS_TINT: Record<DayStatus, string> = { deficit: 'var(--def-t)', equilibre: 'var(--eq-t)', surplus: 'var(--sur-t)', encours: 'var(--bg3)', vide: 'transparent' };
export const STATUS_LABEL: Record<DayStatus, string> = { deficit: 'Sous l’objectif', equilibre: 'Dans la cible', surplus: 'Au-dessus', encours: 'En cours', vide: 'Rien noté' };
