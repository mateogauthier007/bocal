import { describe, expect, it } from 'vitest';
import { nutrients, round1, validateFoodValues, validateQty, estimatedExpenditure, goalFromProfile, unitToGrams, gramsToUnit } from '../src/domain/nutrition';
import { dayTotals, periodStats, monthGrid, weeks, classify } from '../src/domain/stats';
import { searchFoods, seedFoods, plural, normalize } from '../src/domain/foods';
import { lastKeys, startOfWeek, fromKey, keyOf } from '../src/domain/dates';
import type { Day, Entry, Settings } from '../src/domain/types';

const S: Settings = {
  kcalGoal: 2200, protGoal: 140, tolerance: 5, unit: 'g', weekStart: 1, decimals: true, theme: 'auto',
  profile: { sex: 'h', age: 29, height: 178, weight: 76, activity: 1.55 }, goalMode: 'maintien', goalDelta: 300, onboarded: true, lastBackup: null,
};
const e = (p: Partial<Entry>): Entry => ({ id: Math.random().toString(36), meal: 'dej', name: 'x', mode: 'g', qty: 100, kcal: 100, prot: 10, t: '12:00', ...p });

describe('objectif selon le but', () => {
  it('retire le déficit ou ajoute le surplus à la dépense estimée', () => {
    const tdee = estimatedExpenditure(S.profile);
    expect(goalFromProfile(S.profile, 'maintien', 300)).toBe(tdee);
    expect(goalFromProfile(S.profile, 'deficit', 300)).toBe(tdee - 300);
    expect(goalFromProfile(S.profile, 'surplus', 250)).toBe(tdee + 250);
  });
});

describe('calculs nutritionnels', () => {
  it('reproduit l’exemple du cahier des charges (poulet 150 g)', () => {
    expect(nutrients('g', 150, 113, 23)).toEqual({ kcal: 169.5, prot: 34.5 });
  });
  it('compte à l’unité (2 œufs)', () => {
    expect(nutrients('pc', 2, 70, 6.3)).toEqual({ kcal: 140, prot: 12.6 });
  });
  it('arrondit au dixième sans erreur binaire', () => {
    expect(round1(0.1 + 0.2)).toBe(0.3);
    expect(nutrients('g', 33, 3.3, 0).kcal).toBe(1.1);
    expect(nutrients('g', 12.5, 113, 23)).toEqual({ kcal: 14.1, prot: 2.9 });
  });
  it('gère les valeurs vides ou invalides', () => {
    expect(nutrients('g', NaN, 100, 10)).toEqual({ kcal: 0, prot: 0 });
    expect(nutrients('g', 100, 0, 0)).toEqual({ kcal: 0, prot: 0 });
  });
  it('convertit les onces', () => {
    expect(unitToGrams(1, 'oz')).toBe(28.3);
    expect(gramsToUnit(100, 'oz')).toBe(3.53);
  });
});

describe('validation', () => {
  it('bloque les valeurs impossibles', () => {
    expect(validateFoodValues('g', 950, 10)[0].blocking).toBe(true);
    expect(validateFoodValues('g', 300, 120)[0].field).toBe('prot');
    expect(validateQty('g', 6000)).toHaveLength(1);
    expect(validateQty('pc', 120)).toHaveLength(1);
  });
  it('signale sans bloquer des protéines incohérentes', () => {
    const r = validateFoodValues('g', 40, 23);
    expect(r[0].blocking).toBe(false);
  });
  it('accepte des valeurs normales', () => {
    expect(validateFoodValues('pc', 70, 6.3)).toEqual([]);
  });
});

describe('journées', () => {
  const today = '2026-12-04';
  it('additionne et répartit par repas', () => {
    const day: Day = { goal: 2200, pgoal: 140, entries: [e({ meal: 'pdj', qty: 60, kcal: 372, prot: 13.5 }), e({ mode: 'pc', qty: 2, kcal: 70, prot: 6.3 })] };
    const t = dayTotals('2026-12-03', day, S, today);
    expect(t.kcal).toBe(363.2);
    expect(t.meals.pdj.kcal).toBe(223.2);
    expect(t.status).toBe('deficit');
  });
  it('classe avec la zone d’équilibre', () => {
    expect(classify(2100, 2200, 5)).toBe('equilibre');
    expect(classify(2080, 2200, 5)).toBe('deficit');
    expect(classify(2320, 2200, 5)).toBe('surplus');
  });
  it('garde l’objectif d’origine pour les jours passés', () => {
    const t = dayTotals('2026-11-01', { goal: 1800, pgoal: 120, entries: [e({})] }, S, today);
    expect(t.goal).toBe(1800);
  });
  it('n’inclut pas la journée en cours dans les moyennes', () => {
    const days: Record<string, Day> = {
      '2026-12-03': { goal: 2200, pgoal: 140, entries: [e({ qty: 2200 })] },
      '2026-12-04': { goal: 2200, pgoal: 140, entries: [e({ qty: 500 })] },
    };
    const st = periodStats(lastKeys(3, today), k => days[k], S, today);
    expect(st.n).toBe(1);
    expect(st.past).toBe(2);
    expect(st.avgKcal).toBe(2200);
    expect(st.counts.equilibre).toBe(1);
  });
});

describe('calendrier', () => {
  it('commence la semaine le lundi ou le dimanche', () => {
    expect(keyOf(startOfWeek(fromKey('2026-12-04'), 1))).toBe('2026-11-30');
    expect(keyOf(startOfWeek(fromKey('2026-12-04'), 0))).toBe('2026-11-29');
  });
  it('construit une grille de mois complète', () => {
    const g = monthGrid(2026, 11, () => undefined, S, '2026-12-04');
    expect(g.length % 7).toBe(0);
    expect(g.filter(c => c.inMonth)).toHaveLength(31);
    expect(g[0].key).toBe('2026-11-30');
  });
  it('produit des semaines de 7 jours', () => {
    const w = weeks(4, () => undefined, S, '2026-12-04');
    expect(w).toHaveLength(4);
    expect(w[3].keys[0]).toBe('2026-11-30');
  });
});

describe('bibliothèque', () => {
  const foods = seedFoods();
  it('cherche sans accents ni casse', () => {
    expect(searchFoods(foods, 'oeuf')[0].name).toBe('Œuf');
    expect(searchFoods(foods, 'EPINA')[0].name).toBe('Épinards');
    expect(normalize('Blanc d’œuf')).toBe('blanc d oeuf');
  });
  it('filtre par catégorie', () => {
    expect(searchFoods(foods, '', 'fruits').every(f => f.category === 'fruits')).toBe(true);
  });
  it('accorde les unités', () => {
    expect(plural('œuf', 2)).toBe('œufs');
    expect(plural('œuf', 1)).toBe('œuf');
    expect(plural('c. à soupe', 3)).toBe('c. à soupe');
    expect(plural('tranche', 2)).toBe('tranches');
  });
});

describe('profil', () => {
  it('estime la dépense (Mifflin-St Jeor)', () => {
    expect(estimatedExpenditure(S.profile)).toBe(2690);
  });
});
