import { useRef, useState, useSyncExternalStore } from 'react';
import { Link, useNavigate, useSearchParams } from 'react-router-dom';
import { useRecovery } from '@/components/PasswordRecoveryBoundary';
import { finishRecovery, passwordError, recoverySnapshot, safeGameReturn, subscribeRecovery, updateRecoveryPassword } from '@/lib/passwordRecovery';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';

export default function ResetPassword() {
  const { valid, checked } = useRecovery();
  const state = useSyncExternalStore(subscribeRecovery, recoverySnapshot);
  const [params] = useSearchParams();
  const navigate = useNavigate();
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const inFlight = useRef(false);
  const complete = async (scope: 'global' | 'local') => {
    await finishRecovery(scope);
    const game = safeGameReturn(params.get('returnTo'));
    try { if (game) sessionStorage.setItem('authReturnUrl', game); } catch { /* optional destination */ }
    navigate('/auth', { replace: true });
  };
  const submit = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault(); if (inFlight.current || !valid || !state.marker || state.completed) return;
    const form = new FormData(event.currentTarget);
    const password = String(form.get('password') || '');
    const validation = passwordError(password, String(form.get('confirmation') || ''));
    if (validation) { setError(validation); return; }
    inFlight.current = true; setBusy(true); setError('');
    try {
      await updateRecoveryPassword(password, state.marker);
      const game = safeGameReturn(params.get('returnTo'));
      try { if (game) sessionStorage.setItem('authReturnUrl', game); } catch { /* optional destination */ }
      navigate('/auth', { replace: true });
    } catch (error) {
      if (recoverySnapshot().completed) setError('Your password was updated; sign-out still needs to finish. Please retry sign-out.');
      else setError(error instanceof Error ? error.message : 'Could not update your password. Please try again.');
    } finally { setBusy(false); inFlight.current = false; }
  };
  const cleanup = async () => {
    if (inFlight.current) return;
    inFlight.current = true; setBusy(true); setError('');
    try { await complete(state.completed ? 'global' : 'local'); }
    catch { setError(state.completed ? 'Your password was updated; sign-out still needs to finish. Please retry.' : 'Could not sign out. Please retry.'); }
    finally { setBusy(false); inFlight.current = false; }
  };
  return <div className="min-h-screen bg-background flex items-center justify-center px-4 py-8">
    <Card className="w-full max-w-md"><CardHeader className="px-4 sm:px-6"><CardTitle className="text-xl sm:text-2xl">Choose a new password</CardTitle></CardHeader>
      <CardContent className="space-y-4 px-4 sm:px-6">
        {!checked ? <p role="status">Checking recovery…</p> : state.completed ? <><p role="status" className="text-sm">Your password was updated; sign-out still needs to finish.</p><Button className="w-full" disabled={busy} onClick={cleanup}>{busy ? 'Signing out…' : 'Retry sign-out'}</Button></> : valid ?
          <form onSubmit={submit} className="space-y-4"><p className="text-sm text-muted-foreground">Use at least 8 characters, an uppercase letter, a number, and a special character.</p>
          <div className="space-y-2"><Label htmlFor="new-password">New password</Label><Input id="new-password" name="password" type="password" autoComplete="new-password" required className="text-base" disabled={busy} /></div>
          <div className="space-y-2"><Label htmlFor="confirm-password">Confirm new password</Label><Input id="confirm-password" name="confirmation" type="password" autoComplete="new-password" required className="text-base" disabled={busy} /></div>
          <Button type="submit" disabled={busy} className="w-full">{busy ? 'Updating…' : 'Update password'}</Button></form> :
          <div className="space-y-3 text-sm"><p role="status">{state.storageError ? 'Browser storage is unavailable. Enable site storage to continue recovery safely.' : 'This reset link is missing, expired, already used, or could not be verified.'}</p><p>Open the latest email link in the browser where you requested it. If you changed browsers or devices, request a new link from here.</p>
          {!state.marker && !state.completed && <Button asChild className="w-full"><Link to="/forgot-password">Request a new reset link</Link></Button>}</div>}
        {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
        {state.marker && !state.completed && <Button variant="outline" className="w-full" disabled={busy} onClick={cleanup}>Cancel recovery & sign out</Button>}
        {!state.marker && !state.completed && checked && <Button asChild variant="outline" className="w-full"><Link to="/auth">Back to Sign In</Link></Button>}
      </CardContent></Card>
  </div>;
}
