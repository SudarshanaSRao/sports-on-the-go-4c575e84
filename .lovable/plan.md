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
5. On success, clear recovery credentials from the address bar, end the recovery session, and return the user to sign-in. Keep the saved game-return intention for their subsequent login.
6. Keep recovery pages accessible while legal acceptance is outstanding. Resume the existing mandatory acceptance flow on ordinary app pages; do not record acceptance automatically.

## Technical details
- Use the existing Lovable Cloud client; no new tables, profiles, providers, or secrets are needed.
- Verify email/password sign-in is enabled using the idempotent enable-email-auth action during implementation. Check email sending and recovery redirect configuration before testing delivery; do not silently change confirmation or security settings.
- Request recovery with `resetPasswordForEmail(email, { redirectTo: window.location.origin + '/reset-password' })`.
- Register recovery event handling early, inspect `type=recovery` in the incoming hash, and accommodate the configured code-exchange flow if applicable. Revalidate the user with `getUser()` before trusting identity, without mistaking any ordinary session for recovery authorization.
- Change the password with `updateUser({ password })`; never send `current_password` for recovery.
- Scope legal-check exemptions to recovery only and prevent stale asynchronous checks from mounting a blocking dialog over the recovery page.
- Preserve generated configuration files and existing email/Google login behavior.

## Verification
- Add and run focused tests for password rules, confirmation mismatch, recovery authorization, failed requests, and successful reset behavior.
- Test the request form and reset page in desktop and small mobile browser views, including short screens, keyboard navigation, error messages, and button visibility.
- Exercise direct visits, expired/invalid links, normal sessions, duplicate submits, reloads, and existing legal acceptance behavior.
- Smoke-test Sign In, Sign Up, Google entry, and saved game redirects without creating or editing real users for testing.
- Check the latest build result after the final changes. Real recovery-email delivery and a complete password change require a user-controlled test account and mailbox; report that limitation explicitly if unavailable.

## Scope
Only add password recovery and the narrowly required integration. Do not redesign authentication, change account data, repair unrelated findings, or publish automatically.
