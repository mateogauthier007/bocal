import type { GoalMode, Profile, QtyMode, WeightUnit } from './types';

/** Arrondi au dixième, insensible aux erreurs binaires (150 × 113 / 100 = 169,5 et non 169,49999…). */
export function round1(x: number): number {
  return Math.round((x + Math.sign(x) * 1e-9) * 10) / 10;
}

/**
 * Énergie et protéines d'une quantité.
 * Au poids : qty en grammes, valeurs pour 100 g. À l'unité : qty en pièces, valeurs pour une pièce.
 */
export function nutrients(mode: QtyMode, qty: number, kcal: number, prot: number): { kcal: number; prot: number } {
  const q = Number.isFinite(qty) ? qty : 0;
  const k = kcal || 0, p = prot || 0;
  if (mode === 'pc') return { kcal: round1(q * k), prot: round1(q * p) };
  return { kcal: round1((q * k) / 100), prot: round1((q * p) / 100) };
}

/* ---------- Unités de poids ---------- */
export const GRAMS_PER_OZ = 28.349523125;
export const gramsToUnit = (g: number, unit: WeightUnit) => (unit === 'oz' ? Math.round((g / GRAMS_PER_OZ) * 100) / 100 : g);
export const unitToGrams = (v: number, unit: WeightUnit) => (unit === 'oz' ? round1(v * GRAMS_PER_OZ) : v);

/* ---------- Validation ---------- */
export interface Issue { field: 'qty' | 'kcal' | 'prot' | 'name' | 'unit'; message: string; blocking: boolean }

export const LIMITS = {
  grams: 5000,
  pieces: 99,
  kcal100: 900,
  prot100: 100,
  kcalPiece: 3000,
  protPiece: 300,
};

/** Cohérence des valeurs d'un aliment. */
export function validateFoodValues(mode: QtyMode, kcal: number, prot: number): Issue[] {
  const out: Issue[] = [];
  if (mode === 'g') {
    if (kcal > LIMITS.kcal100) out.push({ field: 'kcal', message: 'Aucun aliment ne dépasse 900 kcal pour 100 g (c’est l’huile pure).', blocking: true });
    if (prot > LIMITS.prot100) out.push({ field: 'prot', message: 'Les protéines ne peuvent pas dépasser 100 g pour 100 g.', blocking: true });
  } else {
    if (kcal > LIMITS.kcalPiece) out.push({ field: 'kcal', message: 'Plus de 3 000 kcal pour une seule pièce ? Vérifie la valeur.', blocking: true });
    if (prot > LIMITS.protPiece) out.push({ field: 'prot', message: 'Plus de 300 g de protéines pour une pièce ? Vérifie la valeur.', blocking: true });
  }
  // 1 g de protéines apporte 4 kcal : au-delà, les deux valeurs sont probablement inversées.
  if (!out.length && kcal > 0 && prot * 4 > kcal * 1.05)
    out.push({ field: 'prot', message: 'Les protéines dépassent l’énergie indiquée : les deux valeurs sont-elles inversées ?', blocking: false });
  return out;
}

export function validateQty(mode: QtyMode, qty: number): Issue[] {
  if (mode === 'g' && qty > LIMITS.grams) return [{ field: 'qty', message: 'Une entrée est limitée à 5 kg.', blocking: true }];
  if (mode === 'pc' && qty > LIMITS.pieces) return [{ field: 'qty', message: 'Au-delà de 99 pièces, compte plutôt au poids.', blocking: true }];
  return [];
}

/* ---------- Profil ---------- */
export const ACTIVITY_LEVELS = [
  { v: 1.2, label: 'Sédentaire' },
  { v: 1.375, label: 'Légère' },
  { v: 1.55, label: 'Modérée' },
  { v: 1.725, label: 'Élevée' },
  { v: 1.9, label: 'Très élevée' },
] as const;

/** Métabolisme de base, équation de Mifflin-St Jeor. */
export function bmr(p: Profile): number {
  return 10 * p.weight + 6.25 * p.height - 5 * p.age + (p.sex === 'f' ? -161 : 5);
}
/** Dépense quotidienne estimée, arrondie à 10 kcal. */
export function estimatedExpenditure(p: Profile): number {
  return Math.round((bmr(p) * p.activity) / 10) * 10;
}
/** Objectif calorique : dépense estimée, moins un déficit ou plus un surplus choisi. */
export function goalFromProfile(p: Profile, mode: GoalMode, delta: number): number {
  const tdee = estimatedExpenditure(p);
  return mode === 'deficit' ? tdee - delta : mode === 'surplus' ? tdee + delta : tdee;
}
/** Repère protéines : 1,8 g par kg, arrondi à 5 g. */
export function suggestedProtein(p: Profile): number {
  return Math.round((p.weight * 1.8) / 5) * 5;
}
