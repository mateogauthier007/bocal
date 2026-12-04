/**
 * Projet Supabase (base de données et comptes). Ces deux valeurs sont publiques par conception :
 * c'est la sécurité « Row Level Security » de la base qui empêche de lire les données d'un autre compte.
 * Laisser vide = application 100 % locale, sans compte.
 */
export const SUPABASE_URL: string = import.meta.env.VITE_SUPABASE_URL ?? '';
export const SUPABASE_KEY: string = import.meta.env.VITE_SUPABASE_KEY ?? '';
