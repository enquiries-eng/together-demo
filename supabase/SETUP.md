# Enable private family circles

The published GitHub Pages app remains in demo mode while `config.js` has empty values. Nothing is uploaded from the sample circle. All sample changes continue using the existing browser storage key.

## Connection required

Connect the Supabase plugin to an owner-controlled project. Apply `migrations/202612070001_together.sql`, then `migrations/202612080001_coordination.sql`, in that order once each to a dedicated project; this creates new Together tables and RPC functions. Do not apply it to an unrelated existing schema or disable email confirmation to bypass delivery setup.

Configure Supabase Auth with the published app URL as Site URL and allowed redirect URL (`https://enquiries-eng.github.io/together-demo/`). Enable email/password sign-in and email confirmation. Configure a supported email sender/SMTP service before inviting external testers: the built-in development mail service has recipient and delivery limits. Password recovery uses the same allowed return URL.

Set only the project URL and public publishable key (or legacy anon key) in `config.js`. Never use a service-role key, secret key or database password. The public key is expected to be in the browser; access is enforced by the database, not secrecy of that key. Deploy this configuration only after the schema and Auth configuration are ready.

## Behaviour

- Creating a private circle starts with two names and no plans or updates. It never copies the local demo.
- An organiser adds a person, generates a single-use invitation code, and shares it privately themselves. No automatic invitations are sent.
- Codes expire after seven days, are stored as hashes, and are replaced when another code is generated for the same person.
- Each member signs in to a separate account. Identity switching is available only in the local demo.
- Every read and write verifies membership on the server. Direct table access is denied to anonymous and authenticated clients.
- Writes are atomic and use the current revision. Stale edits are rejected rather than silently overwriting another person's work.
- Reads refresh every 15 seconds while the app is visible and no dialog is being edited. Refresh is paused during editing so an old form cannot silently overwrite newer data.
- The organiser can remove access and revoke unused codes. Past records and assigned tasks are retained for continuity.
- Shared care records are held in memory, not copied into the demo's local storage. The official Auth client retains the sign-in session on that device.
- Confirmation, start, cover, completion and note authors are bound to the signed-in member on the server. Another member cannot confirm or release someone else’s plan. Changing a schedule or assignee clears confirmation; a note-only edit preserves it.
- Coordination changes add a plan-linked update to the private circle feed. Shared updates refresh while the app is open; no external message is sent.
- Assignee-first and later circle reminders are in-app hints only. Calendar-file alarms can be imported separately. There is no background push/email reminder service, and imported calendar entries do not stay in sync.
- Plan dates and times use the device's local time. Families using different time zones should confirm times explicitly; common circle time-zone handling is still needed before international use.

## Verification before enabling live use

`npm test` includes model and DOM workflows plus real PostgreSQL (PGlite) tests of anonymous access denial, circle isolation, invite expiry/replacement/reuse, revocation, server-bound identity, recurrence, confirmation/cover transitions, actor-bound plan notes, requests and stale-write rejection.

A real Supabase project must also pass a two-account, two-browser sign-up, confirmation, sign-in, recovery, invite/join, concurrent-edit, refresh and revocation check. These hosted Auth/email and cross-device checks cannot be completed before the project is connected. Enable only after those checks pass.
