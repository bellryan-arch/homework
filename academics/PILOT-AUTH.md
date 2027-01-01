# Pilot authentication and pairing boundary

Source-only, isolated branch. The approved fictional demo remains unchanged. The new
module is not imported by that demo and does not create a project or send requests
unless an application explicitly supplies the isolated project's configuration and SDK.

- Invitation-only permanent parent email OTP (`shouldCreateUser:false`). The
  pilot operator must provision approved test identities and set the email
  template to issue a code, rather than a magic link. Verify the sender can
  deliver to the intended test identities; do not enable open signup.
- Parent session is memory-only; a reload requires sign-in again. A separately
  initialized child SDK uses a project-specific child-only storage key. The two
  routes must run in separate browser contexts; keys alone are not isolation.
- Parent operations recheck the verified identity, find/create its single family,
  read/create nickname-only child profiles, create immutable settings, issue
  one-time pair codes and revoke a device.
- Child pairing requires an anonymous Auth identity, a validly structured code,
  and CAPTCHA for new anonymous sign-in. It reads the server device mapping
  after redemption and wires the original deterministic progress adapter to
  that scope. A paired device cannot be redirected by issuing another code.
- Progress remains via the existing narrow session RPC and revision-aware
  adapter. No whole-profile snapshot, drawings or free-tool storage is sent.
- The caller must implement one-time code display/clearing, private parent and
  child screens, a CAPTCHA widget, offline/cache retention and logout handling,
  including a revoked device with no in-memory mapping after browser reload.
  The SDK wrapper is not itself a UI or security boundary. RLS is mandatory.

## Test
`node academics/tests/pilot-auth.cjs` exercises the integration boundary using a
mock SDK, not live Auth, Postgres or network. Also run `node academics/tests/smoke.cjs`
and `node academics/tests/cloud-adapter.cjs`.

## Connection gate
Create or select a **dedicated free synthetic-only Supabase project**. Never use
a production database. Apply the migration from academics-backend; run its
transactional authorization tests and actual unprivileged API tests. Configure
invited parent OTP, test delivery, anonymous Auth and CAPTCHA/rate limits.
Use only the project's HTTPS URL and publishable browser key. Never commit
database passwords, secret/service-role keys or operator credentials.
After connecting, build the actual private pilot UI and repeat the end-to-end
release gates from academics-backend/README.md. Real accounts, data and payment
remain disabled until separately authorized. No changes to production hosting.
