import { createContext, useContext, useEffect, useRef, useState, useSyncExternalStore } from 'react';
import { Link, useLocation, useNavigate } from 'react-router-dom';
import { useAuth } from '@/contexts/AuthContext';
import { supabase } from '@/integrations/supabase/client';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { canResume, clearRecovery, finishRecovery, recoverySnapshot, subscribeRecovery } from '@/lib/passwordRecovery';

const RecoveryContext = createContext<{ valid: boolean; checked: boolean }>({ valid: false, checked: false });
export const useRecovery = () => useContext(RecoveryContext);
export function PasswordRecoveryBoundary({ children }: { children: React.ReactNode }) {
  const state = useSyncExternalStore(subscribeRecovery, recoverySnapshot);
  const { session, loading } = useAuth();
  const location = useLocation();
  const navigate = useNavigate();
  const [verified, setVerified] = useState<{ id: string | null; checked: boolean }>({ id: null, checked: false });
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [now, setNow] = useState(Date.now());
  const previousPath = useRef(location.pathname);
  const tracked = state.marker || state.completed;
  const resetPage = location.pathname === '/reset-password';
  useEffect(() => {
    let active = true;
    setVerified({ id: null, checked: !tracked && !state.pending });
    if (tracked && !state.pending) {
      void supabase.auth.getUser().then(({ data, error }) => {
        if (!active) return;
        if (error && error.name !== 'AuthSessionMissingError') {
          setError('Could not verify recovery. Check your connection and reload.');
          setVerified({ id: null, checked: true }); return;
        }
        setVerified({ id: data.user?.id || null, checked: true });
        if (data.user && data.user.id !== tracked.userId) {
          // Stale coordination must not sign out an unrelated account.
          try { clearRecovery(); } catch { setError('Enable site storage to clear the old recovery state.'); }
        }
      }).catch(() => { if (active) { setError('Could not verify recovery. Check your connection and reload.'); setVerified({ id: null, checked: true }); } });
    }
    return () => { active = false; };
  }, [tracked?.userId, tracked?.expiresAt, state.pending, session?.access_token]);
  const cleanup = async () => {
    setBusy(true); setError('');
    try { await finishRecovery(state.completed ? 'global' : 'local'); navigate('/auth', { replace: true }); }
    catch { setError(state.completed ? 'Your password was updated; sign-out still needs to finish. Please retry.' : 'Sign-out could not finish. Please retry before leaving recovery.'); }
    finally { setBusy(false); }
  };
  useEffect(() => {
    if (!tracked) return;
    const timer = window.setTimeout(() => setNow(Date.now()), Math.max(0, tracked.expiresAt - Date.now()) + 10);
    return () => window.clearTimeout(timer);
  }, [tracked?.expiresAt]);
  useEffect(() => {
    const leftRecovery = previousPath.current === '/reset-password' && !resetPage;
    previousPath.current = location.pathname;
    if (tracked && verified.checked && verified.id === tracked.userId && !busy &&
      (leftRecovery || (!state.completed && tracked.expiresAt <= now))) void cleanup();
  }, [location.pathname, tracked?.expiresAt, verified.checked, verified.id, now]);

  const valid = canResume(state.marker, verified.id || undefined, now) && !state.storageError;
  // The coordinator sits above legal checks and pages, so another tab never exposes ordinary content.
  if ((tracked || state.pending) && (!resetPage || state.pending || !verified.checked || loading)) {
    return <div className="min-h-screen flex items-center justify-center bg-background px-4 py-12">
      <Card className="w-full max-w-md"><CardHeader><CardTitle className="text-xl">Password recovery in progress</CardTitle></CardHeader>
        <CardContent className="space-y-4 text-sm">
          <p>{state.pending || !verified.checked || loading ? 'Checking recovery…' : state.completed ? 'Your password was updated; sign-out still needs to finish.' : 'Finish resetting your password or cancel recovery before using SquadUp.'}</p>
          {error && <p role="alert" className="text-destructive">{error}</p>}
          {verified.checked && !state.pending && <div className="flex flex-col gap-2">
            {valid && !state.completed && <Button asChild><Link to="/reset-password">Continue password reset</Link></Button>}
            <Button onClick={cleanup} disabled={busy}>{busy ? 'Signing out…' : state.completed ? 'Retry sign-out' : 'Cancel recovery & sign out'}</Button>
          </div>}
        </CardContent></Card>
    </div>;
  }
  return <RecoveryContext.Provider value={{ valid, checked: !state.pending && verified.checked }}>{children}</RecoveryContext.Provider>;
}
