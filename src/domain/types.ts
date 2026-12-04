/** Repas, dans l'ordre chronologique où ils remplissent le bocal. */
export type MealId = 'pdj' | 'dej' | 'col' | 'din';

/** Un aliment se compte au poids (valeurs pour 100 g) ou à l'unité (valeurs pour une pièce). */
export type QtyMode = 'g' | 'pc';

export type Category =
  | 'proteines' | 'accompagnements' | 'legumes' | 'fruits'
  | 'laitiers' | 'fibres' | 'gras' | 'autres';

/** Aliment de la bibliothèque. */
export interface Food {
  id: string;
  name: string;
  category: Category;
  mode: QtyMode;
  /** kcal pour 100 g (mode « g ») ou pour une pièce (mode « pc »). */
  kcal: number;
  /** Protéines en g, sur la même base que kcal. */
  prot: number;
  /** Nom d'une pièce, au singulier : « œuf », « pot », « tranche » (mode « pc »). */
  unit?: string;
  /** Valeur courante fournie avec l'application (modifiable). */
  builtin: boolean;
  uses: number;
  last: string | null;
  lastQty?: number;
  /** Dernière modification (ms), pour la synchronisation entre appareils. */
  u?: number;
}

/**
 * Ligne de journal. Les valeurs nutritionnelles sont copiées au moment de la saisie :
 * modifier ou supprimer un aliment de la bibliothèque ne réécrit jamais le passé.
 */
export interface Entry {
  id: string;
  meal: MealId;
  foodId?: string;
  name: string;
  mode: QtyMode;
  /** Grammes (mode « g ») ou nombre de pièces (mode « pc »). */
  qty: number;
  kcal: number;
  prot: number;
  unit?: string;
  /** Heure de saisie HH:MM. */
  t: string;
}

export interface Day {
  /** Objectifs figés pour cette journée : changer d'objectif ne réécrit pas le passé. */
  goal: number;
  pgoal: number;
  entries: Entry[];
  /** Dernière modification (ms), pour la synchronisation entre appareils. */
  u?: number;
}

export type Sex = 'h' | 'f';
export type Theme = 'auto' | 'light' | 'dark';
export type WeightUnit = 'g' | 'oz';
/** Direction de l'objectif calorique par rapport à la dépense estimée. */
export type GoalMode = 'deficit' | 'maintien' | 'surplus';

export interface Profile {
  sex: Sex;
  age: number;
  height: number;
  weight: number;
  activity: number;
}

export interface Settings {
  kcalGoal: number;
  protGoal: number;
  /** Zone d'équilibre, en % autour de l'objectif. */
  tolerance: number;
  unit: WeightUnit;
  weekStart: 0 | 1;
  decimals: boolean;
  theme: Theme;
  profile: Profile;
  goalMode: GoalMode;
  /** Écart à la dépense estimée, en kcal (déficit ou surplus). */
  goalDelta: number;
  onboarded: boolean;
  lastBackup: string | null;
}

export type DayStatus = 'vide' | 'encours' | 'deficit' | 'equilibre' | 'surplus';
