import { nutrients, round1 } from './nutrition';
import { addDays, fromKey, keyOf, startOfWeek, cap } from './dates';
import type { Day, DayStatus, Entry, MealId, Settings } from './types';

export const MEAL_ORDER: MealId[] = ['pdj', 'dej', 'col', 'din'];

export interface Line extends Entry { kcalT: number; protT: number }
export interface MealTotals { kcal: number; prot: number; items: Line[]; first: string | null }
export interface DayTotals {
  key: string;
  kcal: number;
  prot: number;
  count: number;
  goal: number;
  pgoal: number;
  remaining: number;
  delta: number;
  status: DayStatus;
  meals: Record<MealId, MealTotals>;
}

export type DayGetter = (key: string) => Day | undefined;

export function classify(kcal: number, goal: number, tolerance: number): Exclude<DayStatus, 'vide' | 'encours'> {
  const r = kcal / goal, t = tolerance / 100;
  if (r < 1 - t) return 'deficit';
  if (r > 1 + t) return 'surplus';
  return 'equilibre';
}

export function dayTotals(key: string, day: Day | undefined, s: Settings, today: string): DayTotals {
  // Aujourd'hui suit les objectifs en vigueur ; les jours passés gardent ceux de l'époque.
  const goal = key >= today || !day ? s.kcalGoal : day.goal;
  const pgoal = key >= today || !day ? s.protGoal : day.pgoal;
  const meals = Object.fromEntries(MEAL_ORDER.map(m => [m, { kcal: 0, prot: 0, items: [] as Line[], first: null as string | null }])) as Record<MealId, MealTotals>;
  let kcal = 0, prot = 0, count = 0;
  for (const e of day?.entries ?? []) {
    const n = nutrients(e.mode, e.qty, e.kcal, e.prot);
    kcal += n.kcal; prot += n.prot; count++;
    const M = meals[e.meal];
    M.kcal += n.kcal; M.prot += n.prot; M.items.push({ ...e, kcalT: n.kcal, protT: n.prot });
    if (!M.first || e.t < M.first) M.first = e.t;
  }
  MEAL_ORDER.forEach(m => { meals[m].kcal = round1(meals[m].kcal); meals[m].prot = round1(meals[m].prot); meals[m].items.sort((a, b) => a.t.localeCompare(b.t)); });
  kcal = round1(kcal); prot = round1(prot);
  const status: DayStatus = !count ? 'vide' : key === today ? 'encours' : classify(kcal, goal, s.tolerance);
  return { key, kcal, prot, count, goal, pgoal, remaining: round1(goal - kcal), delta: round1(kcal - goal), status, meals };
}

export interface PeriodStats {
  days: DayTotals[];
  /** Journées terminées et renseignées. */
  n: number;
  /** Journées terminées de la période (renseignées ou non). */
  past: number;
  counts: { deficit: number; equilibre: number; surplus: number };
  avgKcal: number;
  avgProt: number;
  avgGoal: number;
  avgDelta: number;
  protHits: number;
  regularity: number;
}

export function periodStats(keys: string[], get: DayGetter, s: Settings, today: string): PeriodStats {
  const days = keys.map(k => dayTotals(k, get(k), s, today));
  const done = days.filter(d => d.count && d.key < today);
  const n = done.length;
  const counts = { deficit: 0, equilibre: 0, surplus: 0 };
  done.forEach(d => { if (d.status === 'deficit' || d.status === 'equilibre' || d.status === 'surplus') counts[d.status]++; });
  const avg = (f: (d: DayTotals) => number) => (n ? done.reduce((a, d) => a + f(d), 0) / n : 0);
  const past = keys.filter(k => k < today).length;
  return {
    days, n, past, counts,
    avgKcal: avg(d => d.kcal), avgProt: avg(d => d.prot), avgGoal: avg(d => d.goal),
    avgDelta: avg(d => d.kcal - d.goal),
    protHits: done.filter(d => d.prot >= d.pgoal).length,
    regularity: past ? n / past : 0,
  };
}

export interface WeekStats extends PeriodStats { start: string; keys: string[] }
/** Les n dernières semaines, la plus ancienne en premier. */
export function weeks(n: number, get: DayGetter, s: Settings, today: string): WeekStats[] {
  const start = startOfWeek(fromKey(today), s.weekStart);
  return Array.from({ length: n }, (_, i) => {
    const st = addDays(start, -7 * (n - 1 - i));
    const keys = Array.from({ length: 7 }, (_, j) => keyOf(addDays(st, j)));
    return { start: keyOf(st), keys, ...periodStats(keys, get, s, today) };
  });
}

export interface MonthStats extends PeriodStats { y: number; m: number; label: string; current: boolean }
/** Les n derniers mois, le plus récent en premier. */
export function months(n: number, get: DayGetter, s: Settings, today: string): MonthStats[] {
  const t = fromKey(today);
  return Array.from({ length: n }, (_, i) => {
    const first = new Date(t.getFullYear(), t.getMonth() - i, 1);
    const last = new Date(first.getFullYear(), first.getMonth() + 1, 0).getDate();
    const keys: string[] = [];
    for (let d = 1; d <= last; d++) { const k = keyOf(new Date(first.getFullYear(), first.getMonth(), d)); if (k <= today) keys.push(k); }
    return { y: first.getFullYear(), m: first.getMonth(), label: cap(first.toLocaleDateString('fr-FR', { month: 'long' })), current: i === 0, ...periodStats(keys, get, s, today) };
  });
}

export interface Cell extends DayTotals { date: number; inMonth: boolean; isToday: boolean; future: boolean }
export function monthGrid(y: number, m: number, get: DayGetter, s: Settings, today: string): Cell[] {
  const first = new Date(y, m, 1);
  const startD = startOfWeek(first, s.weekStart);
  const lastDay = new Date(y, m + 1, 0).getDate();
  const offset = Math.round((first.getTime() - startD.getTime()) / 864e5);
  const nCells = Math.ceil((offset + lastDay) / 7) * 7;
  return Array.from({ length: nCells }, (_, i) => {
    const d = addDays(startD, i), k = keyOf(d);
    return { ...dayTotals(k, get(k), s, today), date: d.getDate(), inMonth: d.getMonth() === m, isToday: k === today, future: k > today };
  });
}
