import { createClient, type Session, type SupabaseClient } from '@supabase/supabase-js';
import { store, type RecordKind, type RemoteRecord } from '../data/store';
import { SUPABASE_KEY, SUPABASE_URL } from './config';

/**
 * Synchronisation avec Supabase. L'application reste « local d'abord » : tout s'écrit
 * immédiatement sur l'iPhone, puis part vers le cloud dès qu'il y a du réseau.
 * Table unique « records » (une ligne par journée, aliment, et pour les réglages),
 * protégée par Row Level Security : chaque compte ne voit que ses lignes.
 */
export type CloudStatus = 'off' | 'signedOut' | 'syncing' | 'ok' | 'offline' | 'error';

export const cloud = {
  configured: !!(SUPABASE_URL && SUPABASE_KEY),
  status: 'off' as CloudStatus,
  email: null as string | null,
  lastSync: null as Date | null,
  /** Lien « mot de passe oublié » ouvert : il faut en choisir un nouveau. */
  recovery: false,
  message: '',
};

let client: SupabaseClient | null = null;
let session: Session | null = null;
let running: Promise<void> | null = null;
let again = false;
const listeners = new Set<() => void>();
export const onCloudChange = (fn: () => void) => { listeners.add(fn); };
const emit = () => listeners.forEach(fn => fn());
const set = (patch: Partial<typeof cloud>) => { Object.assign(cloud, patch); emit(); };

const PAGE = 500;

export async function initCloud() {
  if (!cloud.configured) return;
  client = createClient(SUPABASE_URL, SUPABASE_KEY, {
    auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true, storageKey: 'bocal-auth' },
  });
  client.auth.onAuthStateChange((event, s) => {
    session = s;
    if (event === 'PASSWORD_RECOVERY') set({ recovery: true });
    set({ email: s?.user.email ?? null, status: s ? cloud.status === 'off' || cloud.status === 'signedOut' ? 'syncing' : cloud.status : 'signedOut' });
    if (s && (event === 'SIGNED_IN' || event === 'INITIAL_SESSION')) queueMicrotask(() => syncNow());
  });
  const { data } = await client.auth.getSession();
  session = data.session;
  set({ email: session?.user.email ?? null, status: session ? 'syncing' : 'signedOut' });

  let timer: number | undefined;
  store.onLocalChange = () => { clearTimeout(timer); timer = window.setTimeout(() => syncNow(), 1500); };
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'visible') syncNow(); });
  window.addEventListener('online', () => syncNow());
  window.setInterval(() => { if (document.visibilityState === 'visible') syncNow(); }, 60_000);
}

/** Lance une synchronisation (une seule à la fois ; une demande pendant l'exécution en relance une). */
export function syncNow(): Promise<void> {
  if (!client || !session) return Promise.resolve();
  if (running) { again = true; return running; }
  running = run().finally(() => { running = null; if (again) { again = false; syncNow(); } });
  return running;
}

async function run() {
  const c = client!, uid = session!.user.id;
  set({ status: 'syncing' });
  try {
    // Premier lien de cet appareil avec un compte.
    if (store.syncUser !== uid) {
      if (store.syncUser) await store.wipeLocal(); // données d'un autre compte : on ne les mélange pas
      else store.queueEverything(); // données déjà saisies sur cet appareil : elles rejoignent le compte
      await store.setSyncUser(uid);
      localStorage.removeItem(pullKey(uid));
    }

    // 1. Récupérer ce qui a changé ailleurs depuis la dernière fois.
    let since = localStorage.getItem(pullKey(uid)) ?? '1970-01-01T00:00:00Z';
    for (;;) {
      const { data, error } = await c.from('records')
        .select('kind,id,data,deleted,updated_at,server_at')
        .gt('server_at', since).order('server_at').limit(PAGE);
      if (error) throw error;
      if (!data.length) break;
      await store.applyRemote(data as RemoteRecord[]);
      since = data[data.length - 1].server_at as string;
      localStorage.setItem(pullKey(uid), since);
      if (data.length < PAGE) break;
    }

    // 2. Envoyer les modifications locales en attente.
    const sent = { ...store.outbox };
    const rows = Object.entries(sent).map(([k, u]) => {
      const i = k.indexOf(':');
      const kind = k.slice(0, i) as RecordKind, id = k.slice(i + 1);
      const local = store.localRecord(kind, id);
      return { kind, id, data: local?.data ?? null, deleted: !local, updated_at: u };
    });
    for (let i = 0; i < rows.length; i += PAGE) {
      const { error } = await c.from('records').upsert(rows.slice(i, i + PAGE), { onConflict: 'user_id,kind,id' });
      if (error) throw error;
    }
    store.acknowledge(sent);
    set({ status: 'ok', lastSync: new Date(), message: '' });
  } catch (err) {
    console.warn('Synchronisation', err);
    set({ status: navigator.onLine ? 'error' : 'offline', message: navigator.onLine ? 'La synchronisation a échoué. Nouvel essai automatique.' : '' });
  }
}
const pullKey = (uid: string) => `bocal-lastpull-${uid}`;

/* ---------- Compte ---------- */
function frenchError(err: { message?: string; code?: string } | null): string {
  const m = (err?.message ?? '').toLowerCase();
  if (m.includes('invalid login')) return 'E-mail ou mot de passe incorrect.';
  if (m.includes('email not confirmed')) return 'Confirme d’abord ton adresse avec le lien reçu par e-mail.';
  if (m.includes('already registered') || m.includes('already exists')) return 'Un compte existe déjà avec cet e-mail : connecte-toi.';
  if (m.includes('password should be') || m.includes('weak')) return 'Mot de passe trop faible : au moins 8 caractères.';
  if (m.includes('rate limit') || m.includes('too many')) return 'Trop d’essais : réessaie dans quelques minutes.';
  if (m.includes('invalid') && m.includes('email')) return 'Cette adresse e-mail n’est pas valide.';
  if (m.includes('signups not allowed') || m.includes('signup is disabled')) return 'La création de comptes est désactivée.';
  if (m.includes('fetch') || m.includes('network')) return 'Pas de connexion internet.';
  return err?.message || 'Une erreur est survenue.';
}

export async function signIn(email: string, password: string): Promise<string | null> {
  if (!client) return 'Cloud non configuré.';
  const { error } = await client.auth.signInWithPassword({ email: email.trim(), password });
  return error ? frenchError(error) : null;
}

export async function signUp(email: string, password: string): Promise<{ error: string | null; confirm: boolean }> {
  if (!client) return { error: 'Cloud non configuré.', confirm: false };
  if (password.length < 8) return { error: 'Choisis un mot de passe d’au moins 8 caractères.', confirm: false };
  const { data, error } = await client.auth.signUp({ email: email.trim(), password, options: { emailRedirectTo: location.origin + location.pathname } });
  if (error) return { error: frenchError(error), confirm: false };
  return { error: null, confirm: !data.session };
}

export async function resetPassword(email: string): Promise<string | null> {
  if (!client) return 'Cloud non configuré.';
  const { error } = await client.auth.resetPasswordForEmail(email.trim(), { redirectTo: location.origin + location.pathname });
  return error ? frenchError(error) : null;
}

export async function updatePassword(password: string): Promise<string | null> {
  if (!client) return 'Cloud non configuré.';
  if (password.length < 8) return 'Choisis un mot de passe d’au moins 8 caractères.';
  const { error } = await client.auth.updateUser({ password });
  if (error) return frenchError(error);
  set({ recovery: false });
  return null;
}

/** Déconnexion : les données restent sur l'appareil (elles sont aussi dans le cloud). */
export async function signOut() {
  if (!client) return;
  await syncNow();
  await client.auth.signOut();
  set({ status: 'signedOut', email: null, lastSync: null });
}
