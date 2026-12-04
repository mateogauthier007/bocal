import { MEAL_ORDER, type DayTotals } from '../domain/stats';
import { MEAL_COLOR, fmt } from './format';

/** Intérieur du bocal : de y=40 à y=194. Capacité = 125 % de l'objectif, trait pointillé = objectif. */
const TOP = 40, BOTTOM = 194, H = BOTTOM - TOP, CAPACITY = 1.25;

export interface Layer { y: number; h: number }

export function layers(t: DayTotals): Layer[] {
  const cap = t.goal * CAPACITY;
  const level = (v: number) => BOTTOM - Math.min(H, (v / cap) * H);
  let acc = 0;
  return MEAL_ORDER.map(m => { const bottom = level(acc); acc += t.meals[m].kcal; const top = level(acc); return { y: top, h: bottom - top }; });
}
export const emptyLayers = (): Layer[] => MEAL_ORDER.map(() => ({ y: BOTTOM, h: 0 }));

let uid = 0;
export function jarSVG(t: DayTotals, { width = 150, lidOpen = true, label = true } = {}): string {
  const id = 'jar' + uid++;
  const goalY = BOTTOM - H / CAPACITY;
  return `<svg class="jar" width="${width}" height="${(width * 206) / 150}" viewBox="0 0 150 206" role="img" aria-label="${fmt(t.kcal)} kcal sur ${fmt(t.goal)}">
    <defs><clipPath id="${id}"><rect x="15" y="${TOP}" width="120" height="${H}" rx="22"/></clipPath></defs>
    <rect x="11" y="36" width="128" height="162" rx="26" fill="var(--surface)" stroke="var(--ink)" stroke-width="3"/>
    <g clip-path="url(#${id})">${MEAL_ORDER.map(m => `<rect class="ly" x="15" y="${BOTTOM}" width="120" height="0" fill="${MEAL_COLOR[m]}"/>`).join('')}</g>
    <line x1="15" x2="135" y1="${goalY}" y2="${goalY}" stroke="var(--ink)" stroke-width="1.6" stroke-dasharray="4 4" opacity=".5"/>
    ${label ? `<text x="129" y="${goalY - 6}" text-anchor="end" font-size="10.5" font-weight="650" fill="var(--ink2)">${fmt(t.goal)}</text>` : ''}
    <rect x="26" y="24" width="98" height="14" rx="4" fill="var(--surface)" stroke="var(--ink)" stroke-width="3"/>
    <g class="lid ${lidOpen ? 'open' : ''}"><rect x="18" y="8" width="114" height="16" rx="6" fill="var(--ink)"/><rect x="30" y="14" width="90" height="2.5" rx="1.2" fill="var(--bg)" opacity=".35"/></g>
  </svg>`;
}

/** Anime les couches depuis `from` jusqu'à `to`, avec un léger rebond. */
export function paintLayers(svg: SVGSVGElement | null, to: Layer[], from: Layer[] | null) {
  if (!svg) return;
  const rects = svg.querySelectorAll('.ly');
  const set = (ls: Layer[]) => ls.forEach((l, i) => { rects[i].setAttribute('y', String(l.y)); rects[i].setAttribute('height', String(Math.max(0, l.h))); });
  if (!from || matchMedia('(prefers-reduced-motion: reduce)').matches) return set(to);
  set(from);
  const t0 = performance.now(), dur = 850;
  const back = (p: number) => { const c1 = 1.4, c3 = c1 + 1; return 1 + c3 * Math.pow(p - 1, 3) + c1 * Math.pow(p - 1, 2); };
  const step = (now: number) => {
    const p = Math.min(1, (now - t0) / dur), e = back(p);
    set(to.map((l, i) => ({ y: from[i].y + (l.y - from[i].y) * e, h: from[i].h + (l.h - from[i].h) * e })));
    if (p < 1) requestAnimationFrame(step);
  };
  requestAnimationFrame(step);
}
