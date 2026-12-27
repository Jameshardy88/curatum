# Curatum

"I requested it, so where is it?" Curatum shows where each film and TV request has got to, says
why in plain English if it's stuck, and gives you a button to fix it.

It sits on top of Seerr, Prowlarr, Sonarr, Radarr, qBittorrent and Jellyfin. They keep doing the
work. If Curatum is switched off, they carry on as normal.

## Putting it on the NAS

GitHub builds the app each time the `main` branch changes, and the NAS downloads it.

1. **Let the NAS download it.** The app is private, so the NAS needs a GitHub sign-in. If you set up
   Forkcast that way, it's already done. If not: on GitHub go to **Settings, Developer settings,
   Personal access tokens, Tokens (classic)**, make one with only **read:packages** ticked, then add a
   registry in the NAS **Docker** app: address `ghcr.io`, your GitHub username, and that token as the
   password.
2. **Create the project.** In **Docker**, go to **Project**, then **Create**. Name it `curatum`, choose
   a folder, and paste in [`deploy/nas-compose.yml`](deploy/nas-compose.yml). Then deploy it.
3. **Open it** on a device with Tailscale: `http://<nas-name>:3001`
4. **Choose a password straight away.** Until you do, whoever opens Settings first can choose it.
5. **Connect each app** in Settings. It tells you where to find each key.

## Good to know

- Anyone on your Tailscale network can look. The password is only for Settings and the buttons.
- "Try another copy" deletes an unfinished download and blocks that copy. Only "Remove"
  can delete from your finished library, and it tells you what would go first.
- The keys are in the project's `data` folder. Don't share that folder, and never open Curatum to
  the internet.
- History starts from when you first run it.
- Forgotten the password? Stop the project, delete `curatum.db` (and any files starting with that
  name) from the `data` folder, and start again. You'll need to enter the keys again.

## Running it on a computer for development

Needs Node.js 22.18 or newer.

```
npm install
npm run fake     # pretend versions of all six apps, so you don't need a NAS
npm run dev
npm test
npm run check
npm run build && npm start   # http://localhost:3001
```

See [PLAN.md](PLAN.md) for what's built and what's next.
