# Add password recovery

## Confirmed current state
- The Sign In form has no “Forgot password?” option.
- No password-recovery request or `/reset-password` page exists in the source.
- Accounts already use profile data and support email/password and Google sign-in.
- The legal acceptance checker wraps every page, so recovery must be kept reachable without letting users bypass acceptance elsewhere.

## Implementation
1. Add a compact “Forgot password?” link to Sign In, opening an email request form with a clear return to sign-in option. Match the existing mobile layout and leave signup and Google sign-in unchanged.
2. Send a Lovable Cloud password-recovery email. Show neutral confirmation wording that does not reveal whether an account exists. Disable repeat submission while sending and handle delivery errors and limits clearly.
3. Add a public `/reset-password` page with new-password and confirmation fields. Require the existing signup password rules: at least eight characters, an uppercase letter, a number, and a special character. Require both entries to match.
4. Validate recovery state before allowing a password change. Show helpful expired, used, invalid, or missing-link states with a way to request another email. A normal signed-in session alone must not unlock the recovery form.
5. End the recovery session on success, cancellation, expiry, or navigation away without resetting. Await sign-out before controlled navigation. Add an early app-level guard so browser Back/Forward and later app entry do not expose ordinary pages while an abandoned recovery session remains. Treat tab closure and external navigation cleanup as best effort, not a guarantee of server-side token revocation.
6. Preserve valid recovery across reloads with a short-lived `sessionStorage` marker containing the verified user ID, recovery start time, and expiry. Create it only after a recognized recovery callback and validated identity; verify the ID and expiry again on reload. Clear it on success, sign-out, abandonment, expiry, or user change. Use a 15-minute client recovery window without claiming it changes the server’s link lifetime. Handle unavailable storage gracefully and do not store additional tokens.
7. Keep the existing game-return intention in the originating tab. When requesting the recovery email, optionally carry only a validated `/game/:id` path in the recovery redirect query, then restore that intention in the receiving tab after recovery. This can preserve a game destination across tabs or devices when the original request included it, without adding shared browser storage. If no destination is supplied, return to ordinary sign-in; do not promise cross-device restoration of browser-only state.
8. Keep recovery pages accessible while legal acceptance is outstanding. Resume the existing mandatory acceptance flow on ordinary app pages; do not record acceptance automatically.

## Technical details
- Use the existing Lovable Cloud client; no new tables, profiles, providers, or secrets are needed.
- Check current email sign-in status first. If already enabled, skip the enable-email-auth action. If disabled, use that action only to enable email sign-in; it leaves email confirmation, signup restrictions, anonymous access, and social-provider settings unchanged. Do not alter other auth settings.
- Check email sending and allowed recovery redirects. Built-in authentication emails can use the default Lovable sender; no custom domain or template scaffold is required for this request. If a redirect adjustment is needed, explain the exact entry the user must add in More → Users → Settings → Advanced; there is no agent action for editing that list.
- Request recovery with `resetPasswordForEmail` and a redirect built from `window.location.origin + '/reset-password'`, appending an optional validated game-return query. Reject external, protocol-relative, malformed, and non-game destinations.
- Register recovery event handling early, inspect `type=recovery` in the incoming hash, and accommodate the configured code-exchange flow if applicable. Revalidate the user with `getUser()` before trusting identity, without mistaking any ordinary session for recovery authorization.
- Change the password with `updateUser({ password })`; never send `current_password` for recovery.
- Recovery markers and page checks coordinate user experience; they are not security boundaries. Lovable Cloud validates sessions and applies its own password-change settings. Do not claim this flow prevents other authenticated clients from requesting password changes or universally revokes already-issued access tokens. Leave signed-in password-change policy outside this request.
- Scope legal-check exemptions to recovery only and prevent stale asynchronous checks from mounting a blocking dialog over the recovery page.
- Preserve generated configuration files and existing email/Google login behavior.

## Verification
- Add and run focused tests for password rules, confirmation mismatch, recovery authorization, failed requests, and successful reset behavior.
- Test the request form and reset page in desktop and small mobile browser views, including short screens, keyboard navigation, error messages, and button visibility.
- Exercise direct visits, expired/used/invalid links, normal sessions, duplicate submits, reloads before and after URL cleanup, marker expiry, mismatched user IDs, unavailable storage, cancellation, and navigation away.
- Test early recovery-event capture, sign-out failure handling, Back/Forward navigation, and returning after abandonment. Verify ordinary app content stays gated during cleanup; document the limits of closing a browser or going offline.
- Test same-tab, new-tab, and simulated cross-device game destinations, plus malicious redirect rejection and missing-destination fallback.
- Verify existing legal acceptance still blocks ordinary pages, but does not obscure recovery.
- Smoke-test Sign In, Sign Up, Google entry, and saved game redirects without creating or editing real users for testing.
- Check the latest build result after the final changes. Real recovery-email delivery and a complete password change require a user-controlled test account and mailbox; report that limitation explicitly if unavailable.

## Scope
Only add password recovery and the narrowly required integration. Do not redesign authentication, change account data, repair unrelated findings, or publish automatically.
