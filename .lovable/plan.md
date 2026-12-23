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
5. End recovery with `signOut({ scope: 'global' })` after a successful password reset, and `signOut({ scope: 'local' })` on cancellation, detected abandonment, or expiry. Local scope ends the current auth session, including other tabs sharing it, without deliberately signing out other devices. Await sign-out before navigation or removing the shared marker. If sign-out fails, retain recovery tracking and keep ordinary content gated with a retry option. If the password update already succeeded, clearly say “Your password was updated; sign-out still needs to finish,” hide the password form, and retry only global sign-out—not the password update. Record this cleanup-only state separately from the user-ID/expiry recovery marker, without tokens or passwords, so other tabs and reloads also suppress the password form. Remove both records only after confirmed cleanup. Do not claim already-issued access tokens are immediately revoked.
6. Track recovery across tabs and browser restarts with a short-lived `localStorage` marker containing only the verified user ID and expiry, never tokens. Write it after recognized recovery initiation and identity validation; recheck identity and expiry on reload. Use a 15-minute client recovery window, independent of server link lifetime. Observe storage and auth changes in every tab, with a same-tab notification mechanism. Establish the recovery gate before exposing session-dependent pages, including around incoming recovery callbacks.
   - Any tab visiting `/reset-password` may resume if the shared recovery marker is unexpired and its user ID matches the user returned by `getUser()`. This is the definition of a validated recovery view after reload or browser restart; no original-tab proof is required. If the separate completion record exists, resume sign-out cleanup only, never the password form. Without a matching valid marker or newly validated recovery callback, an ordinary signed-in session alone cannot unlock the form. The marker is coordination state, not authentication proof.
   - Tabs without a validated recovery view stay gated. Offer a path back to recovery or explicit cancellation rather than silently treating a second tab as abandonment and ending an active reset in another tab.
   - A marker with only user ID and expiry cannot distinguish a closed reset tab from an active one. After reopening the browser, keep the site gated until recovery is resumed, explicitly cancelled, or expires. Do not promise immediate logout at tab closure.
   - For detected abandonment or expiry, sign out before clearing the marker. On user mismatch, do not transfer recovery permission to the new user; stop the flow and reconcile the stale marker without signing out an unrelated account. Clear safely after confirmed sign-out or successful reset cleanup.
   - If shared storage is unavailable, do not silently fall back to a supposedly cross-tab-safe marker. Explain the limitation and fail closed for recovery completion until reliable tracking is available.
7. Keep the existing game-return intention in the originating tab. When requesting the recovery email, optionally carry only a validated `/game/:id` path in the recovery redirect query, then restore that intention in the receiving tab after recovery. This carries the game destination only if the recovery link itself completes. Do not use shared browser storage for game destinations. If no destination is supplied, return to ordinary sign-in. Code-exchange (PKCE) links may require the original browser’s verifier and fail in another browser or device; explain that limitation and offer a fresh request from the receiving browser. Do not promise cross-device recovery or destination restoration.
8. Keep recovery pages accessible while legal acceptance is outstanding. Resume the existing mandatory acceptance flow on ordinary app pages; do not record acceptance automatically.

## Technical details
- Use the existing Lovable Cloud client; no new tables, profiles, providers, or secrets are needed.
- Check current email sign-in status first. If already enabled, skip the enable-email-auth action. If disabled, use that action only to enable email sign-in; it leaves email confirmation, signup restrictions, anonymous access, and social-provider settings unchanged. Do not alter other auth settings.
- Check email sending and allowed recovery redirects. Built-in authentication emails can use the default Lovable sender; no custom domain or template scaffold is required for this request. If a redirect adjustment is needed, explain the exact entry the user must add in More → Users → Settings → Advanced; there is no agent action for editing that list.
- Request recovery with `resetPasswordForEmail` and a redirect built from `window.location.origin + '/reset-password'`, appending an optional validated game-return query. Reject external, protocol-relative, malformed, and non-game destinations.
- Register recovery event handling early, inspect `type=recovery` in the incoming hash, and accommodate the configured code-exchange flow if applicable. Revalidate the user with `getUser()` before trusting identity, without mistaking any ordinary session for recovery authorization.
- Change the password with `updateUser({ password })`; never send `current_password` for recovery. Handle server-side password rejection, including weak, leaked, or reused-password errors when enforced, with clear feedback and another attempt. Do not claim local validation guarantees acceptance.
- Recovery markers and page checks coordinate user experience; they are not security boundaries. Lovable Cloud validates sessions and applies its own password-change settings. Do not claim this flow prevents other authenticated clients from requesting password changes or universally revokes already-issued access tokens. Leave signed-in password-change policy outside this request.
- Scope legal-check exemptions to recovery only and prevent stale asynchronous checks from mounting a blocking dialog over the recovery page.
- Preserve generated configuration files and existing email/Google login behavior.

## Verification
- Add and run focused tests for password rules, confirmation mismatch, recovery authorization, failed requests, and successful reset behavior.
- Test the request form and reset page in desktop and small mobile browser views, including short screens, keyboard navigation, error messages, and button visibility.
- Exercise direct visits, expired/used/invalid links, normal sessions, duplicate submits, reloads before and after URL cleanup, marker expiry, mismatched user IDs, unavailable storage, cancellation, and navigation away.
- Test early recovery-event capture, sign-out scopes and failures, Back/Forward navigation, expiry, and returning after abandonment. Assert sign-out completes before marker removal and ordinary content stays gated during cleanup.
- Test two open tabs receiving shared auth changes, recovery in one while the other remains gated, marker propagation and cleanup, and closing/reopening the browser during recovery. Include recovery callback ordering and reload after token removal.
- Test server-rejected passwords and successful retries.
- Test password-update success followed by sign-out failure: show updated-password confirmation, hide the form, retain the gate, and retry only global sign-out. Repeat after reload and from another tab; assert no second password-update request occurs.
- Test resuming `/reset-password` from a different tab or browser restart with an unexpired matching marker, and rejection of expired, missing, or mismatched markers. Document browser-close, offline, and already-issued-token limitations.
- Test same-tab and new-tab game destinations; simulate code-exchange failure in another browser/device and verify the new-request fallback. Test malicious redirect rejection and missing-destination fallback.
- Verify existing legal acceptance still blocks ordinary pages, but does not obscure recovery.
- Smoke-test Sign In, Sign Up, Google entry, and saved game redirects without creating or editing real users for testing.
- Check the latest build result after the final changes. Real recovery-email delivery and a complete password change require a user-controlled test account and mailbox; report that limitation explicitly if unavailable.

## Scope
Only add password recovery and the narrowly required integration. Do not redesign authentication, change account data, repair unrelated findings, or publish automatically.
