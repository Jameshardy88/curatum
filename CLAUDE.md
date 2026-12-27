# Curatum

Tracks film and TV requests through Seerr, Prowlarr, Sonarr, Radarr, qBittorrent and Jellyfin.
SvelteKit 3 (Svelte 5 runes) + better-sqlite3, adapter-node, Docker on a home NAS over Tailscale.
See PLAN.md for features and README.md for setup.

## Commands

- `npm run dev`, `npm test`, `npm run check`, `npm run build`, `npm start`
- `npm run fake` starts pretend versions of all six apps for local testing

Run `npm test` and `npm run check` before committing.

## Layout

- `src/lib/tracker.ts` works out each title's state and the wording. Pure functions, no network or database.
- `src/lib/quality.ts` accepting lower quality for one title. Pure functions.
- `src/lib/raw.ts` the parts of each app's replies that are used. `src/lib/types.ts` shared shapes.
- `src/lib/view.ts` trims the snapshot down for the screen, and makes links that work on phones.
- `src/lib/press.svelte.ts` shared by every button: shows the reply as a pop-up message and refreshes.
- `src/routes/+page.svelte` the list, `src/routes/title/[key]` one title's page. The look follows Seerr.
- `src/lib/server/apps.ts` talks to each app. `snapshot.ts` collects everything. `actions.ts` the buttons.
- `src/lib/news.ts` decides what's worth a notification (pure). `src/lib/server/push.ts` sends them. `static/sw.js` shows them.
- `src/lib/server/db.ts` SQLite settings and history. `auth.ts` the shared password.
- `tests/fake-apps.ts` the pretend apps. `tests/apps.test.ts` runs the real server code against them.

## Rules

- Only `removeTitle` may delete from the finished library, and only the number of files the person agreed to.
  Everything else only deletes unfinished queue entries, after checking the live queue.
- Never send keys to the browser, log them, or put them in error messages. Run app messages through `hideKeys`.
- Every action that changes something checks `isSignedIn`.
- One app being down must not break the rest. Unknown is not the same as stuck.
- `State.step` counts finished steps, so the step it's stuck on is the next one.
- Database changes: add to the end of `migrations` in `db.ts`. Never edit one that has shipped.
- Imports from `src/lib` use `#lib/...` with the file extension.
- Copy is plain, friendly British English. No em dashes anywhere. The users are not technical.
