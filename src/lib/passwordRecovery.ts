import { supabase } from '@/integrations/supabase/client';

export const RECOVERY_KEY = 'squadup.recovery';
export const COMPLETED_KEY = 'squadup.recovery.completed';
export const RECOVERY_WINDOW = 15 * 60 * 1000;
export type RecoveryMarker = { userId: string; expiresAt: number };
export function parseMarker(raw: string | null): RecoveryMarker | null {
  try {
    const value = JSON.parse(raw || 'null');
    return value && typeof value.userId === 'string' && value.userId.length > 0 &&
      Number.isFinite(value.expiresAt) ? { userId: value.userId, expiresAt: value.expiresAt } : null;
  } catch { return null; }
}
export function canResume(marker: RecoveryMarker | null, userId?: string, now = Date.now()) {
  return !!marker && marker.userId === userId && marker.expiresAt > now;
}
export function safeGameReturn(value: string | null): string | null {
  return value && /^\/game\/[a-zA-Z0-9-]+$/.test(value) ? value : null;
}
export function passwordError(password: string, confirmation: string): string | null {
  if (password.length < 8) return 'Password must be at least 8 characters';
  if (!/[A-Z]/.test(password)) return 'Password must contain at least one uppercase letter';
  if (!/[0-9]/.test(password)) return 'Password must contain at least one number';
  if (!/[^A-Za-z0-9]/.test(password)) return 'Password must contain at least one special character';
  if (password !== confirmation) return 'Passwords must match';
  return null;
}
export function recoveryRedirect(origin: string, game: string | null) {
  const url = new URL('/reset-password', origin);
  const safe = safeGameReturn(game);
  if (safe) url.searchParams.set('returnTo', safe);
  return url.toString();
}

type State = { marker: RecoveryMarker | null; completed: RecoveryMarker | null; pending: boolean; storageError: boolean };
const listeners = new Set<() => void>();
let validatingCallback = false;
const incoming = new URLSearchParams(window.location.hash.slice(1));
export const recoveryCallbackPresent = incoming.get('type') === 'recovery';
let state: State = { marker: null, completed: null, pending: recoveryCallbackPresent, storageError: false };
function emit() { listeners.forEach(fn => fn()); }
function readStorage() {
  try {
    state = { ...state, marker: parseMarker(localStorage.getItem(RECOVERY_KEY)), completed: parseMarker(localStorage.getItem(COMPLETED_KEY)), storageError: false };
  } catch { state = { ...state, storageError: true }; }
}
readStorage();
export function recoverySnapshot() { return state; }
export function subscribeRecovery(fn: () => void) { listeners.add(fn); return () => { listeners.delete(fn); }; }
export function storeRecovery(marker: RecoveryMarker, completed = false) {
  try {
    localStorage.setItem(completed ? COMPLETED_KEY : RECOVERY_KEY, JSON.stringify(marker));
    if (completed) state = { ...state, completed: marker };
    else state = { ...state, marker };
    state = { ...state, pending: false, storageError: false };
    emit();
  } catch {
    // Keep in-memory tracking to gate this tab, but never offer completion without shared storage.
    state = { ...state, ...(completed ? { completed: marker } : { marker }), pending: false, storageError: true };
    emit();
    throw new Error('Browser storage is unavailable. Enable site storage to continue recovery safely.');
  }
}
export function clearRecovery() {
  localStorage.removeItem(RECOVERY_KEY);
  localStorage.removeItem(COMPLETED_KEY);
  state = { marker: null, completed: null, pending: false, storageError: false };
  emit();
}
window.addEventListener('storage', event => {
  if (event.key === RECOVERY_KEY || event.key === COMPLETED_KEY || event.key === null) { readStorage(); emit(); }
});
// Register at module load, before auth initialization emits its queued recovery event.
// Never await an auth method inside the auth callback (the client holds a lock).
supabase.auth.onAuthStateChange((event, session) => {
  if (event === 'SIGNED_OUT' && !finishInFlight) {
    // Defer until outside the auth lock. Our own cleanup owns its marker removal.
    setTimeout(() => { if (!finishInFlight) { try { clearRecovery(); } catch { /* remain gated */ } } }, 0);
  }
  if (event !== 'PASSWORD_RECOVERY' || !session?.user) return;
  validatingCallback = true;
  state = { ...state, pending: true }; emit();
  const id = session.user.id;
  setTimeout(() => {
    void supabase.auth.getUser().then(({ data, error }) => {
      if (!error && data.user?.id === id) {
        const existing = state.marker;
        if (!state.completed && (!existing || existing.userId !== id || existing.expiresAt <= Date.now())) {
          try { storeRecovery({ userId: id, expiresAt: Date.now() + RECOVERY_WINDOW }); } catch { /* state carries storage error */ }
        }
      }
      validatingCallback = false;
      state = { ...state, pending: false }; emit();
    }).catch(() => { validatingCallback = false; state = { ...state, pending: false }; emit(); });
  }, 0);
});

// Invalid or expired callbacks do not emit PASSWORD_RECOVERY; release the loading view.
void supabase.auth.getSession().then(() => {
  setTimeout(() => { if (state.pending && !validatingCallback) { state = { ...state, pending: false }; emit(); } }, 0);
});

// A single coordinator makes retries idempotent; completion is recorded before sign-out.
let finishInFlight: Promise<void> | null = null;
export function finishRecovery(scope: 'local' | 'global') {
  if (finishInFlight) return finishInFlight;
  finishInFlight = (async () => {
    const { error } = await supabase.auth.signOut({ scope });
    if (error) throw error;
    clearRecovery();
  })().finally(() => { finishInFlight = null; });
  return finishInFlight;
}
export async function updateRecoveryPassword(password: string, marker: RecoveryMarker) {
  const { data, error: identityError } = await supabase.auth.getUser();
  if (identityError || !canResume(marker, data.user?.id) || !canResume(state.marker, data.user?.id) || state.storageError || state.completed) {
    throw new Error('Recovery is no longer valid. Request a new link.');
  }
  const { error } = await supabase.auth.updateUser({ password });
  if (error) throw error;
  // This is an irreversible success: never offer the password form again on cleanup failure.
  storeRecovery(marker, true);
  await finishRecovery('global');
}
