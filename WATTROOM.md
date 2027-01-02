# WattRoom

> Train together, not alone. WattRoom is collaborative indoor cycling: structured workouts, smart trainer control (FTMS), and crews that ride together with live metrics, voice, camera and a synced jukebox.

This file holds the decisions that hold today. Change one by editing it in the same PR as the code. The history of how each was reached is in git (`docs/decisions/` until 2026-11).

## What WattRoom is

Indoor training is boring alone. Zwift answers with a game world; WattRoom answers with presence. Your crew rides a session together while it talks in a voice channel: everyone on the session sees everyone's live watts and heart rate, you talk, you see each other, and the music plays in sync. On ride night WattRoom replaces both the trainer app and the voice app.

- A structured workout player with precise trainer control (ERG and SIM).
- Crews with chat channels, voice channels, and sessions that are the crew's own, in no channel.
- Roads: a rider's own route or a library climb, ridden in a 3D world in any mode.
- A hosted service at **wattroom.ch**, open source under **AGPL-3.0**, funded by donations only.

It is not a training plan generator, not an open world, and not a content treadmill. It has a handful of hand-written training plans; none is made up for a rider, and none changes itself.

## Stack and operations

- Go server (API, WebSocket, embedded SPA) + SvelteKit SPA + PostgreSQL + LiveKit, self-hosted.
- One Go instance. Live state lives in memory, one goroutine per voice channel and one per crew session, one coalesced message each per second. Postgres holds durable data only. Redis or NATS only when one instance measurably can't cope.
- Go: stdlib `net/http`, sqlc + pgx, goose migrations, coder/websocket, `log/slog`. No framework, no ORM.
- The WS protocol is JSON; Go structs are the source of truth and tygo generates the TypeScript.
- One VM with docker compose (app, Postgres, LiveKit, Caddy). Releases are CalVer tags; the VM converges on the newest tag and rolls back by image tag, never by restoring a dump.
- Prometheus `/metrics` and structured logs. No error-tracking SaaS, no product analytics.
- Chrome and Edge on desktop and Android are the training product. iOS gets the crew's channels with trainer features gated off. WattRoom installs as a web app. Its service worker handles push and notificationclick only, with no fetch handler and no cache, and it never reloads a page.
- A desktop shell (Electron) covers only what the browser can't reach. Its sign-in happens in the browser and the session is handed back. Its HUD mirrors the riding screen and floats only while WattRoom is behind.
- A gate that would need someone's hardware is met by published sources, a test and a simulation, and then it ships.

## Crews and people

- The crew is what persists: members, roles (owner, admin, member), one ban, the schedule, the streak, medals and history. Its invite is a link and a 6-character code.
- A free ride is the rider's own: its numbers stay on their screen, and their call shows only that they ride. A session drives only the riders who joined it. Ride together is a session with no workout: everyone rides their own free ride and sees each other's numbers.
- A session is the crew's own: any member starts one from the crew page, the now bar, a plan or a game, several can run at once, and joining one needs no voice channel. A plan names no voice channel. A call and a session run side by side: joining one never touches the other. A call shows who in it rides a session and which one, with Join, never their numbers. Its recap is every member's. A voice channel is a call and nothing else: no session opens in it, so its lounge stays its lounge.
- Everything is behind sign-in except the public pages, which are prerendered.
- One account holds a set of credentials: a ten-letter code mailed to its verified address, passkeys, Google, GitHub and Strava. No passwords. The first code for an address makes the account, so a guest needs nothing but an inbox. A verified address counts as a credential, and the last credential cannot be removed.
- Friends are mutual. Presence is a crew's to see: online now, or when a rider was last active, in five-minute steps, to the riders who share a channel with them and to their friends. Which voice channel they are in stays a friend's to see, or anyone's who may enter it.
- A status is a line the rider writes, shown wherever their name goes.
- A crew pins what it keeps needing. An announcement is a chat message a coach marked.
- The public crew directory shows a door, not a window.
- A session leaves one recap: who was there, and for how long.
- A crew shows sums and your own turnout. It has no default ladder.
- A rider's page shows what their crews already see.
- Notifications fire when nobody is looking, and answer back. Web Push is opt-in per kind (a direct message, a session you are going to, a call starting in your crew) and sends nothing while any of the rider's screens shows WattRoom. A push says who, what and where to tap, never a ride number. WattRoom mails an unconditional alarm class and one opt-in ride switch.
- In-app feedback files a GitHub issue.

## Riding

- One riding surface: the crew ride, the solo ride and the ramp test are the same screen.
- Riding is the whole screen: the world, or flat the horizon, fills the content edge to edge with the numbers over it, watts top left. The ride's controls live in the now bar, never on the ride.
- The horizon is the workout: a workout's graph (its blocks, your power, your heart rate) on a road too, over the world as the band along the bottom. A free ride's horizon is the Skyline. The road's grade speaks only where the trainer rides it.
- A ride belongs to the rider: one per device, owned by the app shell, ended only by End ride. Navigation never ends it.
- One rider, one voice: the first screen to join voice carries voice and camera, every other screen is a controller.
- A rider's phone is the remote of their ride wherever it started. A ride alone reaches it on the rider's own lane of the lobby socket, which carries nothing to anyone else.
- The phone remote runs the now bar's own controls, and draws only what works now: what the big screen shows, the crew, the workout's clock, and Easier and Harder under the thumb with the gear as the one big number. The bar's ⚑ stays on the bar. The remote fits the phone's screen and never scrolls.
- One sensor, one screen: the hub arbitrates which screen holds a trainer.
- The client owns the trainer and the workout. A network hiccup never drops a target. Trainer reconnect mid-interval is core, not polish.
- Trainers are FTMS behind the `Trainer` interface, with a simulator for development and CI. Control-point writes are serialized. ANT+ is out.
- FTP comes from manual entry, the ramp test (75 % of the best minute), or an auto-detect prompt that never changes it silently. FTP history is the ride-time record. A guessed number says it is a guess.
- Heart-rate zones anchor on LTHR. Training load uses Coggan math under trademark-safe names, and nudges, never gates.
- Virtual gears are a multiplier on the simulated road: no dip on a shift, no auto-shift, no Zwift protocol.
- A planned week comes from intervals.icu, pulled once; the token and the week are kept nowhere.
- A training plan is a few weeks of library workouts put on a rider's own days, one at a time. The app offers an easier ride on a tired day and never swaps one by itself.
- Sprint moments flip the trainer from ERG to SIM for the window, then back.
- Game modes are rule modules over the workout engine, all targets relative to FTP.
- A game picked on a ride alone runs on that ride, counted in like a workout. The hub keeps its score on the rider's own lane; no crew sees it.

## Roads and the world

- A ride may carry a road in any mode: free ride, workout, bunch ride, race or game. The road decides the grade or where a block ends.
- Riding a road together: one bunch position owned by the hub, paced by the plan, nobody removed, never ranked.
- The wind is shared: shelter computed by the hub, capped at 50 %, felt in SIM only.
- Races on a road are opt-in game modes on W/kg physics, with results per Category on the closing card only.
- Your own ghost: at most three recorded lines plus the pacer, only where your own watts move your dot.
- A time is yours when your own watts moved your dot. The road board is opt-in: unnamed times on library climbs, top 10 per Category over 90 days.
- Shared roads, not an open world. Live strangers appear only on open rides, which a crew hosts on library roads within a cap.
- A crew's season is a tour, never a league: stages, opt-in, no standings.
- The roadside paints, sounds and informs. It never touches a trainer, a position or a score.
- The world is keyed by place, never by the route file. A climb belongs to the map.
- Maps come from our own copy of OpenStreetMap, served from wattroom.ch.
- Your own route rides through what really stands along it, and is mapped on it, read from that copy and a survey's heights by our server. No map company is asked for it, and nobody, you included, is shown what stands round its two ends.
- A route keeps its place with care: sealed or not stored, cut per audience by the server.
- The rider is a figure that is dressed, never measured: a chosen build, height and skin tone, no face.
- Cosmetics are earned, never bought, traded, random or expiring.

## Music, voice and media

- Voice goes out full-band Opus. DeepFilterNet3 on the rider's machine takes the noise out, as much as the rider picks, and shows what it took; then a gate that sets itself from the room shuts the pauses. The browser's own noise suppression stays off, except on a phone, which runs neither of those. The echo canceller hears crew voices only, never music. Voice is processed, music never is.
- The jukebox is a synced YouTube queue. YouTube's terms bind the player: a tile of at least 200×200 px, always visible while it plays, nothing overlaid, no audio-only mode, no auto-advance while it is off screen.
- A YouTube playlist is one queue entry. A saved playlist is a saved queue. Uploaded MP3s join the crew's pool.
- Spotify is a link out, never an API integration.
- A soundboard clip is a file the channel fetches, not audio down the voice track.
- A voice channel between sessions is the lounge: a pixel space of who is in the call. It stays through a camera, a shared screen, a video and your own ride: a picture hangs on its wall, and only the rider leaves it, for the tiles, per device. A ride can look at it too: 3D, Flat, Map or Lounge. House radio is one tap away on its record player. It plays while nothing else is queued: a queued song takes the deck when the record on house radio ends, or at once on a skip, and house radio comes back when the queue is through.
- The server unfurls pasted links through a pinned-address fetch. The GIF picker (GIPHY) is proxied and posts a plain chat message.

## Data, privacy and competition

- Live metrics exist only inside a session while it runs. AV is never recorded. Rides are private by default.
- Heart rate is live in the session, never in a shared artifact. A shared ride carries numbers, never the rider's note.
- Channel events ride the tick and are never persisted.
- Nobody loses a ride: samples stream to the server and buffer in IndexedDB, or localStorage when IndexedDB fails, and the rider hears when neither keeps it. A ride the account has not confirmed stays on the device for 30 days and is sent again on its own until it lands. A ride the server loses comes back from the browser as a file.
- Rides export as .fit, upload to Strava, and reach Garmin by manual FIT import. Strava data never enters an LLM context.
- A rider's own uploads travel with their export. The calendar feed is addressed to the rider.
- Coaches reach a hand-rolled MCP endpoint, connected with a WattRoom sign-in (OAuth 2.1, WattRoom its own authorization server) or a personal token. One the rider lets plan also saves workouts to their shelf and plans sessions in their crews, through MCP only and the app's own handlers. The HTTP bearer path stays read-only and takes personal tokens alone.
- Stored credentials are sealed with a key from the environment.
- Competition is crew-scoped. Ranks use W/kg power PRs, execution score, consistency and climb times per Category, never raw watts.
- Level is XP and climbs forever: riding pays most, time in voice with the crew and achievements pay the rest, and a day in the lounge never pays what a ride does. Category is a fitness tier from the W/kg curve and moves both ways.
- Deleting a ride keeps its XP. An earned badge travels with the rider; progress stays home.
- Rides store summary columns plus 1 Hz samples as one compressed bytea in plain Postgres. Stats compute in-process when a ride completes.

## Open for the redesign

These were locked and are open again. A redesign may replace them; the rules above still bind it.

- The app frame: one left sidebar beside the content, with the people column on the right.
- The riding screen's layout: the slots, how they dock around the world, the bike computer paging slot 3, the desk sizes, the 3D/Flat/Map/Lounge switch row.
- The look: the synthwave identity and palette, how a theme is built, the world's light, ground and flat-colour style.
- Motion, except flash safety: at most one luminance flash per 10 s over 25 % of a 10° field (WCAG 2.3.1).

## Naming

- Name: WattRoom, at wattroom.ch. The vocabulary is crew, chat channel, voice channel, session and coach. Never "room".
- Type: Barlow for every word, headings too. Chakra Petch for the wordmark and for numbers that stand as data.
