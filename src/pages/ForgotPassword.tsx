import { useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { supabase } from '@/integrations/supabase/client';
import { recoveryRedirect, safeGameReturn } from '@/lib/passwordRecovery';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';

export default function ForgotPassword() {
  const [sent, setSent] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const inFlight = useRef(false);
  const submit = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (inFlight.current) return;
    const email = String(new FormData(event.currentTarget).get('email') || '').trim();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) { setError('Enter a valid email address.'); return; }
    inFlight.current = true; setBusy(true); setError('');
    try {
      let game: string | null = null;
      try { game = safeGameReturn(sessionStorage.getItem('authReturnUrl')); } catch { /* optional intention */ }
      const { error } = await supabase.auth.resetPasswordForEmail(email, { redirectTo: recoveryRedirect(window.location.origin, game) });
      if (error) {
        if (error.status === 429) throw new Error('Too many requests. Please wait before trying again.');
        // Do not expose whether an email corresponds to an account or its provider.
        if (['user_not_found', 'email_not_confirmed', 'user_banned'].includes(error.code || '')) { setSent(true); return; }
        throw new Error('Could not send the recovery email. Please try again.');
      }
      setSent(true);
    } catch (error) { setError(error instanceof Error ? error.message : 'Could not send the recovery email. Please try again.'); }
    finally { setBusy(false); inFlight.current = false; }
  };
  return <div className="min-h-screen bg-background flex items-center justify-center px-4 py-8">
    <Card className="w-full max-w-md"><CardHeader className="px-4 sm:px-6"><CardTitle className="text-xl sm:text-2xl">Reset your password</CardTitle>
      <CardDescription>Enter the email address you use for SquadUp.</CardDescription></CardHeader>
      <CardContent className="space-y-4 px-4 sm:px-6">
        {sent ? <div role="status" className="space-y-2 text-sm"><p>If an account can receive password-recovery emails, a reset link has been sent. Check your inbox and spam folder.</p><p>Use the latest link. If you use Google, you can also return to Sign In and continue with Google.</p></div> :
          <form onSubmit={submit} className="space-y-4"><div className="space-y-2"><Label htmlFor="recovery-email">Email</Label><Input id="recovery-email" name="email" type="email" autoComplete="email" required className="text-base" /></div>
          {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
          <Button type="submit" disabled={busy} className="w-full">{busy ? 'Sending…' : 'Send reset link'}</Button></form>}
        <Button asChild variant="outline" className="w-full"><Link to="/auth">Back to Sign In</Link></Button>
      </CardContent></Card>
  </div>;
}
