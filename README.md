# Together — family care coordination

[Open the published app](https://enquiries-eng.github.io/together-demo/).

## Published experience

- Today leads with the next visit or call, plans needing attention and latest recorded check-in.
- Assignment and completion have separate counts and labels.
- Plans whose time has passed say “Time passed — completion not recorded”; the app does not infer that a visit was missed.
- Daily and weekly routines have an explicit end date. Edit or remove one occurrence or remaining open repeats; completed history is preserved.
- Calendar export includes optional 15-, 30- or 60-minute reminder alarms. Only titles/times are exported. Import the file into a calendar app to receive its reminders; imported copies do not update automatically.
- Readable labels, stronger contrast and labelled completion controls with touch targets of at least 44px.
- Preferences and practical notes keep the relative's wishes visible.

## Sharing status

**The public app is still in local demo mode until Supabase is connected and configured.** It shows a clear notice. The private-sharing implementation is included: individual sign-in, private circles, single-use expiring invitations, access revocation, polling, and conflict-safe writes. See [setup and activation checks](supabase/SETUP.md).

Local demo data stays in that browser. Existing saved sample data is preserved. No account, card or banking details are needed to try the demo. No messages or invitations are sent automatically. Use fictional information while testing. This is a planning prototype, not a medical or emergency service.

## Development

GitHub Pages serves the root of `main` with `.nojekyll`. No production build is needed. All delivered assets, including the optional Supabase client, are self-hosted. `vendor/supabase.js` is a pinned, bundled official SDK; it is loaded only when sharing is configured.

Run `npm ci` then `npm test`. After updating the SDK dependency, run `npm run build:vendor` and commit the generated bundle and licence file. `tests/viewport.html` provides 320, 390, 768 and 1180px frames for browser layout checks.
