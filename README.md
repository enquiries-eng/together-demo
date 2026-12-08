# Together — family care coordination

[Open the published app](https://enquiries-eng.github.io/together-demo/).

## Published experience

- Today leads with the plan list. Assignment, confirmation and completion totals are a quiet line under the heading. Completed plans, earlier plans and next/last check-ins collapse; empty reminder cards are omitted.
- A suggestion of an assignee is not a commitment. “I’m going” confirms; “Start” records progress; “Done” records completion. Taking an open plan assigns and confirms it in one action.
- “Need cover” releases the plan, clears its old confirmation and records who requested help. A helper takes and confirms it with “I can cover”. Only the assignee can confirm, start or release their plan. Anyone in the circle can record completion, with their own identity recorded.
- Plans show who last changed them and when. Changing a title, type, assignee, date, time or timing flexibility clears the previous confirmation. Editing notes alone keeps it. Existing history is never backdated.
- Practical notes and “How they are” notes can link to a specific plan. Completing a plan offers an optional short note without blocking the next action. Linked notes retain the plan title if it is later removed.
- Current requests stay visible on Today and Updates, and can be edited in one short form. Our circle keeps fuller preferences and visit information.
- Usual plans remember a weekday, time and suggested person, without creating a schedule or pre-confirming anyone. Daily/weekly repeats are also supported; each occurrence is confirmed separately. Completed history survives edits to remaining repeats.
- Plans may be time-sensitive or flexible within the day. Weekly coverage shows confirmed/done, awaiting confirmation and open plans, without per-person scores. An empty day means no recorded plans, not a judgement about how much support is needed.
- Large labelled actions and all seven days in the phone week view support quick use. No individual workload counts or public read-receipt lists.

### Reminders and delivery

In-app hints appear to the assignee from 30 minutes before the suggested time. A circle hint appears two hours after the scheduled time without completion (two hours after the end of the day for flexible plans). A cover request appears immediately. An unassigned plan with a recorded creation/release time is highlighted after 24 hours when it falls within the next seven days or earlier. Older saved records without a timestamp are not given an invented age.

**These are hints while Together is open, not push, email or SMS notifications.** Coordination actions add plan updates to the circle’s feed. In the published device-only demo, that feed also stays on the device; nobody else is notified.

Calendar export includes optional 15-, 30- or 60-minute alarms. Only plan titles/times are exported. Import the file into a calendar app to receive its reminders; imported copies do not update automatically.

## Sharing status

**The public app is still in local demo mode until Supabase is connected and configured.** It shows a clear notice. The private-sharing implementation is included: individual sign-in, private circles, single-use expiring invitations, access revocation, polling, and conflict-safe writes. See [setup and activation checks](supabase/SETUP.md).

Local demo data stays in that browser. Existing saved sample data is preserved. No account, card or banking details are needed to try the demo. No messages or invitations are sent automatically. Use fictional information while testing. This is a planning prototype, not a medical or emergency service.

## Development

GitHub Pages serves the root of `main` with `.nojekyll`. No production build is needed. All delivered assets, including the optional Supabase client, are self-hosted. `vendor/supabase.js` is a pinned, bundled official SDK; it is loaded only when sharing is configured.

Run `npm ci` then `npm test`. After updating the SDK dependency, run `npm run build:vendor` and commit the generated bundle and licence file. `tests/viewport.html` provides 320, 390, 768 and 1180px frames for browser layout checks.
