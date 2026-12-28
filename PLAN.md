# Curatum plan

The name is Latin for "looked after".

## What it's for

One screen that answers "I requested it, so where is it?", with a button to fix it.

It sits on top of the apps already on the NAS. They keep doing the searching, downloading and
filing. If this app breaks or is switched off, everything else carries on as normal.

## Who it's for

The household, on phones, tablets and desktops. Runs on the home NAS, reached over Tailscale.

## Version 1: see it and nudge it (built)

### Tracking screen
- One card per film or TV request. A series opens up to show each episode.
- Each card shows five steps: Requested, Found, Downloaded, Imported, In Jellyfin.
- The step it's stuck on is highlighted, with the reason in plain English.
- Filters: Needs attention (shown first), On its way, Ready to watch.
- Titles added directly in Sonarr or Radarr show up too, not only requests.

### Plain English reasons

| What's happening | What the card says | Button offered |
|---|---|---|
| Request not approved yet | Waiting for approval | Open Seerr |
| Not released yet | Not out yet, due 14 March | None needed |
| Not being monitored | Nobody is looking for this one | Open Sonarr or Radarr |
| Nothing suitable found | No good copies found yet | Search again |
| Download stalled, first day | Not moving, as nobody is sharing this copy right now (under On its way) | Try another copy |
| Download stalled for a day | Nobody has been sharing this copy for a day | Try another copy |
| Contains an .exe | Fake file. Don't open it | Try another copy |
| Downloaded, can't be filed | Downloaded, but couldn't be moved into the library | Import |
| Filed, but not in Jellyfin | Ready, but Jellyfin hasn't noticed it | Rescan Jellyfin |
| Anything not recognised | The original message, word for word | Open the app |

### Buttons
- **Search again**: asks Sonarr or Radarr to look for a copy now.
- **Try another copy**: deletes this download, blocks it from being picked again, and searches for
  a different one. Always asks "are you sure?" first.
- **Import**: shows the file name and size, then moves it into the library when you confirm. Never
  replaces anything already there.
- **Accept lower quality**: also takes DVD, ordinary TV and 720p for one film or show, then searches
  again. Works by giving that title its own copy of its usual quality profile. Can be undone.
- **Remove**: takes a title out of every app: Seerr, Sonarr or Radarr, qBittorrent, the library and
  Jellyfin. Says exactly what would go before you confirm. Shows with some episodes ready also offer
  "Keep those, stop looking for the rest".
- **Rescan Jellyfin**: tells Jellyfin to look for new files.

### Health strip
- A tick or cross along the top for each app: Seerr, Prowlarr, Sonarr, Radarr, qBittorrent, Jellyfin.
- Warnings the apps raise themselves, such as a torrent site not responding.
- Free disk space.
- If one app is down, the rest of the screen still works and says what it can't check.

### Look
- Modelled on Seerr: dark slate, artwork behind each card, coloured labels, menu along the bottom on
  phones and down the side on bigger screens. Each title has its own page.

### Notifications
- Each phone turns them on for itself in Settings, and picks "ready to watch", "stuck for a while" or both.
- Stuck means an hour for things only a person can fix, and a day for things that may sort themselves out.
- One message per title. More than three titles at once become a single message.
- Sent through the browser's own delivery service, scrambled so only the phone can read them.

## Version 2: choose it here too

- Search for a film or show and request it, through Seerr.
- "Show me the copies": see every copy found, why any were rejected, and pick one by hand.
- Music, through Lidarr. There is no music library in Jellyfin, so tracking stops at Imported.

## Not planned: fix itself

- decluttarr already runs alongside and replaces stalled downloads and ones that never start. Two apps
  deleting downloads would get in each other's way, so Curatum gives it a day before raising the alarm.

## Safety

- Only Remove can delete from the finished library, and only after saying how many films or episodes
  would go. Everything else only removes downloads that haven't been filed.
- Keys for each app stay on the NAS and are never sent to the phone or saved in the code.
- Tailscale only. Never opened to the internet.
- One password for the buttons that change things, as this app can delete downloads. Viewing is open.

## How it's built

- Same setup as Forkcast: SvelteKit, SQLite and Docker, in its own separate project.
- Checks the apps about every 30 seconds while someone is looking, and every few minutes otherwise.
- The small database holds settings and a history of each title's steps. The apps stay the source of truth.
- Reaches the other apps at 172.17.0.1, which stays the same if the NAS changes network.

| App | Port | Used for |
|---|---|---|
| Seerr | 5055 | Requests and approvals |
| Prowlarr | 9696 | Torrent site health |
| Sonarr | 8989 | TV: searches, queue, history, filing |
| Radarr | 7878 | Films: searches, queue, history, filing |
| qBittorrent | 44467 | Speed, progress, number of people sharing |
| Jellyfin | 8096 | Is it ready to watch? Rescan |

How one title is followed: Seerr, Sonarr, Radarr and Jellyfin share the same film and TV ID numbers.
Sonarr and Radarr also record each download's ID, which matches it to qBittorrent.

## Build order

1. Connect to all six apps and show the health strip. Proves the connections work.
2. Follow one title through every step. The riskiest part, so it comes early.
3. Tracking screen and plain English reasons, using made-up examples for testing.
4. The three buttons.
5. Install on the NAS and compare against real stuck downloads.

Version 1 is done when any stuck title shows the right reason without opening another app.

## Decided

- Everyone sees every request.
- One shared password covers Settings and the buttons. Looking doesn't need it.
