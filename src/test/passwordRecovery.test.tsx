import { act, fireEvent, render, screen, waitFor, cleanup } from '@testing-library/react';
import { MemoryRouter, Routes, Route } from 'react-router-dom';
import { beforeEach, afterEach, describe, expect, it, vi } from 'vitest';
const mock = vi.hoisted(() => ({
  getUser: vi.fn(), getSession: vi.fn().mockResolvedValue({ data: { session: null } }),
  signOut: vi.fn(), updateUser: vi.fn(), resetPasswordForEmail: vi.fn(),
  event: null as null | ((event: string, session: unknown) => void),
}));
vi.mock('@/integrations/supabase/client', () => ({ supabase: { auth: {
  getUser: mock.getUser, getSession: mock.getSession, signOut: mock.signOut,
  updateUser: mock.updateUser, resetPasswordForEmail: mock.resetPasswordForEmail,
  onAuthStateChange: (fn: typeof mock.event) => { mock.event = fn; return { data: { subscription: { unsubscribe() {} } } }; },
} } }));
vi.mock('@/contexts/AuthContext', () => ({ useAuth: () => ({ session: null, loading: false }) }));
import { canResume, parseMarker, passwordError, recoveryRedirect, safeGameReturn, storeRecovery, clearRecovery, recoverySnapshot, RECOVERY_KEY, COMPLETED_KEY, finishRecovery } from '@/lib/passwordRecovery';
import { PasswordRecoveryBoundary } from '@/components/PasswordRecoveryBoundary';
import ResetPassword from '@/pages/ResetPassword';
import ForgotPassword from '@/pages/ForgotPassword';
const marker = () => ({ userId: 'player-1', expiresAt: Date.now() + 900000 });
function resetView(path = '/reset-password') {
  return render(<MemoryRouter initialEntries={[path]}><PasswordRecoveryBoundary><Routes>
    <Route path="/reset-password" element={<ResetPassword />} />
    <Route path="/auth" element={<p>Sign in destination</p>} />
    <Route path="/" element={<p>Ordinary app content</p>} />
  </Routes></PasswordRecoveryBoundary></MemoryRouter>);
}
beforeEach(() => {
  localStorage.clear(); sessionStorage.clear(); clearRecovery();
  vi.clearAllMocks();
  mock.getUser.mockResolvedValue({ data: { user: { id: 'player-1' } }, error: null });
  mock.signOut.mockResolvedValue({ error: null }); mock.updateUser.mockResolvedValue({ error: null });
  mock.resetPasswordForEmail.mockResolvedValue({ error: null });
});
afterEach(cleanup);
describe('recovery rules', () => {
  it.each([
    ['short', 'short', 'at least 8'], ['password1!', 'password1!', 'uppercase'],
    ['Password!', 'Password!', 'number'], ['Password1', 'Password1', 'special'],
    ['Password1!', 'Different1!', 'match'],
  ])('rejects invalid password %s', (password, confirmation, error) => expect(passwordError(password, confirmation)).toContain(error));
  it('accepts matching passwords with all required characters', () => expect(passwordError('Password1!', 'Password1!')).toBeNull());
  it('requires unexpired matching identity', () => {
    expect(canResume(marker(), 'player-1')).toBe(true);
    expect(canResume(marker(), 'player-2')).toBe(false);
    expect(canResume({ userId: 'player-1', expiresAt: Date.now() - 1 }, 'player-1')).toBe(false);
    expect(canResume(null, 'player-1')).toBe(false);
  });
  it('rejects malformed markers and unsafe destinations', () => {
    expect(parseMarker('invalid')).toBeNull(); expect(parseMarker('{"userId":"x","expiresAt":"later"}')).toBeNull();
    for (const value of ['https://evil.example', '//evil.example', '/game/../auth', '/auth', '/game/x?next=evil']) expect(safeGameReturn(value)).toBeNull();
    expect(recoveryRedirect('https://sports-on-the-go.lovable.app', '/game/game-1')).toBe('https://sports-on-the-go.lovable.app/reset-password?returnTo=%2Fgame%2Fgame-1');
  });
});
it('does not unlock a normal session without recovery', async () => {
  resetView(); await screen.findByText(/This reset link is missing/);
  expect(screen.queryByLabelText('New password')).toBeNull();
});
it('resumes shared valid recovery in a newly mounted reset view', async () => {
  storeRecovery(marker()); resetView(); await screen.findByLabelText('New password');
  cleanup(); resetView(); await screen.findByLabelText('New password');
});
it('gates ordinary pages while shared recovery is active', async () => {
  storeRecovery(marker()); resetView('/'); await screen.findByRole('link', { name: 'Continue password reset' });
  expect(screen.queryByText('Ordinary app content')).toBeNull();
});
it('does not sign out an unrelated user for a stale marker', async () => {
  storeRecovery(marker()); mock.getUser.mockResolvedValue({ data: { user: { id: 'different' } }, error: null });
  resetView(); await screen.findByText(/This reset link is missing/);
  expect(mock.signOut).not.toHaveBeenCalled(); expect(localStorage.getItem(RECOVERY_KEY)).toBeNull();
});
it('signs out locally before removing tracking on cancellation', async () => {
  storeRecovery(marker()); resetView(); await screen.findByLabelText('New password');
  mock.signOut.mockImplementation(async (options) => { expect(options).toEqual({ scope: 'local' }); expect(localStorage.getItem(RECOVERY_KEY)).not.toBeNull(); return { error: null }; });
  fireEvent.click(screen.getByRole('button', { name: 'Cancel recovery & sign out' }));
  await screen.findByText('Sign in destination'); expect(localStorage.getItem(RECOVERY_KEY)).toBeNull();
});
it('keeps form hidden after update success and failed sign-out, including remount', async () => {
  storeRecovery(marker()); resetView('/reset-password?returnTo=%2Fgame%2Fgame-1'); await screen.findByLabelText('New password');
  mock.signOut.mockResolvedValueOnce({ error: new Error('offline') });
  fireEvent.change(screen.getByLabelText('New password'), { target: { value: 'Password1!' } });
  fireEvent.change(screen.getByLabelText('Confirm new password'), { target: { value: 'Password1!' } });
  fireEvent.click(screen.getByRole('button', { name: 'Update password' }));
  await screen.findByRole('button', { name: 'Retry sign-out' });
  expect(screen.queryByLabelText('New password')).toBeNull(); expect(localStorage.getItem(COMPLETED_KEY)).not.toBeNull();
  expect(mock.updateUser).toHaveBeenCalledTimes(1); expect(mock.updateUser).toHaveBeenCalledWith({ password: 'Password1!' });
  cleanup(); resetView('/reset-password?returnTo=%2Fgame%2Fgame-1');
  await screen.findByRole('button', { name: 'Retry sign-out' });
  fireEvent.click(screen.getByRole('button', { name: 'Retry sign-out' }));
  await screen.findByText('Sign in destination');
  expect(mock.updateUser).toHaveBeenCalledTimes(1); expect(mock.signOut).toHaveBeenLastCalledWith({ scope: 'global' });
  expect(sessionStorage.getItem('authReturnUrl')).toBe('/game/game-1');
  expect(localStorage.getItem(COMPLETED_KEY)).toBeNull();
});
it('shows server password rejection and permits another attempt', async () => {
  storeRecovery(marker()); resetView(); await screen.findByLabelText('New password');
  mock.updateUser.mockResolvedValueOnce({ error: new Error('Choose a password you have not used before.') });
  fireEvent.change(screen.getByLabelText('New password'), { target: { value: 'Password1!' } });
  fireEvent.change(screen.getByLabelText('Confirm new password'), { target: { value: 'Password1!' } });
  fireEvent.click(screen.getByRole('button', { name: 'Update password' }));
  await screen.findByText('Choose a password you have not used before.');
  expect(screen.getByLabelText('New password')).toBeVisible(); expect(mock.signOut).not.toHaveBeenCalled();
  fireEvent.click(screen.getByRole('button', { name: 'Update password' })); await screen.findByText('Sign in destination');
});
it('keeps marker if sign-out fails', async () => {
  storeRecovery(marker()); mock.signOut.mockResolvedValue({ error: new Error('offline') });
  await expect(finishRecovery('local')).rejects.toThrow('offline'); expect(recoverySnapshot().marker).not.toBeNull();
});
it('expires recovery and signs out locally', async () => {
  storeRecovery({ userId: 'player-1', expiresAt: Date.now() - 10 }); resetView();
  await screen.findByText('Sign in destination'); expect(mock.signOut).toHaveBeenCalledWith({ scope: 'local' });
});
it('responds to shared storage changes without showing ordinary content', async () => {
  resetView('/'); await screen.findByText('Ordinary app content');
  act(() => { localStorage.setItem(RECOVERY_KEY, JSON.stringify(marker())); window.dispatchEvent(new StorageEvent('storage', { key: RECOVERY_KEY })); });
  await screen.findByRole('link', { name: 'Continue password reset' }); expect(screen.queryByText('Ordinary app content')).toBeNull();
});
it('captures recovery events before exposing content', async () => {
  resetView('/'); await screen.findByText('Ordinary app content');
  act(() => mock.event?.('PASSWORD_RECOVERY', { user: { id: 'player-1' } }));
  expect(screen.queryByText('Ordinary app content')).toBeNull();
  await screen.findByRole('link', { name: 'Continue password reset' });
});
it('requests a same-origin link with neutral confirmation and game intention', async () => {
  sessionStorage.setItem('authReturnUrl', '/game/game-1');
  render(<MemoryRouter><ForgotPassword /></MemoryRouter>);
  fireEvent.change(screen.getByLabelText('Email'), { target: { value: 'player@example.com' } });
  fireEvent.click(screen.getByRole('button', { name: 'Send reset link' }));
  await screen.findByText(/If an account can receive/);
  expect(mock.resetPasswordForEmail).toHaveBeenCalledWith('player@example.com', { redirectTo: recoveryRedirect(window.location.origin, '/game/game-1') });
});
it('shows request rate limit without claiming delivery', async () => {
  mock.resetPasswordForEmail.mockResolvedValue({ error: { status: 429 } });
  render(<MemoryRouter><ForgotPassword /></MemoryRouter>);
  fireEvent.change(screen.getByLabelText('Email'), { target: { value: 'player@example.com' } });
  fireEvent.click(screen.getByRole('button', { name: 'Send reset link' }));
  await screen.findByText('Too many requests. Please wait before trying again.'); expect(screen.queryByText(/If an account can receive/)).toBeNull();
});
it('blocks completion when shared storage cannot be written', async () => {
  const denied = vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => { throw new Error('blocked'); });
  expect(() => storeRecovery(marker())).toThrow('Browser storage is unavailable');
  resetView(); await screen.findByText(/Browser storage is unavailable/);
  expect(screen.queryByLabelText('New password')).toBeNull(); expect(mock.updateUser).not.toHaveBeenCalled();
  denied.mockRestore();
});
it('does not send duplicate recovery requests while pending', async () => {
  let resolve: (value: unknown) => void;
  mock.resetPasswordForEmail.mockReturnValue(new Promise(r => { resolve = r; }));
  render(<MemoryRouter><ForgotPassword /></MemoryRouter>);
  fireEvent.change(screen.getByLabelText('Email'), { target: { value: 'player@example.com' } });
  const form = screen.getByRole('button', { name: 'Send reset link' }).closest('form');
  fireEvent.submit(form); fireEvent.submit(form);
  expect(mock.resetPasswordForEmail).toHaveBeenCalledTimes(1);
  await act(async () => resolve({ error: null }));
  await screen.findByText(/If an account can receive/);
});
it('does not hide configuration errors as successful delivery', async () => {
  mock.resetPasswordForEmail.mockResolvedValue({ error: { status: 400, code: 'email_provider_disabled' } });
  render(<MemoryRouter><ForgotPassword /></MemoryRouter>);
  fireEvent.change(screen.getByLabelText('Email'), { target: { value: 'player@example.com' } });
  fireEvent.click(screen.getByRole('button', { name: 'Send reset link' }));
  await screen.findByText('Could not send the recovery email. Please try again.');
  expect(screen.queryByText(/If an account can receive/)).toBeNull();
});
