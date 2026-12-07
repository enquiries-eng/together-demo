# Together - Family care demo

A phone-friendly prototype for families coordinating everyday care around an older relative.

## Features

- Today: visits, errands, check-ins, open requests and recent updates.
- The plan: weekly views, assignments, volunteering, completion and reopening.
- Updates: family and visit notes, with seen acknowledgements.
- Our circle: family availability, workload and the relative's preferences.
- Switch the demo person using the top-right avatar to try different views.

## What this demo does

The app starts with fictional sample records. Changes remain in each browser's local storage. It does not connect accounts, send messages, invitations or notifications, or sync between devices. No account, bank or card details are required. It is a planning prototype, not medical advice or an emergency service. Use sample information.

Moving from another site address starts a fresh browser workspace. Clearing browser storage removes saved entries. The original source and sample records are public; entries made while testing are not uploaded to this repository.

## GitHub Pages

This buildless app is served from the `main` branch and repository root. Its live address appears in Settings > Pages once publishing completes. Open that address in a phone browser; no GitHub account is required to use a public Pages site.

All assets are local and paths are relative. No build or package installation is needed. The `.nojekyll` file tells Pages to serve the static files directly.

## Check the workflows

With Node.js available, run `npm test`. The checks cover volunteering, completion and reopening, plan validation and editing, updates, storage and week navigation.
