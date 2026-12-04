/** Les journées sont identifiées par une clé locale AAAA-MM-JJ (jamais en UTC : minuit est celui de l'iPhone). */
const pad = (n: number) => String(n).padStart(2, '0');

export const keyOf = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
export const fromKey = (k: string) => { const [y, m, d] = k.split('-').map(Number); return new Date(y, m - 1, d); };
export const addDays = (d: Date, n: number) => { const x = new Date(d); x.setDate(x.getDate() + n); return x; };
export const shiftKey = (k: string, n: number) => keyOf(addDays(fromKey(k), n));
export const todayKey = () => keyOf(new Date());
export const nowHM = () => { const d = new Date(); return `${pad(d.getHours())}:${pad(d.getMinutes())}`; };

/** Premier jour de la semaine contenant d (weekStart : 1 = lundi, 0 = dimanche). */
export function startOfWeek(d: Date, weekStart: 0 | 1): Date {
  const offset = (d.getDay() - weekStart + 7) % 7;
  return addDays(new Date(d.getFullYear(), d.getMonth(), d.getDate()), -offset);
}

/** Les n clés qui se terminent à endKey (inclus). */
export function lastKeys(n: number, endKey: string): string[] {
  const end = fromKey(endKey);
  return Array.from({ length: n }, (_, i) => keyOf(addDays(end, i - n + 1)));
}

export const cap = (s: string) => s.charAt(0).toUpperCase() + s.slice(1);
const LETTERS = ['D', 'L', 'M', 'M', 'J', 'V', 'S'];
export const dayLetter = (d: Date) => LETTERS[d.getDay()];
export const weekLetters = (weekStart: 0 | 1) => Array.from({ length: 7 }, (_, i) => LETTERS[(i + weekStart) % 7]);

export const longDate = (k: string) => cap(fromKey(k).toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long' }));
export const shortDate = (k: string) => fromKey(k).toLocaleDateString('fr-FR', { weekday: 'short', day: 'numeric', month: 'short' });
export const monthLabel = (y: number, m: number) => cap(new Date(y, m, 1).toLocaleDateString('fr-FR', { month: 'long', year: 'numeric' }));

/** Repas suggéré selon l'heure. */
export function mealForHour(h: number): 'pdj' | 'dej' | 'col' | 'din' {
  if (h < 10.5) return 'pdj';
  if (h < 15) return 'dej';
  if (h < 18) return 'col';
  return 'din';
}
