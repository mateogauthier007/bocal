import * as db from './db';
import { seedFoods } from '../domain/foods';
import { nowHM, todayKey } from '../domain/dates';
import type { Day, Entry, Food, MealId, QtyMode, Settings } from '../domain/types';

export const DEFAULT_SETTINGS: Settings = {
  kcalGoal: 2200, protGoal: 140, tolerance: 5,
  unit: 'g', weekStart: 1, decimals: true, theme: 'auto',
  profile: { sex: 'h', age: 30, height: 175, weight: 75, activity: 1.55 },
  onboarded: false, lastBackup: null,
};

/**
 * État de l'application, gardé en mémoire et écrit dans IndexedDB à chaque modification.
 * L'interface lit l'état de façon synchrone ; les écritures partent en arrière-plan.
 */
class Store {
  settings: Settings = structuredClone(DEFAULT_SETTINGS);
  days = new Map<string, Day>();
  foods = new Map<string, Food>();
  private listeners = new Set<() => void>();
  onError: (message: string) => void = () => {};

  async init(): Promise<void> {
    const [days, foods, meta] = await Promise.all([
      db.entries<Day>('days'), db.entries<Food>('foods'), db.entries<unknown>('meta'),
    ]);
    days.forEach(([k, v]) => this.days.set(k, v));
    foods.forEach(([, f]) => this.foods.set(f.id, f));
    const saved = new Map(meta).get('settings') as Partial<Settings> | undefined;
    if (saved) this.settings = { ...structuredClone(DEFAULT_SETTINGS), ...saved, profile: { ...DEFAULT_SETTINGS.profile, ...saved.profile } };
    const seeded = new Map(meta).get('seeded');
    if (!seeded && !this.foods.size) {
      seedFoods().forEach(f => this.foods.set(f.id, f));
      await Promise.all([...this.foods.values()].map(f => db.put('foods', f)));
      await db.put('meta', true, 'seeded');
    }
    // Demande à Safari de ne jamais purger ces données (accordé aux apps installées).
    try { await navigator.storage?.persist?.(); } catch { /* facultatif */ }
  }

  subscribe(fn: () => void) { this.listeners.add(fn); return () => this.listeners.delete(fn); }
  private emit() { this.listeners.forEach(fn => fn()); }
  private write(p: Promise<void>) {
    p.catch(err => { console.error(err); this.onError('Enregistrement impossible sur cet appareil. Exporte une sauvegarde par précaution.'); });
  }

  /* ---------- Journées ---------- */
  getDay = (key: string): Day | undefined => this.days.get(key);
  private saveDay(key: string) {
    const d = this.days.get(key);
    if (d && d.entries.length) this.write(db.put('days', d, key));
    else { this.days.delete(key); this.write(db.remove('days', key)); }
  }

  addEntry(key: string, meal: MealId, food: Pick<Food, 'id' | 'name' | 'mode' | 'kcal' | 'prot' | 'unit'>, qty: number): Entry {
    let day = this.days.get(key);
    if (!day) { day = { goal: this.settings.kcalGoal, pgoal: this.settings.protGoal, entries: [] }; this.days.set(key, day); }
    const entry: Entry = {
      id: uid(), meal, foodId: food.id || undefined, name: food.name, mode: food.mode, qty,
      kcal: food.kcal, prot: food.prot, unit: food.unit, t: key === todayKey() ? nowHM() : DEFAULT_TIMES[meal],
    };
    day.entries.push(entry);
    this.saveDay(key);
    if (food.id) this.touchFood(food.id, qty);
    this.emit();
    return entry;
  }

  updateEntry(key: string, id: string, patch: Partial<Entry>) {
    const e = this.days.get(key)?.entries.find(x => x.id === id);
    if (!e) return;
    Object.assign(e, patch);
    this.saveDay(key);
    this.emit();
  }

  removeEntry(key: string, id: string): { entry: Entry; index: number } | null {
    const day = this.days.get(key);
    const index = day?.entries.findIndex(x => x.id === id) ?? -1;
    if (!day || index < 0) return null;
    const [entry] = day.entries.splice(index, 1);
    this.saveDay(key);
    this.emit();
    return { entry, index };
  }

  restoreEntry(key: string, removed: { entry: Entry; index: number }) {
    let day = this.days.get(key);
    if (!day) { day = { goal: this.settings.kcalGoal, pgoal: this.settings.protGoal, entries: [] }; this.days.set(key, day); }
    day.entries.splice(Math.min(removed.index, day.entries.length), 0, removed.entry);
    this.saveDay(key);
    this.emit();
  }

  loggedDays(): number { let n = 0; this.days.forEach(d => { if (d.entries.length) n++; }); return n; }

  /* ---------- Bibliothèque ---------- */
  foodList(): Food[] { return [...this.foods.values()]; }

  saveFood(input: { id?: string; name: string; category: Food['category']; mode: QtyMode; kcal: number; prot: number; unit?: string }): Food {
    const prev = input.id ? this.foods.get(input.id) : undefined;
    const food: Food = {
      id: prev?.id ?? uid(),
      name: input.name.trim(), category: input.category, mode: input.mode,
      kcal: input.kcal, prot: input.prot, unit: input.mode === 'pc' ? (input.unit?.trim() || 'pièce') : undefined,
      builtin: false, uses: prev?.uses ?? 0, last: prev?.last ?? null,
      // Une quantité mémorisée n'a plus de sens si l'on passe du poids à l'unité.
      lastQty: prev && prev.mode === input.mode ? prev.lastQty : undefined,
    };
    this.foods.set(food.id, food);
    this.write(db.put('foods', food));
    this.emit();
    return food;
  }

  deleteFood(id: string): Food | null {
    const f = this.foods.get(id);
    if (!f) return null;
    this.foods.delete(id);
    this.write(db.remove('foods', id));
    this.emit();
    return f;
  }

  restoreFood(f: Food) { this.foods.set(f.id, f); this.write(db.put('foods', f)); this.emit(); }

  private touchFood(id: string, qty: number) {
    const f = this.foods.get(id);
    if (!f) return;
    f.uses += 1; f.last = new Date().toISOString(); f.lastQty = qty;
    this.write(db.put('foods', f));
  }

  /* ---------- Réglages ---------- */
  setSettings(patch: Partial<Settings>) {
    this.settings = { ...this.settings, ...patch, profile: { ...this.settings.profile, ...(patch.profile ?? {}) } };
    // La journée en cours suit toujours les objectifs du moment.
    const today = this.days.get(todayKey());
    if (today) { today.goal = this.settings.kcalGoal; today.pgoal = this.settings.protGoal; this.saveDay(todayKey()); }
    this.write(db.put('meta', this.settings, 'settings'));
    this.emit();
  }

  /* ---------- Sauvegarde ---------- */
  exportBackup(): string {
    return JSON.stringify({
      app: 'bocal', format: 1, exportedAt: new Date().toISOString(),
      settings: this.settings, foods: this.foodList(), days: Object.fromEntries(this.days),
    }, null, 1);
  }

  /** Restaure une sauvegarde après vérification de sa structure. Lève une erreur lisible sinon. */
  async importBackup(text: string): Promise<{ days: number; foods: number }> {
    let data: any;
    try { data = JSON.parse(text); } catch { throw new Error('Ce fichier n’est pas une sauvegarde Bocal lisible.'); }
    if (data?.app !== 'bocal' || data.format !== 1 || typeof data.days !== 'object' || !Array.isArray(data.foods))
      throw new Error('Ce fichier n’est pas une sauvegarde Bocal.');
    const days = Object.entries(data.days as Record<string, Day>).filter(([k, d]) =>
      /^\d{4}-\d{2}-\d{2}$/.test(k) && Array.isArray(d?.entries) && d.entries.every(isEntry));
    const foods = (data.foods as Food[]).filter(isFood);
    const settings = { ...structuredClone(DEFAULT_SETTINGS), ...(data.settings ?? {}), onboarded: true };
    await db.replaceAll({ days, foods, meta: [['settings', settings], ['seeded', true]] });
    this.days = new Map(days); this.foods = new Map(foods.map(f => [f.id, f])); this.settings = settings;
    this.emit();
    return { days: days.length, foods: foods.length };
  }

  exportCSV(): string {
    const rows = [['date', 'heure', 'repas', 'aliment', 'quantite', 'unite', 'kcal_base', 'proteines_base', 'base', 'kcal', 'proteines_g']];
    [...this.days.keys()].sort().forEach(k => this.days.get(k)!.entries.forEach(e => {
      const f = e.mode === 'pc' ? e.qty : e.qty / 100;
      rows.push([k, e.t, MEAL_LABELS[e.meal], e.name, dec(e.qty), e.mode === 'pc' ? (e.unit ?? 'pièce') : 'g',
        dec(e.kcal), dec(e.prot), e.mode === 'pc' ? 'par pièce' : 'pour 100 g',
        dec(Math.round(f * e.kcal * 10) / 10), dec(Math.round(f * e.prot * 10) / 10)]);
    }));
    return rows.map(r => r.map(v => `"${v.replace(/"/g, '""')}"`).join(';')).join('\n');
  }
}

/** Identifiant unique ; crypto.randomUUID n'existe qu'en HTTPS (pas lors d'un test sur le réseau local). */
function uid(): string {
  if (typeof crypto !== 'undefined' && 'randomUUID' in crypto && typeof crypto.randomUUID === 'function') return crypto.randomUUID();
  return Date.now().toString(36) + Math.random().toString(36).slice(2, 10) + Math.random().toString(36).slice(2, 10);
}
const dec = (n: number) => String(n).replace('.', ',');

export const MEAL_LABELS: Record<MealId, string> = { pdj: 'Petit-déjeuner', dej: 'Déjeuner', col: 'Collations', din: 'Dîner' };
const DEFAULT_TIMES: Record<MealId, string> = { pdj: '08:00', dej: '12:30', col: '16:30', din: '19:30' };

const num = (x: unknown) => typeof x === 'number' && Number.isFinite(x) && x >= 0;
function isEntry(e: any): e is Entry {
  return e && typeof e.id === 'string' && ['pdj', 'dej', 'col', 'din'].includes(e.meal) && typeof e.name === 'string'
    && (e.mode === 'g' || e.mode === 'pc') && num(e.qty) && num(e.kcal) && num(e.prot) && typeof e.t === 'string';
}
function isFood(f: any): f is Food {
  return f && typeof f.id === 'string' && typeof f.name === 'string' && (f.mode === 'g' || f.mode === 'pc') && num(f.kcal) && num(f.prot);
}

export const store = new Store();
