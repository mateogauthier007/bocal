export const $ = <T extends HTMLElement = HTMLElement>(sel: string, root: ParentNode = document) => root.querySelector(sel) as T;
export const $$ = <T extends HTMLElement = HTMLElement>(sel: string, root: ParentNode = document) => [...root.querySelectorAll(sel)] as T[];

/** Délégation d'évènements : un seul écouteur par conteneur, même après un nouveau rendu. */
export function on(root: HTMLElement, type: string, sel: string, fn: (e: Event, el: HTMLElement) => void) {
  root.addEventListener(type, e => {
    const el = (e.target as HTMLElement).closest(sel) as HTMLElement | null;
    if (el && root.contains(el)) fn(e, el);
  });
}

const reduced = () => matchMedia('(prefers-reduced-motion: reduce)').matches;

/** Compteur animé (chiffres qui défilent jusqu'à la nouvelle valeur). */
export function countUp(el: HTMLElement | null, to: number, from: number, format: (n: number) => string, dur = 850) {
  if (!el) return;
  if (from === to || reduced()) { el.textContent = format(to); return; }
  const t0 = performance.now();
  const step = (t: number) => {
    const p = Math.min(1, (t - t0) / dur), e = 1 - Math.pow(1 - p, 3);
    el.textContent = p < 1 ? format(Math.round(from + (to - from) * e)) : format(to);
    if (p < 1) requestAnimationFrame(step);
  };
  requestAnimationFrame(step);
}

/** Rejoue une animation CSS sur un élément. */
export function replay(el: Element | null, cls: string) {
  if (!el) return;
  el.classList.remove(cls);
  void (el as HTMLElement).offsetWidth;
  el.classList.add(cls);
}

/** Après deux images : laisse le navigateur peindre l'état initial avant d'animer. */
export const nextFrame = (fn: () => void) => requestAnimationFrame(() => requestAnimationFrame(fn));
