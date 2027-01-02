# Changelog

All notable changes to WattRoom are recorded here.

The format is [Keep a Changelog 1.1.0](https://keepachangelog.com/en/1.1.0/).
Versions are [CalVer](https://calver.org/) `YYYY.0M.MICRO` — `2026.09.1`, then
`2026.09.2`, and MICRO back to 1 next month. The number tells you _when_ a
release is from; whether it breaks anything for you is what the headings below
are for, so read Changed and Removed rather than counting digits.

Entries are written by whoever did the work, in the PR that did it, as a file
in [`changelog.d/`](changelog.d/) — one per PR, so parallel work never collides
on this file. `make release` collates them into a dated section and deletes
them. Nothing here is generated from commit
subjects on purpose: a changelog is for the person deciding whether to upgrade,
not a second copy of `git log`.

## [Unreleased]

## [2027.01.13] - 2027-01-02

### Fixed

- Unplanning a ride from before yesterday now asks first, because that day can't be planned again. On a phone, your plan shows how well you hit each ride you did. (#4930)
- On your own route's real map, the road no longer jumps metres up or down where you turn from one street you already rode onto another. (#4928)

## [2027.01.12] - 2027-01-02

### Added

- Every sound in the app is new, played on real instruments: harp and strings for your ride, brass for sprints and medals, a kalimba when someone joins, soft clicks for your own buttons. Each event has its own sound now. You can hear whether the next block is harder or easier, and someone joining is announced once instead of twice. (#4925)

## [2027.01.11] - 2027-01-02

### Fixed

- When WattRoom updates while you are in a voice channel, the last minute now counts towards your voice time, and the last change to the lounge is kept. (#4923)

## [2027.01.10] - 2027-01-02

### Fixed

- The sounds of a ride are new, and all of them are real recordings. Outside you hear birds, brooks, rain, cows and church bells instead of a hum, and the countdown, climbs, sprints and gear shifts play softly on a marimba instead of beeping. (#4921)
- On your own route's real map, a street you ride more than once no longer sinks into the ground in places. Each time you come back to it, it is the same road at the same height. (#4920)

## [2027.01.9] - 2027-01-01

### Fixed

- Riding your own route looks and sounds better. An airport beside it is there, with its runway, planes and name. Rivers and streams lie where they belong, and every side street meets the road. The picture is sharp from edge to edge, with no blur and no dark corners. The ride's sounds are new: wind, water, rain and a few bells, much quieter and without the hiss, with their own "3D world" slider in the sound settings. Scouting a route is silent. (#4917)

## [2027.01.8] - 2027-01-01

### Added

- Scout a route: go along it in 3D or on the map with no trainer, cut out a wrong turn, even out a height that jumped, set a new start or finish, and save it as a new route. Your own route now lies on a real map with streets, houses, woods and water, on its page and while you ride. Picking a road for a free ride is one clear list. (#4915)

### Fixed

- On a route file that laps the same road three times or more, riders no longer end up on the grass on later laps. (#4914)

## [2027.01.7] - 2027-01-01

### Added

- Removing background noise now has Light, Standard and Strong, and you hear a change at once. The mic meter shows what your mic picks up next to what is left of it, and a line says whether it is working and how much quieter your room sounds to the crew. Riders who sit far from their mic or speak softly no longer come through almost muted: less of their voice is taken, and it is brought up to the level of everyone else's. (#4910)

## [2027.01.6] - 2027-01-01

### Added

- Ride a route you imported and you now ride through the real place: its houses, streets, rivers, lakes, woods and hills, in WattRoom's own look. Only you see it. Crewmates ride the same road through an invented country, and the kilometre around your start and finish stays invented for you too. It needs a map on the server (deploy/README.md, "The map"), which covers the area its operator chose. (#4908)

### Fixed

- Cows by the road look like cows now, in patched white, brown and Valais black, and some look up at you as you ride by. Trees no longer have a side cut off, and the animals outside the lounge window walk forwards. (#4907)
- The Sound and camera panel fits its window again. A headset with a long name used to push the speaker picker and the volume levels out of view. (#4906)

## [2027.01.5] - 2027-01-01

### Added

- Go away in the lounge and you now fall asleep in your seat under a blanket, with a thought bubble showing whether you are eating, showering or on a nature break. Before, you vanished and left a tiny mug. (#4904)

## [2027.01.4] - 2027-01-01

### Added

- The phone remote is redesigned: your gear or target in big figures over Easier and Harder, one switch for what the big screen shows, and only the controls that work right now. Quick taps all count, and a phone that was asleep reconnects by itself or tells you when your riding screen is not answering. (#4901)
- The Sound and camera panel is smaller: your mic and camera, and what you hear. Right-click (or hold) a rider to set how loud you hear them. For recent sounds, tap the caption that pops up when one plays. (#4900)
- The Plan page has eight training plans, from Back on the Bike to Raise Your FTP and Climb a Long Pass. Pick a start and your days, see each week fill as you ride, and move a ride when life gets in the way. Suggestions now look at how hard your last week was, and on a tired day an easier ride is offered in place of a hard one you had planned. (#4897)

### Fixed

- Reloading the page no longer takes you out of your voice channel or your session, whatever page you are on. If you were away you stay away, with the same reason, and your mic stays shut until you press I'm back. Sitting out the music survives a reload too. (#4902)
- Chalk at a roundabout lies on the road, not on the island's edge (#4898)

## [2027.01.3] - 2027-01-01

### Added

- Right-click (or hold) a rider anywhere, in the lounge, on their tile or in the sidebar, to set how loud you hear them or mute them just for you. Your mic also follows when you change your computer's default device mid-call. (#4895)
- The phone remote no longer has a Hold to talk button, and a controller's Push to Talk button does nothing. Your mic opens by itself when you speak; mute is how you stay quiet. (#4894)
- The library is sorted by focus and has 31 new workouts, among them a whole set about cadence. Open one to see every step in your own watts, or take it straight to a crew to ride now or plan for later. (#4893)
- The sound settings are now two plain questions: what the crew hears from you, and what you hear. Test your mic in Settings before you join a call, and turn any rider in the call up or down right from the Sound and camera panel. (#4892)

### Fixed

- Switching your mic, camera or speakers during a call now works without dropping you. The level meter, the automatic gate and the mic test show what the call really hears. Push-to-talk is gone: everyone talks by voice activation now. (#4891)
- On a wide screen, the buttons that appear when you point at a chat message now sit at the right edge of the row instead of in the middle of it. (#4890)

## [2027.01.2] - 2027-01-01

### Added

- Level up and WattRoom celebrates it: a card with your new level, titles from Neo to Legend, bronze, silver and gold rings, and hats and pets for your look. Time in the lounge now pays 1 XP a minute, 2 with company, up to 240 a day, with three new achievements. And your friends' levels show again in direct messages, chats and the crew's lists. (#4888)

## [2027.01.1] - 2027-01-01

### Fixed

- Buttons in a rounded bar, like Lounge, Tiles and TV, are now as round as the bar when you pick or point at them. (#4886)
- The name of the next block painted on the road stays readable on bends and where a climb starts or ends. Part of it no longer disappears under the asphalt. (#4885)
- On a route that comes back along a road it already used, riders and the paint on the road no longer float over the asphalt or sink into it where the two meet. (#4884)
- At a roundabout your trail and the zone ring under your wheels no longer disappear into the road, and the words painted there lie on the asphalt. (#4882)
- A heart, a word or an initial your crew chalks on a climb is drawn whole. Its uphill half no longer disappears under the road. (#4879)
- Riding a road in laps with your crew, everyone stays on the road from the second lap on, instead of sinking into the hill. Your trail and the words painted on the road lie on the asphalt in every bend. (#4877)
- "Carry on from km …" on a road's closing card and "Resume at km …" on a ride that was cut off now open the road where you stopped. Before, nothing happened when you tapped them. (#4874)

## [2026.12.18] - 2026-12-31

### Added

- Every ranked climb now ends under a KOM arch with a crowd and confetti, hairpins are drawn as smooth curves, tunnels have cut-stone portals, and the pass road's stones stand clear of the snow. (#4872)
- The world is alive: hot-air balloons hang over the valleys, kites circle above the road, and flocks of birds take off from the verge as you ride up to them. (#4866)
- The road shines in the rain and puddles stand in its ruts, and it no longer rains inside tunnels and galleries. Tunnels have a sign with their name and length, trees no longer hide road signs, and the moors have proper pools. (#4865)
- Tunnels hum and drip, rain is heard on the road, and the crowd at a finish or a summit grows louder as you come up to it. In a banked bend your zone ring lies on the road instead of sinking into it. (#4864)
- Rain and snow look like rain and snow now, with white trees and roofs when it snows. Tunnels glow in the light of their lamps, and trees, houses and churches keep their colours when you ride into the sun. (#4862)
- Rides without a route now reach Strava with speed and distance, worked out from your watts and weight. Rides on routes you imported get their real map too, without the first and last kilometre. Turn that off with "Show my route's map on Strava" in your profile. (#4857)
- Climbs read like real cols now: the sign at the foot draws the whole climb in its grades, and stones count down every kilometre to the top. Boards announce a finish, trees look fuller, and hillsides lost their hard purple triangles. (#4860)
- Finishes and climb tops in the 3D world are now worth the effort: a crowd lines the last metres, flags wave on the arch, there are chequers or KOM dots on the road, and as you ride through, confetti flies and the crowd roars. The arch's sign also stays sharp as you come up to it. (#4859)
- The workout library more than doubles, from 20 minutes to 3 hours. Every workout, yours too, shows how hard it is from Easy to Very hard, and you can filter by effort and by the week of a training plan. New heart rate workouts keep you in a heart zone and move the watts for you; set your threshold heart rate in your profile to get them. Any library workout can go straight onto a day of your plan, and after a ride you see how long you kept the cadence or heart rate it asked for. (#4856)
- The ride HUD now shows the cadence a block asks for and tells you when to spin faster or slower, the slope and the next 2 km on every road, and how long the next block is. (#4855)

### Fixed

- On a phone the small map says "Next 2 km" in full, and a kilometre at the edge of the road stays whole on every screen. Under "…", Camera and Photo now say in full why they wait: "Camera and Photo need 3D." (#4861)
- In the 3D world the road keeps one even colour through bends, trees have full crowns, and pass signs stand clear of the stones at the roadside. (#4858)
- A Points Race no longer pays the zone point to a rider who is not pedalling (#4854)

## [2026.12.17] - 2026-12-31

### Added

- The ride has a new look. Every ride shows your speed in km/h, and a ride on a road shows the distance and a small map with you on it; tap it for the full map. Your watts paint the workout in front of the mountains, and the HUD window counts down your interval, with speed and the map. (#4848)

### Fixed

- The lounge celebrates a new 1'000 km plate once on each screen, no longer every time you open it. And a short network drop no longer swaps your crew's furniture for the default one. (#4849)
- On a phone, "Move…" on your crew's Schedule brings the day and time into view, and a long workout name takes a second line instead of being cut off. (#4847)

## [2026.12.16] - 2026-12-30

### Fixed

- Switching between Lounge and Tiles, or from page to page, no longer moves the buttons you are about to press. Initials and codes sit in the middle of their boxes, and an announcement in the lounge is readable. (#4843)
- A short ride is no longer refused when you skipped blocks and ended more than six hours into a long workout. (#4844)
- A ride where you changed workouts is no longer refused when the workouts together have more than 200 blocks. The blocks past the 200th are saved without a score. (#4841)
- While you ride alone, Home and the trainer icon in the sidebar show your trainer as connected. They used to say "No trainer paired" next to your live watts, and "Pair it" led to a page that could not pair one. (#4840)
- The ramp test works again if your FTP is under about 150 W. It used to end by itself right after the warm-up, with "Not enough to measure". Start is now on screen without scrolling, the count-in shows the watts your warm-up really begins with, and on a phone nothing covers the result. (#4839)
- In Watt Golf, a rider who joins late gets the strokes for the holes they missed, so the last to join no longer wins. (#4838)

## [2026.12.15] - 2026-12-30

### Fixed

- In a game you ride alone, the game now pauses with your ride when the trainer drops out, and goes on where it stopped once you ride again. Before, it kept playing at your last watts. (#4835)
- A route file with several tracks no longer mixes their heights, asks before it rides a track without heights flat, and has a "Choose another track" button. (#4836)
- Ride a workout alone and lose your trainer, and the workout now pauses until it is back. It goes on where it stopped, where it used to run on without recording you. (#4834)
- Riding alone on a road, your ride now keeps its full time and distance even when your trainer reports unevenly over Bluetooth, and your rider no longer slows down and catches up again. (#4833)
- On a Mac, a trainer that lost power or Bluetooth for a few minutes mid-ride left "Pair again" stuck on "Pairing…" until you reloaded. Now the ride tells you the trainer is lost, and pairing it again carries the ride on. After your own workout in a voice channel, the trainer stays connected for the next ride instead of standing on "Reconnecting". (#4832)
- Pairing the same trainer again during a ride keeps its connection, where it used to be cut once more and set to 0 W. A trainer or sensor that does not answer while reconnecting is given up after 20 seconds and tried again, where WattRoom could wait on it for the rest of the ride. (#4783)
- When your trainer misses a target or a grade, WattRoom now sends it again. When the trainer drops WattRoom's control, WattRoom asks for it back and sends your target or grade again. Riding a road alone, your grade returns as soon as the trainer reconnects. (#4774)
- Building a workout on a phone or tablet is easier: tap a step and its settings open right under it, and a deleted step comes back with one tap on Undo. (#4830)

## [2026.12.14] - 2026-12-29

### Added

- WattRoom has a new look on every page: calmer colours, larger headings, far less text, and nothing cut off on a phone. Chat is rebuilt: pictures and link cards no longer make the messages jump, a message that did not go out stays there with "Try again", and a half-written one is still there when you come back. A crew's planned session can be started from the crew's home page once it is due. (#4820)
- You can import .mrc workout files, beside .zwo and .erg. (#4819)
- Home, Rides and each ride's page have a new look. Today's ride leads Home with its workout as a picture, Rides is sorted by week, and a ride's page opens with how much of it was on target and a large graph. On a phone, Export .fit is now under "…". Form and your weekly time are on Rides, XP on your rider page. (#4812)
- Pages are calmer. Each has one clear main button, and rarely used actions like Move, Rename, Delete and Leave are behind a "…" button. Your answer to a planned session shows as ticked, tap the lock on a ride to share it, and "Start or join a crew" is in the crew switcher at the top left. On a phone, the plan in the lounge no longer hides under the view switch. (#4809)

### Fixed

- The arcade no longer calls a worse run "New best" after one it could not save (#4828)
- A full playlist has room again once you delete some of its tracks from Music (#4827)
- When two riders save a track to the same crew playlist at the same moment, both tracks get in. One of them used to be refused. (#4825)
- In a voice channel, the phone remote no longer misses a pause or a new button such as End ride. Its own message could make it miss what your riding screen answered. (#4824)
- Riding free in a voice channel, your phone now offers "Use as your remote", and the remote has End ride. (#4821)
- In Settings, your sign-ins, passkeys and "Sign out everywhere else" are together in one box, apart from your name and FTP. (#4818)
- The phone remote says when it has lost its connection and holds its buttons, so a press is never lost or late. It catches up with your ride once it is back, without you opening it again. (#4817)
- When someone in your crew starts a session, you get a notice, and Home offers to join it. It leaves your screen as soon as it ends. (#4815)
- "Find a crew" marks the crews you're already in, shows long names in full, and a crew you open there has a way back to the list (#4814)
- Pressing "…" a second time closes its menu, a friend's menu no longer offers "Add friend", and a planned session's link opens on that session (#4811)
- The crew's Workouts page shows "Plan it again" only on workouts you can plan, instead of a greyed-out button on every other card, and has a way back to the Schedule. (#4810)
- When a call starts in your crew, the notification reaches every phone and computer you switched it on for, not only one of them. A call you saw because WattRoom was open no longer keeps the next one quiet for half an hour. (#4808)
- An imported .erg keeps a long block as one block instead of one a minute, and drops the ".erg" from its name. The import now also says when a file's on-screen messages, or the cadence on a warm-up or ramp, were left out. (#4807)
- On a phone or tablet, the volume sliders and folded rows under Settings → Devices are big enough for a thumb, and device names are no longer cut off on a tablet. On a computer the five sensors sit in one row. (#4806)
- Paste a crew's invite link into the "join with a code" box and it works; a code with spaces or dashes does too. A saved ride photo is named after the day you rode, also late in the evening. (#4804)
- Crew settings say what each box does, and picking an icon works with the arrow keys (#4803)
- A road ridden in laps, or out and back, shows its whole distance on the ride's picture and the closing card (#4802)
- A weight like 72.5 kg is saved, rounded, instead of refused (#4801)
- Members fits a phone again, with names in full and session cards that are not cut off (#4800)
- An arcade score that could not be saved says so, and one tap saves it again (#4797)
- A race no longer carries an empty graph under your numbers, a game on the TV draws your power, and the team-car radio no longer calls "km 0. Race on." again when you reload mid-race. After a dropped connection it names the last distance you passed, not the first. (#4798)
- A Töggeli challenge goes away once it lapses, and the table is free again after your connection drops (#4795)
- On a phone, your music library shows each track's full title instead of its first few letters. When you add several MP3s at once, the ones that could not be added are listed with the reason. (#4794)

## [2026.12.13] - 2026-12-28

### Added

- In a workout, the last three seconds before a clearly harder block now tick 3-2-1, and the block's clock beats with them, so you can bring your legs up before the load lands. It works riding alone and in a session, and stays quiet before easier blocks and after blocks shorter than 20 seconds. (#4786)
- When you plan a crew session you are counted in at once, also when your AI coach plans it for you, so the crew sees your name on it. Only offering the time? Tap I'm out. (#4785)
- Workouts and the session picker have a time beside the search: up to 45 min, 1 h or 90 min. The lists then show only what fits, and on Workouts the curated one that fills your time best comes first. (#4781)
- Once you have ridden what you planned for today, Home says so with its minutes and execution and opens the ride, instead of offering it again. This week now also shows the rides of your own plan beside your crews' sessions. (#4779)
- Open a past workout and its graph shows the blocks you were asked to ride under the power you rode, with your heart rate as a thin line and the minutes along the bottom. Average and highest heart rate and average cadence are there as numbers too. Rides saved before WattRoom kept their blocks show power and heart rate only. (#4776)
- Skipped a block by accident on a ride alone? An Undo now stands on the riding screen for 8 seconds, big enough to hit from the bike, whether you skipped there or on your phone. It takes you back to the second you left. (#4782)
- The ramp test now has the riding screen every ride has: big watts, target, "Step 3 of 25" with the time left and your cadence across the top, the whole staircase in view, and I'm done apart from the other buttons. A step also names the zone it is really in, where it always said "Active recovery". (#4784)

### Fixed

- A conversation with a friend showed only its newest 200 messages; "Earlier messages" now brings in the rest. (#4791)
- When a coach plans a block of days and the connection drops partway, none of it stays on your plan. A refused route ride no longer leaves a workout on your shelf, and a coach reads a route ride as "Route ride" even after you delete the route. (#4770)
- A crew chat showed only its newest 100 messages; "Earlier messages" now brings in the rest. A temporary message put up as the announcement comes down when its timer runs out, and links that end in a bracket open the right page. (#4766)
- Undo on a deleted playlist no longer stops at the first track it cannot restore, and says what is missing. A playlist that cannot be loaded says so instead of looking empty, and removing a track from a full playlist makes room for another. (#4760)
- On an Android phone the in-app notifications you turned on never appeared. Now they do, and a tap opens the right page. If your browser cannot show them, WattRoom says so and what to do, where it used to say "On" and "Sent". (#4787)
- Pressing play again, jumping or starting a YouTube song over no longer reloads the video for the whole crew, and when two riders skip the same song, only that song goes. "That was quick" no longer appears at the end of a song when you pressed nothing. (#4777)
- Picking "System default" moves the call back to your normal speakers. On an iPhone, the crew's voices are asked to play again after a phone call interrupts them. A short connection drop no longer turns "Showering" into plain Away. (#4772)
- Planning a crew session for another day now starts at your crew's usual time, or 19:00, instead of the hour it is now, and a time you typed stays when you change the day. Once planned, WattRoom confirms the time and shows the session on the Schedule. On a phone, the day, the time and Plan it stay in view below the workout. (#4780)
- A page you open starts at its top instead of partway down where you had left the last one, and Back, Forward and a reload return you to the place you were at. Page Up, Page Down, Home and End scroll a page as soon as it opens, without a click into it first. (#4775)
- Opening Rides from a link to an older ride, or to one that is gone, no longer freezes the tab, and neither does tapping an older dot on a chart while rides are still loading. "Load older rides" no longer takes you back up to the ride you came for. (#4788)
- On a ramp test, a stray tap on your phone can no longer pause the test or skip a step. The phone's TV button works there, and End stops the test into its cool-down with a second tap. (#4778)
- While you ride a workout, the target has its own number beside your watts. "Paused" and "Trainer reconnecting" are readable from the bike with a big button, and on a phone three-digit watts no longer run into the interval clock. Time now shows how long you rode, also after a skip. (#4773)
- A single impossible reading, such as 4,000 W or a negative watt from a power meter, no longer stops a ride from saving, and a cadence sensor that restarts no longer shows 250 rpm. (#4771)
- On a phone a ride's buttons line up, and its numbers no longer break over two lines (#4769)
- Adding YouTube music recovers from a bad connection: a track whose title could not be read asks again the next time you add it, and a playlist can be read again without reloading the page. (#4768)
- On a phone, the ride button on Home has the full width and the place to ride sits under it. Recent rides say "Fri 18 Dec" and "1 h 11", like the Rides page. (#4765)
- The workout editor saves a workout that rides a road, one tap or two on Save makes one workout, Undo after loading another workout edits yours again, and a sprint can be dragged longer on the graph. (#4763)
- On a tablet the numbers on a rider's page no longer run out of their tiles, and on a phone the page is shorter. Shared rides show the weekday instead of a bare date. (#4761)
- An .erg file with lap markers imports, and one in % of FTP no longer comes in as watts (#4759)
- Rides shows more rides on a phone, with the weekday, and says what the percentage is (#4758)
- A message you were still writing no longer follows you to the next friend you open, pressing Enter twice while a picture uploads sends it once, and the unread dot goes away when you come back to an open conversation. (#4757)
- If your connection drops just as a crew session ends, the seconds you rode offline now always make it into your saved ride, even while the server is still saving it. (#4756)
- Searching for a workout finds "vo2", "2x20" or "sweetspot" as you type them, on the Workouts page and when you start a session. The results come right under the search field, and on a wider screen each workout card is a line shorter. (#4755)
- In the Americas, an evening import from intervals.icu now brings today's workout too. Sessions near a clock change keep their time when you move them or plan the next leg, and a downloaded ride carries the day you rode it. (#4754)
- When you save the queue as a playlist and the connection drops, it now says so instead of calling the missing songs somebody else's music. (#4753)
- While you ride a crew session, the bar's "Back to ride" is there on every page and opens the session; it used to drop you on Home. On the start line and in the count-in, Leave and Cancel no longer crowd the buttons that get you riding. (#4752)
- If you reload during a crew session, the summary at the end shows your whole ride. It used to show only the part after the reload, or nothing when that was under a minute. (#4751)
- Undoing a skip no longer throws riders with the Music panel open onto the error page when the next song had already moved on by itself. (#4750)
- Home's Form tile says what your number means ("building nicely") instead of a code word, a recent ride older than a week shows its date, and on a phone the ride's name has a line of its own. (#4749)
- On an upright tablet your ride's time and gear no longer run off the screen, and the Pair trainer card in a voice channel has room around its text. (#4748)
- When a friend you share no crew with joins or leaves a crew session, your friends list now shows it straight away, as it does for a voice channel. It used to keep the old line until something else refreshed the list. (#4747)
- In a crew that is listed in the directory, starting a session on one of your own routes now asks whether to share the route with the crew, and a yes starts it. It used to stop at "Anyone who joins will see this route." with nothing to press. (#4744)
- On a phone, the filters on Routes now take three lines, so the first roads show without scrolling. When no route fits your filters, one button clears them. (#4745)
- On a phone or tablet, the friends list shows where a friend is under their name, so the name is no longer cut to two letters. A friend code that doesn't work marks its field until you change it, and an empty list has a button that copies your code. (#4742)
- "Skip this one for me" on house radio lets you back in when the next record starts. (#4741)
- Undoing a skip no longer puts house radio before a queued song (#4740)
- When a library song is deleted while it plays, only that song is skipped, not the next one as well. (#4739)
- Videos and library songs from your voice channel keep playing when you open a crew session, and the Music panel controls them from there. In TV mode the video no longer covers the title and the Exit button. (#4738)
- Skipping a library song just for yourself now lets you back in on the next one, and the song stays skipped when someone else winds or pauses it. (#4733)

## [2026.12.12] - 2026-12-27

### Fixed

- The sign-in code in your email is now ten letters and works for half an hour, in any browser. Asking for another one keeps the ones you already have, and reloading the page brings you back to the code.

## [2026.12.11] - 2026-12-20

### Added

- The lounge feels alive: people sit into the sofa, cross their legs on cushions, breathe, blink, look at whoever is talking, and squat down onto their cushion. Clicking a trainer in the lounge no longer starts a ride; use the Ride button. (#4729)
- The lounge arcade has three new one-button games: hop the potholes on a farm road in Bunny hop, pump five tyres to the right pressure in Pump, and pedal on the beat in Cadence. Every game now calls out each hit and miss, shows a proper end card and draws crisp pixels on a phone, and the last tap of a run no longer starts a new one. (#4730)
- The look editor is new: you see yourself in every choice, and there are hats, jersey patterns, shorts and skirts, new hair, glasses and pets, plus eight ready outfits. Your look shows in the lounge and on the road. (#4728)

### Fixed

- The phone remote always shows Resume once your ride is paused, even when you pause right after another tap. (#4731)

## [2026.12.10] - 2026-12-19

### Added

- You can unfold every voice channel in the sidebar at once and see who is in which. Who left shows only while fewer than three riders are in, and is marked so it never looks like someone still there. (#4726)

## [2026.12.9] - 2026-12-18

### Fixed

- A confirmed email address now counts as a way into your account, since a code sent to it signs you in. You can remove your last passkey or sign-in provider while it is there, and you cannot remove the address while it is the only way in. The old recovery link is gone; old links to it open sign-in. (#4724)

## [2026.12.8] - 2026-12-18

### Added

- The jukebox's add box now finds songs in the library of everyone in the voice channel, not only your own. A queued song has a Play next button, a skip can be undone, and you see who paused or skipped. On a phone the playing song is a line above the bar that opens the jukebox. The jukebox names the house radio record that plays and can skip to the next one, and the lounge's Radio panel can stop house radio. (#4720)
- Plan is a row in the sidebar under You: the week you planned for yourself, one press away. (#4721)
- Queue a song while house radio plays and it starts when the record on house radio ends, or at once on a skip. House radio comes back by itself when the queue is through, and its switch in the jukebox takes it off for good. (#4717)

### Fixed

- On an iPhone or iPad the music fader now changes how loud house radio and uploaded tracks play, and sliding it to zero and back no longer starts the music twice. A YouTube video's loudness is still the phone's own volume there; the fader at zero silences it. (#4719)
- House radio's styles now play what their names say: records that sat in the wrong style moved or left, a distorted one is gone, and 90 new chiptune, ambient and synthwave records came in. (#4718)

## [2026.12.7] - 2026-12-18

### Fixed

- In the jukebox, moving a song, saving it to a playlist and Undo no longer close the panel, and Move up and Move down work again. House radio is queued once however often it is switched on, the Radio panel says when it is waiting behind a song, and the jukebox says a song queued behind house radio needs a skip. (#4715)

## [2026.12.6] - 2026-12-18

### Added

- In the lounge, house radio and the room's mood no longer change each other. Moods now look like their names: a sunny afternoon is bright, a rainy night dark, and Neon night glows violet and teal. A new dock holds the radio and the room's mood, weather and lights, and whatever you point at is marked and says what a click does. (#4702)

## [2026.12.5] - 2026-12-06

### Added

- House radio's styles now play real music: lofi, 8-bit, ambient, synthwave and acoustic crates from four artists, about nine hours in all, all at the same volume, with the generated station still there as Synth. The Arcade and other lamp-off moods in the lounge look dark and cozy instead of grey. (#4699)

### Fixed

- The lounge no longer chimes when a visitor passes the window or the cuckoo strikes the hour. Only what a rider does makes a sound. (#4698)

## [2026.12.4] - 2026-12-04

### Added

- Settings > Notifications has three new switches: a direct message or a poke, a session you're going to (10 minutes before), and someone in your crew starting a call. They reach your phone or computer while WattRoom is closed, never while any of your screens shows it, and say who and where, never your numbers. On an iPhone, add WattRoom to your home screen first. (#4696)

## [2026.12.3] - 2026-12-04

### Added

- The phone remote now vibrates with every press on Android. Installed, WattRoom's icon shows your unread count, and the crew's music appears on your lock screen: pause there stops it for you alone. (#4694)
- On a phone, Settings · Devices offers to put WattRoom on your home screen. Installed, it opens on your theme's colour instead of a white flash, and a long press on its icon offers Ride, Crew and Messages. (#4693)

### Fixed

- On a phone, buttons, tabs and filter chips are 44 px tall under a finger, and a field no longer zooms the page in when you tap it on an iPhone. On Android the chat composer rises above the keyboard, a pull down no longer reloads the app, and an iPhone's now bar sits right above the home indicator instead of floating 74 px over it. (#4692)

## [2026.12.2] - 2026-12-04

### Added

- Claude as your coach now plans whole training blocks, changes and removes workouts on your shelf, moves or drops planned days, plans your own routes by distance and climbing, and moves or cancels crew sessions you planned. What it saves reads "From Claude" in WattRoom, and you remove it there. (#4689)
- Connect Claude as your coach from Settings › Data: paste one URL into Claude, sign in to WattRoom and allow it. It reads your training and, if you let it, saves workouts and plans your week. (#4688)
- The cog at the foot of the sidebar is gone: click your name to open Settings. A bike and a heart beside it turn green when your trainer and strap are connected and open Devices in one click. Home tells you when no trainer is paired, and getting set up has a Pair your trainer step. (#4686)
- Toasts, page changes and the bar at the bottom glide in and out instead of popping, and a medal stamps onto your ride's summary with its fanfare. (#4687)
- Opening WattRoom no longer flickers through three loading screens. A fast open simply fades in; a slow one shows the W's bars rising until your page is ready. (#4685)
- The Members page shows who is online and when everyone else was last around, and the sidebar's voice channels show how long each rider has been in and who left in the last day. (#4684)

## [2026.12.1] - 2026-12-03

### Added

- In the lounge, riders now walk in through a door and walk to the place they pick, instead of popping up there. (#4680)
- The lounge has a Töggeli table on the floor. During a match both players stand at it and the whole crew watches the ball and the score live; click the table to challenge someone. (#4679)
- From 1 to 24 December the lounge has an advent calendar: one rider opens today's door for the whole crew and finds a small gift, and door 24 brings the sleigh past the window all Christmas Eve. On 11 and 12 December the Escalade marmite waits on the table and breaks only when two riders smash it within 3 seconds. Dip your bread in a winter Friday's fondue, and one dip in eight loses it. A crew that spends 100 hours together in voice gets its Stammtisch plate, at 200 hours its own jersey framed in gold, and after 100 sessions a fig tree. None of these can be bought. (#4662)
- The lounge now reacts to the crew together. Four waves within 5 s, or the Konami code, send a stadium wave through everyone on every screen. Three cheers within 5 s make every mug go up with confetti, and the first Proscht lands on a new Moments page in the album. Each new 1'000 km plate on the km stone gets confetti, a fanfare and a toast. Idle riders look at a visitor at the window, and riders in the channel but not in voice stay in the room. (#4669)
- The lounge makes a quiet sound for everything you do in it: the lamp, the window, the stove, the cat's purr, the goldfish, the cuckoo clock, a heart, a wave, a cheers and each visitor, with the cow's bell at last. On a phone a tap shows what it did, and a first visit makes everything you can click glint once. On a 1440 × 900 laptop the room's bar moves to the top of the wall and the room draws a size bigger. (#4667)
- End ride on a free ride in a voice channel now stops at once with a "Ride ended" toast and Undo for 5 seconds, as a free ride alone does. Undo rides the same ride on with its clock and seconds intact. The save, its XP and Strava wait until the 5 seconds run out, and leaving the page, joining a session or starting your own workout saves it at once. In Each on their own, End still stays ended until Ride again. (#4666)
- The lounge keeps more of the calendar. The Giro, Tour de Suisse, Tour, Vuelta and Worlds jerseys hang while each race runs. On weekend mornings a Zopf or a basket of Gipfeli waits on the table, and each tap takes a bite. Children ring cowbells past the window on Chalandamarz and carry Räbeliechtli in November. The Böögg burns on Sechseläuten, and on Christmas Eve a present waits for everyone in the call. While your crew rides, the peloton outside has one rider for each of you, and the new polaroid drops onto the corkboard afterwards. Tap the goldfish five times quickly, and check the room on 1 April. (#4661)
- Buttons and sidebar rows show when you press them, muting and unmuting your mic and stepping away now play a quiet cue, and on a phone the ride bar stays on one line with bigger rows in its More menu. (#4660)
- The ride sheet acts on tap: Alone rides, Start a session opens the picker (#4655)
- Every page's title and the line under it have one size now. A new rider's Home asks for your FTP once, with no row of zero tiles and no desktop-app card (the sidebar has that row), and when a read fails Home shows the error without placeholders that never fill. A crew's Home has one way to start a session and no longer sends you to the Lounge to ride; on a computer its settings are the sidebar's Crew settings row. (#4652)
- End ride on a free ride alone ends at once and shows Undo for 5 seconds; Undo carries on the same ride with nothing lost. End ride now stands apart at the right of the ride bar in red. (#4650)
- In a session beside a call, the now bar names the voice channel and its Leave leaves only the call. Hanging up and leaving the session sit under Leave's arrow, a phone's bar fits on one line with the rest under More, and the Lounge offers Join for as long as a session runs, not only during its count-in. (#4649)
- Workouts opens on the curated library: the roads shelf and the Workouts and Routes tabs are gone (Routes has its own sidebar row), and Build a workout and Import a file sit beside the search. Rides lists your rides first and the charts after them. On a laptop-sized screen a road's Ride it stays in view at the bottom of Routes, and "Ride solo" reads "Ride alone" and starts a ride alone. (#4643)
- Free ride on the Ride page now starts on your last road, or the Urnsee loop if you have none, so Free ride, your trainer and Start is all it takes. In the road list, the button that only selects a road now says Pick. (#4640)

### Changed

- A voice channel's page downloads 53 KB less before the lounge appears. TV mode, the session picker and the closing card load the moment you open them. (#4681)
- Opening a voice channel's lounge no longer freezes the page while the room draws for the first time, and the room uses less of a laptop's battery while it is on screen. (#4653)
- Opening WattRoom sends five fewer requests, and it reads a 1 KB summary of the latest release instead of the whole 433 KB changelog, which now loads only on What's new. A self-hosted server compresses the voice noise filter, 14.6 MB down to 3.8 MB. (#4663)
- Wattroom.ch and the other public pages load 105 KB of code instead of 252 KB, because they no longer fetch the signed-in app along with them. The app itself starts as fast as before. (#4659)
- The room no longer stutters while the window or the sidebar changes size (#4647)
- Join voice reacts the moment you press it: the call code loads while you look at the voice channel. With cue sounds off, entering a voice channel no longer starts the audio engine, and the rings that show who is talking cost the browser far less in a busy call. (#4657)

### Fixed

- A click on the floor by the stove takes the place there, even with someone on the sofa's end seat (#4682)
- A window opened before a WattRoom update and ridden after it could stop on "Leave site?" mid-ride at the first link to a page it had not opened yet. Every window now fetches all its pages shortly after it opens, so an update later on changes nothing mid-ride. (#4678)
- A rider signing in after someone else never sees the other rider's planned rides (#4676)
- In a voice channel, Ride now offers Join for a session someone in the call started, the one the Lounge's line offers. Ride, pressed on another page, asks with whom right there and leaves the page only once you answer. (#4677)
- Riding in a voice channel on a narrow screen, the now bar keeps one 64 px line. The mic, the call's More, Away and Leave sit under the ride's More, after Open navigation. (#4675)
- When two riders press Start on the same planned session at the same moment, the crew gets one session. The second rider is told it already started, and no empty second session is left in the crew's live list. (#4674)
- A trainer that drops again while reconnecting comes back on one steady retry (#4673)
- Keeping the ramp test's new FTP during its cool-down and then pressing Test again saved the FTP but left the test without its mark on the FTP chart. The mark now lands on the test's ride however you leave it. (#4672)
- Home shows one error banner when it cannot load, not a second line under Ride. An empty music library offers one Add MP3s button. Devices settings drops its Pick a workout button: the trainer's Pair is the one filled button, and every optional sensor carries its tag on the same line. (#4671)
- A session ride on a road now shows "Loading the 3D world…" from the moment its screen opens until the world first draws, as a ride alone does, instead of a few seconds of flat colour while the 3D code downloads. (#4668)
- In the lounge, a reload keeps the place you took and nobody shuffles along the sofa when someone comes or goes. Two riders flipping the lamp and the window at the same moment now both get their change. Closing the arcade walks away from your Töggeli match, a table nobody touches for 20 s ends with no winner, and two players whose names start the same are told apart on the score. (#4665)
- In an Each on their own session on a road, the Everest together line no longer covers the trainer buttons beside it on a smaller window or with the ride details open, so Ride simulated and Pair trainer work on the first tap. (#4664)
- The first seconds of a 3D ride show "Loading the 3D world…" instead of a blank sky, and a trainer without a known gear ratio starts at ±0 instead of a gear that read 0. (#4658)
- In an Each on their own session, End ride now leaves its closing card and a Ride again button instead of starting a second ride at the next pedal stroke. Your own workout ridden beside a session keeps every second when its save fails, saves on its own once the server answers, and offers Try again. (#4654)
- In the lounge, the night owl and the Halloween pumpkin moved off the sofa's first seat, December's tree lights its star when you touch it, and every trainer stands on its own mat. (#4646)
- Home and /download read the desktop app's newest release from WattRoom itself instead of asking GitHub from every browser, so riders behind one shared address no longer see "no build yet" after GitHub's hourly limit. (#4651)
- Riders whose browser reports an old zone name (Asia/Calcutta, Europe/Kiev, America/Buenos_Aires, US/Eastern and the like) can open their own page again and get their streak bonus. The old name now counts as the current one, and a month that fails to load leaves only that block off the page. (#4642)
- A workout whose save failed now turns to Saved on its closing card once it saves on its own, with its XP, photos and the ramp's FTP mark. Pressing Test again during a ramp test's cool-down saves the finished ride at once instead of on the next page load. (#4644)
- A crew plan written in watts and started from the calendar now scales to each rider's FTP instead of handing everyone the planner's watts. Everest together no longer counts what you climbed after leaving the session and before rejoining. A ride poster draws a crew-mate's road through valleys below its start. Two uploads at once can no longer pass the ride-photo limit, and moving an old plan into the coming weeks respects the 100-plan limit. (#4648)
- When a ride's save is retried (Try again, or the outbox after a dropped connection), the closing card now shows the XP and Batzen the ride really earned instead of no Batzen and an estimate. (#4645)
- In the lounge, names on the floor are no longer cut short, a shared screen on the wall no longer hides riders or hangs their names on someone else, and every hint says what a click does now (the stove says "Put the stove out" while it burns, the window says which weather comes next). The cat napping on the desk no longer takes the logbook's click. The window's sky and its visitors follow Zurich time, so everyone in the call sees the same one, and the album only keeps a visitor you could see. (#4639)
- The "New account" notice no longer pushes your riding numbers down mid-ride; it waits until the ride ends, and on desk pages it lines up with the page instead of running edge to edge. (#4641)
- An "Each on their own" session that nobody is in ends after 10 minutes, so a coach who closed the tab no longer leaves a dead session in the crew's list. Join the ride and the lounge's laptop now pick the session with riders in it, then the newest. (#4638)

## [2026.11.41] - 2026-11-28

### Added

- Every sound now shows a short caption saying what it meant, and a tap lists the recent ones, so a chime mid-ride is never a mystery. (#4629)

### Fixed

- In a crew session, a workout written in watts now scales to each rider's own FTP instead of handing everyone the coach's watts. (#4628)
- In a voice channel, Ride → Alone now takes you straight to the ride setup instead of asking workout or free ride twice, and workouts are chosen from the full picker. The setup says a workout can ride along a road in ERG. (#4627)

## [2026.11.40] - 2026-11-16

### Added

- In a voice channel, Ride now asks two things: alone, or with the channel (join the session that's running, or start one), and what to ride. Joining lets you ride the session's workout, your own workout in ERG, or free. Starting on a road offers One road, one bunch (everyone kept together) or Each on their own, and says that the second spreads you out. Outside a call, a workout's Ride still starts at once. (#4624)
- In the sidebar's You view, your rider page now has its own row at the top, and Routes is a row of its own beside Workouts instead of a tab you had to find. (#4623)
- Plan a workout from your shelf on a day of your week, from its menu under Workouts. Only you see it and nobody gets an email. Home then leads with today's ride, one press from riding it, and an AI coach can lay out your week with the new plan_workout tool. (#4621)

### Fixed

- A workout an AI coach, another device or the API saves now shows under Workouts when you open Workouts or come back to the window, without restarting the app. (#4618)
- A rider page opened from a crew's members, a conversation or Friends now has a Back link to where you came from, and so do Find a crew, What's new, Import and the ramp test. (#4619)
- "Change your look" opens the look editor again (#4612)
- A ride you download as a .fit, when it could not be saved, now keeps its distance, speed and elevation, so it uploads to Strava or Garmin Connect as a full ride. (#4611)

## [2026.11.39] - 2026-11-15

### Fixed

- In the desktop app, quitting, restarting for an update or reloading during a ride now asks first instead of ending the ride. (#4608)
- A workout that does not save now says honestly whether this device kept it, and warns during the ride if it cannot keep a copy. (#4607)

## [2026.11.38] - 2026-11-15

### Fixed

- Long rides on your own roads save again. One late reading from the trainer on a fast descent could make the whole ride fail to save. (#4603)
- A ride that does not save is no longer lost. It stays on this device, saves itself once the server is back, and its card offers Try again and Download .fit. (#4604)
- A WattRoom update during your ride no longer ends it, and the browser asks before you reload or close the tab while you ride. (#4604)

## [2026.11.37] - 2026-11-14

### Added

- Wattalp has many more gravel lanes, each leading to a farm or an alp hut. Meadows and snowfields look smooth from above. Galleries sit in the hillside with no gaps at their ends. Streams flow downhill and under their bridges. The harbour sits by the water. Roads join roundabout arms without gaps. (#4601)

## [2026.11.36] - 2026-11-14

### Added

- Your own mountain routes get stone walls and snow poles on the pass, and guard rails where the land drops away. (#4593)

### Fixed

- Farm lanes no longer climb straight up mountains, streams no longer cut through hills, and the snow beside the pass road is closed. (#4597)
- Rivers and streams now flow all the way into their lakes and under every bridge, their water ripples instead of looking like road markings, and no tree stands in them any more. (#4596)
- A gallery's roof is now covered in the same grass or snow as the hillside around it, and the harbour on the Urnsee loop is in view as you cross the inlet's bridge. (#4595)
- Snow on the high passes looks solid from any camera angle, instead of showing stones through it when you look around from above. (#4594)

## [2026.11.35] - 2026-11-14

### Added

- New map: WattRoom's own roads now run through Wattalp, one drawn alpine land with a lake and its harbour, tunnels, stone viaducts and a 21-hairpin pass into the snow. Ride its five loops from 30 minutes to the new two-hour Kettental-Runde. Every loop shows the map of its land in the ride's Map view, zoomed to your loop, and on the Routes page; the Valley loop has its own, Rahmental. A ride on one of these roads is now named after it. (#4591)

### Fixed

- Where a route comes onto a street it already rode, or leaves it, the street's edge line now runs on dashed across the junction and the two roads no longer show through one another. A road's end is a clean half circle, and a climb that ends beside its start keeps its height. (#4590)

## [2026.11.34] - 2026-11-13

### Fixed

- A route that ends where it started now has one START / FINISH arch instead of two stood in each other, and meets itself at one height even when the recording came home a few metres higher. A street ridden twice joins and leaves as a side road does, a crossroads is painted as one, and a road's end is rounded off. (#4588)

## [2026.11.33] - 2026-11-13

### Added

- When a ramp test ends, the trainer eases you into a 10-minute cool-down while you read your new FTP. End ride stops it whenever you like. (#4583)

### Changed

- The 3D world needs about a third of the processor time per frame it did on slower computers, so rides stay smooth where they used to stutter. (#4578)
- On a slower computer the 3D world could draw twice the frames it needs for a whole ride; it now holds 30 a second and leaves the rest of the CPU alone. (#4571)

### Fixed

- The crew's owner and admins can end or cancel a session from the voice channel, also on a phone. The ramp test says it ends with a 10-minute cool-down. (#4586)
- Cancel session now has an Undo. Whoever planned a session can cancel it before it starts, and a cancelled planned session goes back on the calendar. (#4585)
- Settings → Controllers is one table of what each key and Zwift Click button does. New keys: D opens ride details, B goes back to RIDE, N switches to the next view. (#4584)
- Starting a session has one button. Ride together, where everyone rides their own and sees each other, is now the first choice in its picker. (#4582)
- A session that was picked but not yet started can now be cancelled by its coach, or by the crew's owner or an admin, so it no longer holds the voice channel. (#4581)
- The Join the ride card above your ride in a voice channel is no longer cut off at the bottom. (#4580)
- Coaching a session in a narrow window, End stays on screen; Sprint, Pause and Hand off move under More when there is no room. (#4579)
- On a phone, a voice channel's buttons are full size and the lounge's extras sit under one More button. (#4577)
- End ride stays on screen at every window size; ride controls that don't fit are under a More button instead of scrolled out of sight. (#4575)
- The ride setup shows your trainer and Start first; heart rate, power meter, cadence and shifter pair from one row beneath. (#4574)
- A route that crosses itself, like a figure of eight, now meets at a clean crossroads in the 3D world instead of one road cutting through the other. (#4573)

## [2026.11.32] - 2026-11-12

### Added

- Flat and Map now look like the world you ride in, in light and dark: a dusk sky over the ridges, the road on a meadow with its grade on the road, a post every kilometre, and the riders around you by name. The map shows how far there is to go. (#4554)
- Settings → Devices → Controllers now lists every controller action WattRoom answers, the Zwift Click V2 button BikeControl puts it on, and what it does here. A press lights its row. (#4550)
- With BikeControl's network mode, a Zwift Click V2's Y button now changes the view: each press moves to the next of 3D, Flat, Map and Lounge that the view switch shows, and round again. (#4549)

### Changed

- Standing in the 3D world before you pedal, in a voice channel with no trainer, rain, snow and waving spectators now move smoothly instead of jumping once a second, and your rider appears at once. (#4557)

### Fixed

- In the 3D world, the asphalt no longer shows pale, wavy patches on bends. Tight corners and hairpins still lean into the turn. (#4559)
- A route that leaves and comes home along the same street now (#4555)
- A route that leaves and comes back along the same street draws that street once in the 3D world, instead of two overlapping roads with grass between them. (#4552)
- A game you pick on the Ride card (Watt Golf, Floor is Lava, Backyard Ramp) now runs on your own ride: pick it, press Start, count in, play. It no longer opens a session your crew sees, and no longer starts the moment you tap it. (#4551)
- On the Pass and Valley loops the road is one piece across the start line: no more strip of grass between its end and its start right under you. (#4548)
- The lounge now fits the whole room into the window, so the arcade, the bar, the repair stand and the poufs along its bottom show at every window size, with or without a ride, instead of only in a small window. (#4546)
- With BikeControl's network mode, a Zwift Click V2's arrows now turn the bike computer's pages, A opens and closes the ride details row and B goes back to RIDE. Y and Z still have nothing to do in WattRoom: give them an action in BikeControl. (#4545)
- The second row of ride numbers (ride name, W/kg, zone, power averages) now opens with a chevron button at the right edge of the numbers. Tapping the numbers no longer toggles it. (#4544)
- Lounge is one press from Map (#4542)

## [2026.11.31] - 2026-11-11

### Fixed

- On the Pass and Valley loops the road no longer breaks into pieces at the start line, and the camera button switches views at once, also before you start pedalling. (#4528)
- The Controllers link under the shifter opens the Controllers section (#4526)

## [2026.11.30] - 2026-11-11

### Added

- In a Ride together session, the crew's metres climbed add up live towards the height of Everest (8,849 m), and everyone on the session sees the shared total under their numbers. Pair it with Climb repeats. (#4522)
- Your closing card now says how many Batzen the ride earned, and a ride on a road shows the road as you rode it, the zones you rode it in and the climbs you went up, with your time and a PR flag when you rode it alone. (#4521)
- In the desktop app, BikeControl shifts your gears over the network: turn on its OpenBikeControl network mode and pair Network shifter beside your sensors, with no keys to set up. (#4518)

### Fixed

- Ride together fills the screen on a desk (#4524)
- Opening a crew session's page now lets you watch it; you join with Join the ride, and Leave keeps you on the page instead of pulling you back in. Your ride keeps running when you open another voice channel or a session, and nothing asks "End the ride?" on the way. (#4523)
- The jukebox no longer covers the music video in its corner; it opens above it. Riding on a phone held sideways, the jukebox button is hidden, as it already was upright. (#4520)
- The view switch, the phone remote and the voice channel's own switch now call the pixel space the Lounge, as the rest of the app does. (#4519)
- The road list on Ride lets you import another route once you have one, the ramp test's riding screen starts at the top, and the watts label reads "Watts · Z3" with its space back. (#4514)
- A ride on a road started from a voice channel opens on its start line again, with the coach's Start the ride. (#4513)

## [2026.11.29] - 2026-11-11

### Fixed

- 2026.11.28's server image failed to build, so it never reached anyone. This release ships everything listed under 2026.11.28. (#4511)

## [2026.11.28] - 2026-11-11

### Added

- The picture of a free ride on a road now shows your power over the road's hills, with the distance and climb as numbers. It is titled "Virtual route ride" and its distance. (#4502)
- The phone remote now has the same ride controls as the computer: TV mode and Flag on the phone, Camera, Photo and Pause on the computer, and a 3D / Flat / Map row on both. The phone's Page button is gone, the remote fits an iPhone screen without scrolling, and the O key takes a photo on a free ride too. (#4500)
- The picture of a workout ride now shows the workout big, under the workout's name. On a road it says the distance and climb in one line instead of drawing the road. (#4496)

### Fixed

- When your connection to the session drops, WattRoom reconnects straight away and then every few seconds, instead of waiting up to ten. (#4501)
- When your trainer or a sensor loses its Bluetooth link, WattRoom now tries to reconnect straight away and then every few seconds, instead of waiting up to half a minute. (#4499)
- When the 3D world drops to the flat road on a hiccup, it now comes back within a few seconds once your computer keeps up again, instead of after a minute. (#4498)
- Photos you take with the phone remote's Photo button are kept with the ride: up to 5 a ride, on the ride's page afterwards, to save on your phone or computer. (#4495)
- A parrot now sits on your shoulder beside your head on the road and on the room's trainers, instead of covering your face, and it no longer hops from shoulder to shoulder on a straight road. (#4494)
- A workout you ride on a road now uploads to Strava under the workout's name. A ride the road alone names is titled "Virtual route ride" and its distance. (#4493)
- A finished ride no longer says "Trainer disconnected, keep pedalling" (#4491)

## [2026.11.27] - 2026-11-08

### Fixed

- The arcade's feed zone asks for sharper timing

## [2026.11.26] - 2026-11-08

### Fixed

- On a laptop the ride's bottom bar showed every control again. At 1280 px the last one was cut off, and at 1024 px End ride was. Start a session and Ride a workout are icons below 1536 px, Easier and Harder below 1280 px. (#4486)

## [2026.11.25] - 2026-11-07

### Added

- The cozy room wears in as your crew spends time together in voice, and that time unlocks a rug, a sofa and a neon bike sign for free. A km post counts what the crew's weekly-board riders rode together, and the logbook shows your arcade bests. (#4467)
- The road has night, rain and snow now, the same as the cozy room: ride after 20:00 and the lamps are lit under the room's night sky; when the room rains or snows, so does the road. (#4484)
- The road looks like a model railway now: a warm low sun, the cozy room's people, cows and trees right by the road, and your crew as room sprites. Settings → Appearance → 3D look → Smooth brings back the plain 3D for a slower machine. (#4479)
- Starting a planned session or a game no longer takes the cozy room away from everyone else in the call: it runs as the crew's own session, and anyone can join it from the room. Plans no longer pick a voice channel. (#4475)
- Hide the sidebar when you want to (#4474)
- Ride together starts a session with no workout: everyone free-rides and sees each other's numbers. A free ride's numbers now stay on your own screen; your voice channel shows only that you ride. (#4397)
- The cozy room has a Töggeli table: challenge someone in your voice channel to live table football while the rest of the crew watches. Wins count on the crew's boards and in the weekly cup. (#4465)
- The cozy room's desk has a logbook with your level, rider streak, hours ridden and time in voice, seen only by you. Name tags show each rider's level, and a level gained or a week added to your streak gets a cheer from the room. (#4464)
- The cozy room's arcade has three games now: Bergpreis, Feed zone and Darts. Every crew plays the same course each day, and the cabinet keeps today's board, the all-time board and a weekly cup. Record holders wear a crown in the room. (#4463)

### Changed

- The road draws faster on a slow machine: fewer draw calls, and the lowest quality step drops the outline and blur first. (#4483)

### Fixed

- Since 2026.11.24 a rider could go faint and show as muted for everyone after unmuting, and voices could sound doubled or strange, until someone restarted. Both are fixed. (#4466)
- Riders side by side in a group ride keep a little gap between them, and everyone in a big bunch shows up at once. (#4482)
- Trees, cows and people by the road keep off it everywhere, hairpins and switchbacks included, never stand in a house, a sign or each other, and grow where the world's own forests do. (#4480)
- Riders on a bike, in the cozy room and on the road, are now as small and round as everyone else in the room, and their pedalling reads clearly. (#4478)
- Waving, toasting and cheering look friendly now: open hands, a mug held up, and a heart over a rider you cheer. (#4477)
- Riders on a trainer in the cozy room now pedal forward instead of backwards. (#4468)
- In the cozy room, a planned session is now one small line at the top. Tap it for the details and answers, tap the room to fold it away. (#4462)

## [2026.11.24] - 2026-11-07

### Added

- In the pixel world, wind streaks past at the edges of the screen once you ride faster than 20 km/h, thicker the faster you go. Reduced motion and the steady camera show none.

### Fixed

- Your voice stays clear while music, the radio or a video plays. On speakers, a song's singer can now reach your crew faintly; headphones avoid that. (#4460)
- The Pixel 3D ride looks cleaner and a little brighter. Sky, hills and fog are flat colour with no dotted fades, flowers shrink with distance, trees beside the camera have foliage, a solid pad under your bike shows your zone instead of the hoop and trail, and Overhead sits lower and closer. (#4459)
- The Overhead camera now flies 22 m behind you instead of 70 m, so you see yourself riding, not a dot. Road lines no longer break into dashes when seen from high up or far away. (#4458)
- In the pixel world the road's lines stay sharp and solid into the distance instead of breaking into dots, and the road's edge is calmer.
- The camera behind you rides closer and lower, so your rider is bigger on screen and the road feels nearer, and the sound button in the ride bar is easier to hit.
- On the road you now ride as a cute 3D rider in your cozy room look and colours, with a big round head, who turns smoothly with the road and pedals smoothly, instead of a flat picture that snapped and jittered. (#4456)
- Your rider on the road and on the room's trainers is smaller and rounder, on a lighter bike with plain round wheels, with less clutter while you ride. (#4455)
- In the pixel world the zone ring under each rider now hugs the wheels, so from the side it no longer looks like a hoop around the rider. (#4453)

## [2026.11.23] - 2026-11-06

### Added

- Your avatar stands on the pedals on steep climbs and in sprints, the bike rocking under you, and in every village people in the cozy room's style stand by the road and wave you through. (#4452)

## [2026.11.22] - 2026-11-06

### Added

- The 3D world is redrawn in the cozy room's art: a dusk sky with stars and a peach glow behind snow-capped mountains, meadows full of fields, flowers and grass, a road that looks ridden, and chalets with shutters and balconies.
- You now ride as your cozy room avatar: same hair, top and marks, on a pixel bike, in a world drawn in the room's own pixels, with every step on the pixel grid. Every ride opens in this 3D world, your first one too. Flat stays one tap away, and Settings → Look → 3D look still has Smooth.
- On a phone, your crew now hears much less fan behind your voice. A loud drivetrain still comes through more than it does on a computer. (#4450)
- The cozy room now stays when someone shares a screen or plays a video: the picture hangs on the wall on a projector screen, and a camera sits in a strip along the bottom. Room and Tiles switch top right. While you ride, Room sits beside 3D, Flat and Map, so you can pedal in the room with your numbers over it, and Back to ride brings you back. A YouTube video during a free ride no longer takes a third of the road. (#4448)

## [2026.11.21] - 2026-11-06

### Added

- A workout ridden on a road now gets its workout as its picture for Strava: the blocks and your power, with the road underneath. Free rides on a road keep their road poster. (#4443)
- The phone remote now has Skip block and +1 min, for a workout you ride alone or your own workout in a voice channel. (#4444)
- A ride in the 3D world now leaves two pictures on the closing card: you on the road, and the same moment from above, as the Overhead camera saw it. Save either or both for Strava. (#4442)
- A workout ridden on a road, in 3D or flat, now shows the workout along the bottom: its blocks going up and down, the power you rode and, with a heart-rate strap, your heart rate over them. The road's gradient stays out of the way unless the trainer is riding it; a free ride keeps the road profile. (#4441)

### Fixed

- +1 min now always adds a minute to the block you are riding. Pressed in a block's first minute it used to throw you back into the block before; in a workout's first minute it gave less than a minute. (#4446)

## [2026.11.20] - 2026-11-06

### Added

- Your crew no longer hears your fan, drivetrain or heavy breathing. Noise cancellation now runs on your own machine and is on by default, the voice gate shuts properly on a noisy bike, and the first sound of a word comes through. Advanced in the Sound panel turns it off. If you dragged the gate mark by hand, it is back on automatic. (#4433)

### Fixed

- A ride's icon buttons say their name the moment you point at them (#4434)
- Road signs, mirrors and snow poles by the road no longer vanish just before you ride past them. (#4432)
- The 3D world no longer drops to the flat road on a single hiccup, steps down its quality first when the screen really cannot keep up, and comes back by itself if it does drop. (#4428)

## [2026.11.19] - 2026-11-06

### Added

- Your crew can now furnish the cozy room with Batzen: rugs, sofas, wallpaper and a neon sign with your crew's initial. The arcade plays Bergpreis, a one-button race up a hill in thirty seconds, with your crew's best five on the machine.
- The cozy room's look editor gains four hairstyles, a vest and a rain jacket, beards, chest badges, socks, and a pet: a dog at your feet, a parrot on your shoulder or a hamster on your head.
- In the cozy room you can now tap a place to sit there, from the sofa to the coffee bar, the arcade or the workshop. Tap yourself to wave, dance, cheer or stretch, and tap someone else to send a heart everyone sees. Everyone also gets on with something: reading, coffee, a nap, their phone, or nodding to the music.
- Twelve rare visitors now come by the cozy room when the conditions are right, from a fox on snowy nights to a mouse when the lamp is off. Your crew's album keeps who has been seen and gives a cryptic hint for the rest.
- The cozy room now remembers. Lamp, stove, weather and mood stay as you left them, your crew's medals hang on the wall, the corkboard keeps polaroids of your last sessions, and the plant grows with every session you ride together.
- The cozy room now shows your crew's life: a chalkboard with the next ride, a corkboard with your pins, and a laptop that goes live when a session runs. Tap any of them to go there, or tap an empty trainer to start riding. (#4415)
- After dusk, villages light their windows and the street lamps along their road, one light after another, and you ride through pools of lamplight. In Pixel 3D the light comes on dithered, like the lounge's. (#4401)
- The cozy room now follows the year: 1 August lanterns and fireworks, New Year fireworks, Fasnacht confetti, hidden Easter eggs, Samichlaus with a Grittibänz, the yellow jersey in July, blossom and autumn leaves past the window, and fondue on winter Fridays. (#4414)
- In Pixel 3D, riders are shaded in steps like the rest of the world, and the zone ring under each rider stays one solid line at any distance. (#4399)
- Riding now powers the cozy room: each trainer's dynamo lights more of the string lights, and all of them shine with three riders. Anyone who just got off the bike sits with a towel and a bottle for ten minutes. (#4413)
- In the pixel look, the sky is drawn like the lounge's window: flat bands of colour, a striped sun, and stars once it gets dark. (#4398)
- Every idle voice channel now opens the cozy room, so nobody has to find it in the jukebox. A camera, a shared screen, a video or a ride takes its place, and house radio starts from the room's record player. (#4412)
- A tall cozy room is no longer mostly bare floor. It now has a workshop with a bike up on its stand, a reading nook, a coffee bar with an espresso machine, mats under the trainers, and things riders left lying around. (#4411)
- The cozy room is warmer: wooden floors and furniture, a terracotta rug, and real light from the lamp, the stove and the window, with a lantern on the table. Corners fall dark at night, and the room looks different with the lamp off or the stove lit. (#4410)
- In the pixel look, hills, trees and houses now shade in a few flat steps from the sun side, and distant hills fade into the evening in dithered bands, like the lounge. (#4396)
- On a desk your mic, camera, screen share, sound, Away and Leave sit under your name in the sidebar again. While you ride and on a phone they stay in the bottom bar, where you can reach them. (#4409)

### Fixed

- The cat stays off the table, and the room says what its things do
- The 3D world is back to smooth edges for everyone who never chose. Pixel stays one tap away in Settings, under Look, 3D look. (#4408)

## [2026.11.18] - 2026-11-04

### Added

- The 3D world now draws in chunky pixels with a dark outline, the way the lounge looks. Names over riders stay sharp. Prefer the old look? Pick Smooth under Settings → Look → 3D look. (#4393)
- Click yourself in the cozy room to put together your own pixel look: skin, hairstyle and colour, a tee, hoodie, jersey or sweater, trousers, shoes, glasses, a cap and a scarf. Everyone in your voice channels sees it at once. (#4406)

## [2026.11.17] - 2026-11-04

### Added

- In the cozy room, Next skips house radio for everyone, its style label opens a crate of styles, and Mood sets window, lamp, stove and radio in one tap. A stove by the sofa warms the room and slows the generated tunes, and the cat now walks and jumps instead of gliding. (#4404)

## [2026.11.16] - 2026-11-04

### Added

- House radio now opens on Records, real lofi hip hop that everyone in the voice channel hears at the same second, and the vinyl crackle is gone. The record player still turns to the generated Mix, Lofi, 8-bit and Ambient. (#4395)
- Your voice channel shows who is riding which session, with a Join on their tile, and announces a session someone in the call just started. Live sessions sit at the top of the crew's sidebar. (#4394)

### Fixed

- The house radio no longer blasts a burst of noise when sound starts after your first click, or when your headphones reconnect. (#4400)

## [2026.11.15] - 2026-11-03

### Added

- Starting or joining a session keeps you in your voice call, and the Ride menu lists the sessions your crew is riding. (#4389)
- The lounge is redrawn as a cozy hangout seen from above: the crew sits round a rug and table, and everyone riding gets their own trainer with their watts above it. Muted riders wear headphones, a phone fills its tall screen with more lounge, and a goldfish, an arcade cabinet and a few late-night surprises are hidden in it. The rain on the window is a hush now. (#4390)
- Start a session from your crew's page and ride it together without anyone being in a voice channel. Several can run at once, and every member sees the recap. (#4388)
- Riding is cleaner. One row of big numbers runs across the top of the world: watts with your power zone, then time left or the grade, then the rest. The panels are gone, in TV mode too. Along the bottom, the road's slope runs edge to edge with your power drawn over the road you just rode, coloured by zone. Map is a view of its own, with the climbs drawn bolder. Tap the numbers for W/kg and your power averages. (#4386)
- No workout on a road takes the free ride's Road | Watts (#4295)
- The Pass loop and the Valley loop are in every crew session's road picker: ride them together as the road's own workout, or under any workout. (#4382)

### Fixed

- Routes you imported before this release are redrawn in the 3D world without the drift and the wide hairpins. No re-import needed, and your times and ghosts on them stay. (#4385)
- Hairpins and switchbacks in the 3D world are as tight as the real road's. Applies to routes imported from now on and to WattRoom's own loops. (#4383)
- In a crew session, a workout that lasts longer than its road no longer leaves everyone standing at the end: the bunch rides the road again from the start until the workout is done. (#4381)
- When the 3D world hits an error mid-ride, it now switches to the flat road with a retry instead of freezing on one picture. (#4380)
- The 3D world no longer lays one stretch of a long route over another: roads you import from now on keep their shape all the way round, and WattRoom's own loops close where they start. Re-import a route to straighten one you imported before. (#4379)

## [2026.11.14] - 2026-11-03

### Added

- A ride on a road now opens on a start line: join it, see who has their trainer and heart rate ready and who is still on the way, and the coach starts the count-in once a trainer is ready. (#4370)
- On a free ride on a road, press Climb repeats to ride the road up and down, again and again. The descent rides flat on your trainer, and the ride counts your metres climbed towards the height of Everest (8,849 m). (#4373)
- On a slower computer the 3D world now draws less (fewer far trees and houses, then fewer pixels) after it drops frames for a while, instead of stuttering, and starts your next ride where it settled. (#4377)
- The 3D world now has sound: the wind rises with your speed, the land beside the road hums (forest, meadow, stream, alpine air), cowbells ring on high pasture, a church bell tolls as you pass a village, and your freewheel ticks when you stop pedalling. It plays under the cues fader, ducks under voices and sits 12 dB under the jukebox. (#4375)
- While you race, the RACE page shows your shelter as the race rides it: "In the wheel −34 %", or "In the wind". A soft breath of air sounds as you enter or leave a wheel, and a rider passing close by whooshes on the side they pass on. (#4368)
- Workouts has a Routes tab: filter your roads by distance, climbing and time at your pace, see the one you pick beside the list, and ride it from there. (#4366)
- Your AI coach can now build workouts onto your shelf and put them on your crew's calendar. Create a new coach token with "Let it plan workouts" ticked; existing tokens keep reading only. (#4363)
- On a solo ride on one of your roads, "Ride with a pacer" in the now bar sets off a pacer at D, C, B or A par beside you. It holds par, surges on climbs of 4 % or more until its W′ runs low, shows on the Skyline, and within 50 m the bike computer says how far ahead or behind you are; it sounds its own horn at hairpins. It rides only while your own watts move you, never in a session, and earns or costs nothing. (#4369)
- While you race, the bike computer's RACE page shows how many of your four matches are left: your own W′ balance from your 90-day bests, one match burnt per quarter spent, with a strike sound as one goes. It stays on your screen; fitted from only 5- and 20-min bests it says it is an estimate, and with no bests it tells you what it needs. (#4367)
- Every game in the session picker can now run on one of your imported routes: pick it in the Road row above the games, and the crew plays it riding that road. (#4365)
- If you race and haven't confirmed your weight in 90 days, the FTP prompt on Rides and in your profile asks "Still 72 kg? That's right". One tap keeps you ranked in your next race; nothing else changes. (#4360)
- A race now ends on its results per Category, yours first. If the race could not place you, the card says why and how to be placed next time, and only you are told. (#4358)

### Fixed

- Climb bests and your ghost on your own roads are now timed from the server's replay of your watts, the same figure as the ride's distance. Rides saved before this keep their old times. (#4374)
- An imported route's name sits beside its map, over Save (#4357)
- The jukebox opened mid-ride keeps its controls inside the window (#4356)

## [2026.11.13] - 2026-11-03

### Added

- The lounge fills the voice channel, and everyone in the call sits in it (#4353)

## [2026.11.12] - 2026-11-03

### Fixed

- House radio drops the vinyl crackle (#4351)

## [2026.11.11] - 2026-11-02

### Added

- House radio stops looping, and plays lofi, 8-bit and ambient sets (#4348)

### Fixed

- Your imported roads are Your routes on every picker (#4346)

## [2026.11.10] - 2026-11-02

### Added

- The voice stage drops its event log (#4340)

## [2026.11.9] - 2026-11-02

### Fixed

- Words keep their first sound, and voices stay full when several play at once (#4339)

## [2026.11.8] - 2026-11-02

### Added

- Riding fills the screen; its controls move to the now bar (#4337)

## [2026.11.7] - 2026-11-02

### Fixed

- A free ride shows Ride a workout and the gears once a trainer pairs (#4329)
- A climb's class chip stays whole at the Skyline's edge; the remote names its gear (#4334)
- Beside the roadside, the jukebox drops its magenta and grows its seek bar (#4333)
- A race keeps its crew beside your numbers, and RACE stands as tall as RIDE (#4332)
- /ride offers a road's climb as a start, as its route page does (#4331)
- Your road leaves a crew's plans when you leave the crew (#4330)
- A crew anyone can join asks you before your route reaches it (#4335)

## [2026.11.6] - 2026-11-02

### Fixed

- One name per setting, one home for the crew's totals (#4327)

## [2026.11.5] - 2026-11-02

### Added

- The stage is the call; Ride and Start a session move to the now bar (#4325)

## [2026.11.4] - 2026-11-02

### Added

- The jukebox and cheers open from the now bar (#4323)

## [2026.11.3] - 2026-11-02

### Added

- A now bar, one Ride, and fewer buttons everywhere (#4320)

### Fixed

- A race or a game on a road draws its road line and Skyline (#4319)
- A ride keeps its length when a trainer reads a second late (#4317)

## [2026.11.2] - 2026-11-01

### Changed

- The jukebox has a Cozy room switch: it puts house radio on the deck and turns the voice channel into the lounge's room, and turns both off again. The rider tiles under the room no longer overlap their names.

## [2026.11.1] - 2026-11-01

### Changed

- The lounge is now the voice channel's room: it fills the page, shows more of itself on a bigger screen at a finer pixel, follows your theme (light mode too), and house radio changes its instruments, drums, mood and tempo from tune to tune.

## [2026.10.7] - 2026-10-31

### Added

- A ride alone docks in the sidebar while you read the crew: its time, your
  live watts, the block and its target, Open to go back and End ride. A lost
  trainer shows there with Pair again. On a phone the top bar carries the time
  and watts, one tap back to the ride.
- A voice channel with no session shows the lounge: a pixel room with
  everyone in the call on the sofa and whoever rides on the bike, their watts
  above them. The lamp and the window's weather are shared. Queue house radio
  on the jukebox like a track: lofi generated for your crew, the same bar on
  every screen, under your music fader. Each rider can mute it on their own
  device under the picture.

### Changed

- On a desk, a free ride's controls, and a ride's with No workout, sit beside
  the road's name at the top of the ride's first panel, one row shorter.
- A ramp test keeps running while you open another page: nothing asks to
  stop it on the way out, and Ramp test, Ride or a voice channel's Training
  page shows it again, still under way.

### Fixed

- Leaving the riding screen and coming back keeps a road ride's metres
  climbed, a road leg's button to the next leg and the world's picture of
  the ride. While you ride, Settings › Equipment holds your trainer instead of
  pairing a second one.

## [2026.10.6] - 2026-10-29

### Added

- A WattRoom road's card opens its own page with how to ride it: a free ride,
  its own workout, or any workout on it. Mid-ride, Change workout swaps to
  another workout from its first block, or to none, and the ride, its place on
  the road and its recording carry on into one saved ride named after each
  workout it rode. A shelf workout on your own loop now laps it.

### Changed

- A workout you ride alone keeps running while you open a text channel, a
  voice channel, another crew or any other page: nothing asks "End the ride?"
  any more. Ride and a voice channel's Training page both show it, and End
  ride is the one way to end it.
- A free ride on a road keeps running while you open any other page, as a
  workout ridden alone already did: nothing asks "Leave the ride?" any more.
  Ride and a voice channel's Training page both show it.
- The world draws flat: trees, hay bales, the ground and the road are low poly in flat colour, with no grain or noise to shimmer, road lines that fade instead of flickering in the distance, and forests that mix spruces, firs and broadleaves of their own shade instead of rows of one cone.
- The World picture on the closing card is composed: a 1080 × 1350 portrait
  drawn at the best moment of your ride (a summit, a hairpin or the steepest
  stretch, or the moment you took it), from a low camera with you large on a
  third, and still with no name in it.

### Fixed

- A ride under "On this device only" on Rides opens when you tap it. While the
  device still has its seconds, it offers "Save to your account", so a ride
  whose save was refused can still reach your history.
- In 3D the trees, houses and cows stay drawn all the way round a road. They used to vanish all at once a few kilometres from where the ride began, and came back only near the start line.
- A road ride with laps keeps its whole distance in its .fit download and on
  Strava. A loop's next lap, or a lap ridden back, no longer drops the
  distance, and the file ends on the distance the ride's page shows.
- A workout on a loop rides on into its next lap instead of stopping dead at
  the end of the first, and a free ride on a loop rolls on with no end-of-road
  card. A workout that outlasts an open road turns at its end and keeps going.
- A ride changed to No workout reads as a free ride on that road: the HUD shows
  the time ridden, the TV shows the ride's time with no block, and the world's
  light no longer counts against six hours.
- A ride changed to No workout on a road shows a free ride's slot 1: the road's
  name, where you are on it at full size, metres climbed, and Easier and Harder.
- Riding a road back the way you came, after a turn at its end or on a lap of a
  loop, the world shows you facing the way you ride, on your own side of the
  road, with the camera behind you. A channel-mate riding the other way is drawn
  the same way.
- A workout on the Pass loop or the Valley loop saves to your account again.
  It was refused over the loop's id. A ride refused over its road now saves
  without the road, and its card says so.
- The World picture's sky shows the peach alpenglow over the hillside past
  you, and you stand where the picture means you to, 62 % down the frame.
- The 3D world draws sharp in a big desk window. It drew under one pixel per
  screen point and the browser scaled it up, so trees, bales and road lines
  looked blurred; it now draws at least one pixel per point.

## [2026.10.5] - 2026-10-27

### Added

- Settings has a Controllers page: press any key, clicker or controller button and see what it runs while you ride, plus how to bridge Zwift Click, Play and Ride controllers through BikeControl and a mapping for a two-controller set. New ride keys: V flips 3D and Flat, and M (MAP and back) and V now work in sessions and free rides too.
- The phone remote's Camera, Photo and Cheer now work. Camera steps the 3D world through its four cameras, Photo takes the ride's picture for the closing card (the O key does too), and Cheer answers whoever last cheered you.
- The phone remote's Page, Map and new 3D / Flat buttons turn the riding screen's bike computer and view, and the phone shows which page and view the screen is on.
- A finished ride can be renamed: Rename on its page gives it a name of your
  own, which your Rides list, Home, the ride card and friends you share it
  with read. Against your best still compares it with what you rode, and an
  activity already on Strava keeps its name.
- The 3D world's roads look more Swiss: red-bordered danger signs before steep stretches and before farms with cattle, an orange-rimmed mirror on every hairpin, milk-can stands at the farms and a wooden summit cross on the pass.
- Every rider now has two WattRoom roads to ride, shown above their own routes wherever a road is picked: the Pass loop (hairpins, a pass with its hut and summit cross) and the new Valley loop (rolling farmland, villages, cows and two short steep ramps).
- A ride with the 3D world now takes one picture of it by itself, on the first climb, with no names in it. The closing card offers it beside the ride card (now on a session's closing card too), so you can save either or both for Strava. The picture stays in the browser until you save it.

### Changed

- On a ride on a road, one switch in the top row moves between 3D, Flat and Map.
  When the 3D world has to step back (dropped frames, graphics lost), you hear
  it, the 3D button says why, and tapping it brings the world back.

### Fixed

- Starting a session keeps what you already chose: from a free ride on your road the picker opens on that road, building a workout from the picker comes back with the road still set, and a workout picked on Ride can be started as a session in your crew's lounge on the same road.
- On a phone, the ride poster, the ride card and the FIT export open the share
  sheet, so you can save the picture to Photos or send it to Strava. They used
  to open a bare file preview on iPhone. A desk still downloads.
- A phone in a session on a road draws the 3D world as a band at the top, as a
  solo ride on a phone does, and has the 3D | Flat | Map switch. It used to
  stay flat whatever the 3D setting said.
- A ride poster is titled with the distance and climb you rode. A workout over
  part of a long road used to be titled with the whole road's length.
- On Ride, the solo games and the reason Start is waiting each fit one line again.
- A long road name wraps to two lines instead of being cut, the Ride card says "from its start" rather than "from km 0.0", and the chosen skin tone is marked with an outline.
- A road ride's closing card lines up with the rest of the app, a session's End sits last in its toolbar, and the Ride card's games hint reads as one sentence.
- A session on a phone now rides the same layout as a solo phone ride: the riding panels in order, the bike computer with its pages, the world band and the Skyline on a road, the crew as rows you tap to follow, and a sprint as its moment card.
- A ride in a crew session, and the phone remote beside it, keep the screen on
  and, in the desktop app, the computer awake. Until now only a solo ride did,
  so a phone or a Mac could go to sleep mid-session.
- In the desktop app, the trainer chooser opens over the Start a session
  panel. It used to open underneath, so a session could not be paired.
- A microphone that stops sending mid-ride (a Bluetooth route change muting it or stopping it) now opens again by itself instead of leaving the crew unable to hear you; if it cannot, the mic fault with Reconnect says so. A picked headset mic that drops out for a moment is your pick again when it comes back, so a rejoin no longer falls back to the computer's mic.

## [2026.10.4] - 2026-10-26

### Added

- A workout ridden on a road paints its next three blocks on the road ahead,
  each with its name and your target where it starts and chevrons leading to
  it. A sprint gets a banner across the road from 1 km out, and the CLIMB page
  names the block that lands on the next climb.
- Crewmates free-riding the same road in a voice channel now ride beside you
  in the world, each where their own watts have taken them. Past the end of a
  road a session laps, the bunch, its chalk and its painted blocks ride on
  into the next lap instead of piling up at the road's end.
- WattRoom installs as an app from your phone's browser: add it to the home
  screen and it opens full screen with its own icon, and Safari's back and
  forward bar no longer appears inside it. Controls stay clear of the notch
  and the home indicator.
- Pair an OpenBikeControl shifter as "Shifter" beside your sensors and shift
  from the bars: Shift Up and Down (or Increase and Decrease Difficulty) are
  Harder and Easier, held to repeat, and the controller buzzes on each gear.
  Its Talk, camera, clean view, map, snap and page buttons work too. Through
  BikeControl on a phone this brings a Zwift Click, Play or Ride, Di2, AXS or
  a gamepad.
- Start a race from the session picker. Pick one of your roads, tap Race it,
  and choose Race, Last Light (10, 20 or 30 minutes) or Wheelrace (a par of 15
  to 45 minutes). The Games tab points races to the roads.
- A race carries its road to every screen. The bike computer shows your speed
  and how far along the road you are, at your own place in the race, and gains
  the MAP page and the CLIMB page while a climb is near.
- In a race with the 3D world on, every racer rides the road at their own place,
  and a racer whose screen has dropped is shown greyed out.
- On a free ride, "Ride with <name>" takes you to a crewmate on your road in
  one jump, their way along it, and you ride on together at your own speed.
- Shift virtual gears in grade mode and on roads, with a Zwift Cog or on top
  of your real gears: Easier and Harder on screen or on your phone remote, or
  − and + on a keyboard. In an ERG workout the same controls trim your target.
  The setting that kept a Cog rider in watts is now "Don't make me shift", in
  Settings › Equipment.
- Racing your ghost on your own road, the climb card reads what you gained or
  lost since the climb's foot ("Your best · 12 s ahead"), the strip above the
  Skyline calls the gap at a quarter, halfway, three quarters and 500 m to go,
  and beating your best ends on "New best on <road>, 14 s faster", spoken
  for a screen reader too.
- Ride a road of yours again from its start and your earlier self rides beside
  you: a see-through figure in your own kit in the world, and a hollow mark on
  the Skyline named for the day you rode it ("Tuesday-you, 11 Aug"). The RIDE
  page reads the gap in words: "12 s ahead" or "8 s behind".

### Changed

- Bluetooth headphones keep music quality in voice: WattRoom opens the computer's own mic instead of the headset's when it has one, so the jukebox, YouTube and your crew's voices stay in stereo. A mic you pick yourself always wins, and the mic button says "starting" while the mic opens.
- On a flat ride the current block on the graph gives only its length: its target is the one in the panel above.
- The route importer shows a read file as a solid panel with the route page's stat row and two time tiles, says "What we fixed" only when something was, and after Save offers Open it and Ride it. Every "Import a route" button opens it as "Import a route".
- The landing page and the README show WattRoom as it is now, in fresh
  screenshots of the app: a crew on a road in the 3D world, the next blocks
  painted on the road, your ghost, gears and the phone as a remote, and races
  from the session picker.
- Opening a voice channel or session on a second device while another of yours is in voice no longer joins the call twice: the second device becomes a controller with the remote and no microphone, camera or sound, and "Use this device for voice" moves your voice to it in one tap, from either device.
- Roads are out of beta. In SIM, on a road, a race or a free ride's grade,
  your trainer now resists with the same air your speed on the road is
  worked out from. Fast riding on the flat gets lighter: about a fifth less
  resistance at 35 km/h.
- The mid-ride Sound sheet rises from the sidebar beside the ride instead of dimming it, in two columns that fit a 900 px window: what you send and your devices on the left, the mix and the riders on the right, with one Reset all for the riders.
- . , + - and = now shift gears during a ride, so a soundboard pad can no
  longer take them. A pad already on one keeps it and fires on it outside a
  ride.

### Fixed

- On a flat ride at a desk, tapping the bias − or + trims the target again instead of turning the bike computer's page.
- The desktop app's microphone, camera and speaker pickers list your devices instead of only "System default".
- On a ride without the world, your numbers and the crew's tiles sit side by side, each panel its own size, instead of stretching across a wide window with empty bands. Each block on the interval graph now shows its target watts and length, and the header no longer repeats the workout in a strip of its own.
- On a phone beside a session, the roadside deck stays clear of the jukebox's player: the page stops above it, so every cheer, the bottle and the chalk stamps stay in reach while a track plays.
- The phone remote's Easier and Harder trim an ERG ride on your other screen, and holding Talk lets the crew hear you in either voice mode, opening a muted mic for as long as you hold it.
- A race's game card no longer sits as a panel inside a panel on the flat ride view, and the team-car radio's label matches the ride's other labels.
- A free ride that took "Ride it again" at the end of a road saves again. Its
  new lap began at the road's far end, and the save refused it.
- Starting or joining a session, a solo ride or a ramp test no longer turns the app dark: the ride keeps your light or dark scheme. TV mode and the HUD stay dark.
- Your best on a road is the ride that reached its end first: riding on past the end, or turning back for another lap, no longer costs a ride its best.
- On a looped road, the roadside chalks this lap or the next. Two spectators
  could hold all twelve stamps for a whole ride by painting laps ahead.
- A route file with a position off the globe is refused as too long, saying
  the file is at fault. The importer used to stall and then say the failure
  was ours.
- A ride posted to Strava links only to wattroom.ch, no longer to the crew's own page, and says "Ridden with <crew> on wattroom.ch".
- A quiet mic is heard at its usual level from the first word of a call: voice lifts it to where your last call settled while the browser's gain catches up.

### Security

- A game asked for on a road no longer opens over a workout another rider
  picked while its road loaded, nor starts inside a session someone else
  coaches.
- A rider you hid no longer reaches you through roadside chalk or by
  rewriting their old direct messages to you.
- An MP3 whose tag is built to be slow to read can no longer stall the server.
  The tag is read before the upload takes a database connection, and a tag of
  more than 256 frames, or with a genre over 256 bytes, leaves the title to the
  filename.
- Saving an outfit, buying or giving back an item, hiding a rider and pulling
  from intervals.icu each have a ceiling per account now, so one account
  looping them can no longer fill the database or flood another rider's
  lists. Looks nobody has worn for a month are swept.
- A route you ride with your crew now keeps its first and last 1,000 m to you
  (it was 400 m), the same distance as every other private-end rule.
- Session emails, calendar feeds and Strava titles name a route ride by its
  length alone ("Route ride · 52.9 km"), so they never carry a place once a
  route's generated name can name one.
- A road ride saved without its place on the road (no distance recorded, or
  its route since deleted) goes to Strava as "Route ride" too, never under
  the route's name.
- A personal token, which is how a coach's AI reads your rides, no longer sees
  which of your routes a ride was on or the name you gave that route. Only your
  own signed-in list shows them.

## [2026.10.3] - 2026-10-25

### Added

- Build a workout from the session picker: the editor returns you to the voice channel with the picker open on it, one tap from Start.
- A free ride warms up and cools down: Warm up (40 → 70 % FTP) or Cool down (to 35 % FTP) over 5 or 10 minutes at a tap, then carries on where the ramp ended.
- The floating HUD shows your cadence and heart rate beside the time left, or beside the grade on a road.
- The HUD shows your power zone as a seven-segment strip with the time you
  have held it, stacks target, cadence and heart rate beside the watts, and
  marks heart rate's zone when you have set an LTHR. The desktop shell's HUD
  window is 20 px taller for it and opens in your colour identity.
- Workout road steps ride the road in SIM, keep their time untargeted and unscored, and return to ERG for the next target.

### Changed

- A ride on a desk or laptop is drawn at the mockups' sizes: smaller numbers, words and buttons, more room for the road. The sidebar, the people column and right-click menus keep their desk sizes in the dark riding scheme. TV mode, the HUD and phones keep their large sizes.
- The public site calls a crew's written channels chat channels, the word the app uses.
- Self-hosting: Strava now needs `WATTROOM_TOKEN_KEY`; set it before upgrading. Without it the server still boots but offers no Strava sign-in or connection, and tokens stored in the clear are no longer read, so riders reconnect. The plaintext-token gauge and its alerts `WattroomPlaintextRefreshTokens` and `WattroomTokenSealCountStale` are gone.

### Fixed

- The closing card's XP line says what your streak counts, your own weeks, instead of what it doesn't.
- A free ride with no world keeps its Skyline pinned at the bottom of the screen instead of floating under the panels.
- Home says what each ride door does instead of who doesn't see it, and the voice-channel line no longer reads as if nobody is riding while a session runs.
- On a ride the jukebox in the people column is a seat: the picture and one line (title, who queued it, how many are next), with the crew straight under it. Its transport, volume, search, queue and playlists open from that line over the crew, with no live-power colour on its progress bar. At the desk nothing changes.
- Outside a ride, the people column folds the crew members who are not in the voice channel into one closed "rest of the crew" row, so the people here and the jukebox queue keep the height.
- A rider on a lossy Wi-Fi link stays on the voice channel's roster through a few seconds' stall instead of flickering off and back while their voice carries on.
- A session ride no longer overlaps slot 1 beside a road, keeps its panels 16 px in from the sidebar on the flat surface, shows the road crew's names in full, and keeps the heart-rate button beside the bias trim.
- The soundboard widens from its right edge with the pads filling the width, its header buttons are full-size, and who fired which sound shows under the Soundboard button while it plays.
- Watching a session keeps your own theme and text size until you join the ride, and a rider's menu mid-ride is solid, so the words behind it stay hidden.
- A screen share or cam on the stage in full screen now has an Exit full screen button; before, only Escape got you out.
- A rider whose connection stalls while their voice still comes through stays on the voice channel's roster, marked "voice only", instead of vanishing.
- A rider's Volume, the mixer's rider list and the soundboard fader now say "yours only", so turning someone down plainly changes only what you hear.
- A long ride in the 3D world holds only the ground and dressing around you in memory, however far you ride: two hours used to grow the page by about half a megabyte a kilometre.

## [2026.10.2] - 2026-10-16

### Added

- The climb card slides in, a red flag marks the last kilometre to the top, and a strip above the Skyline celebrates a summit, with confetti at HC and category I.
- On a road, the bike computer has a MAP page: the road from above, its climbs in the grade ramp and your dot on it. M opens it.
- The count-in over the world opens with a heli shot from the first climb's top down to a new START arch, and the digit hangs on its banner; with reduced motion it is one still frame.
- A road ridden in the world ends under a FINISH arch at its last metre.
- The first-run card's third step is "Ride your first road": three lines say how to read it, then it opens a short built-in road on the simulated trainer.
- A free ride, on a road or in a voice channel, has the ⚑ and TV mode in its control row, as a workout ride does.
- The ride narrator announces riders joining and leaving and an armed sprint, and the zone shows as a digit on the ground ring and in the crew rows, with initials on the crew dots.
- A route's page rides its own workout (**Ride its workout**), and a leg's summary offers the next leg when the route runs on.
- A second screen of yours that sees the trainer held elsewhere can be its remote: Talk, Easier and Harder from a 2×4 grid of big buttons, with the gear shown back.
- Ride in 3D: turn the world on in Settings → Appearance or mid-ride. A road ride opens on the flat road until you do, and one tap switches back.
- Ride keys: 1-4 pick a camera, H toggles a clean view that is remembered on
  this device, and ? lists every key on the ride. M and O answer with a hint
  until the MAP page and snap arrive.
- A screen reader now hears a ride: blocks, climbs, kilometres to the top and the summit, and the S key speaks your km, grade, watts and zone.
- Before your first ride on a road, one card asks for your rider's build, height and skin tone. Skip it as easily as you save it; it never comes back.
- Roads, in beta: import a GPX, TCX or FIT route and ride it from the importer, the route page or the Ride card, alone or in a voice channel. How a road feels on your trainer is still being tuned on real hardware.
- The phone remote pauses and resumes a solo ride: the clock, score and trainer target wait until Resume.
- A route page offers **Workout on it**: pick any workout from your shelf or the library, and it opens on that road at the start Terrain Match picks.
- One World control under Settings › Appearance › Advanced: Full, Steady, Light or Flat, remembered per device; reduced motion opens on Flat with one tap to a steady camera.

### Changed

- A road's signs and KOM arches draw in two batches instead of up to eight draws each, so a climb full of hairpin numbers stays inside the world's draw budget.
- A ride with no road rides in the same panels as the world: one full-width top panel, the watts once in the bike computer's head, the bias trim and graph in panels.
- A free ride — on one of your roads at Ride, or in a voice channel — rides the riding surface a workout has: the road line, how the trainer rides it and the clock in one band with Road | Watts, Easier, Harder and End ride in its row; the bike computer with your 3 s power as the one watts figure; the world where your device draws it; the Skyline on screen. The 0–300 W target track and the teaching lines are gone.
- On a phone the riding screen is one column of full-width panels with the power centred, and a road ride draws its world as a band.
- A hidden stretch's ground relief is keyed by its own secret in its own frame, blending into the public ground at its edges.
- On a road ride the crew list shows you and the 3 nearest riders while the bunch is steady, and a bike-computer field that has not changed for 20 s dims.
- A ride's page now has the closing card's header and number tiles: Share, the poster or ride card, and Export sit on one row, with Delete ride last after a separator.
- The ride's status lines come from one copy module: a quiet trainer reads "Your trainer went quiet." with a Reconnect trainer button, and a released guard reads "Trainer released for 10 s, spin up."
- W/kg sits beside the watts on the ride screen, and NEXT reads the same on every surface.
- A road free ride's closing card now fills only Done; "Carry on from km … next time" sits beside "See your ride" as a secondary button.
- The card that closes a crew session now fills the content column beside the sidebar instead of covering the whole window, and its left column ends where its content does.
- The public site no longer glows outside the landing hero: the game-mode traces, the FTP and sprint demos and the online dot are flat.
- The figure's eight skin swatches now span the full Monk Skin Tone Scale, lighter at one end and darker at the other.
- The Workouts page puts its search on its own row, and it finds your routes as well as your workouts; each shelf has one header row with its buttons, and an empty one says what lands there in one line.

### Removed

- Personal-token tooling: the ride list, the ride detail and the MCP `list_rides` tool no longer carry `room`; read `inSession`, the same flag, which shipped beside it in 2026.10.1.

### Fixed

- Miami Nights, Miami Day and Tron Ice draw their watt clear of the zone colours, so a Z6 or Z3 bar no longer reads as live data.
- The chase camera sits a little further back and its field of view widens by at most 4° with speed, so your rider fills at most 30 % of the frame.
- The flat road at 1280 × 720 names the next block ("Sprint · 15 s") instead of "S.", and the bike computer no longer leaves an empty band under its head.
- A free ride's sidebar and jukebox headings stay on one line while you pedal, and the jukebox search reads at the riding size.
- A free ride's heart-rate share is one button instead of a sentence, the climb page's title stays on one line, and its page arrows are the full 44 px.
- On a voice channel's free ride, a greyed "Ride a workout" now says "Pair your trainer first" beside it.
- The import page's drop card has a title and left-aligned copy like its design target, and the phone title no longer wraps badly.
- Riders' jerseys fit in the world: the hem ends on the shorts instead of flaring over the saddle, the shoulders sit flush, and a bottle's cap no longer reads as an open sock.
- A right-click menu opened just after scrolling a list stays open instead of closing at once.
- The words on a ride's buttons (End ride, Easier, Harder, TV, +1 min, Skip block, Cancel) are 24 px, readable from the saddle.
- The road-end card's title opens the road's page again.
- The sidebar's Direct messages chevron lines up with the voice channels' chevrons, and the people in a voice channel sit under its name.
- At the start of a ride on a road, the Skyline's profile now starts at the panel's left edge instead of leaving an empty band, and your dot walks its first half kilometre.
- A retaining wall or steep ground face in the world reads as stone, not as meadow stretched down a cliff.
- A spectator beside a session sees the cheers once, on the roadside deck; riders keep theirs in the people column.
- A road's valley side carries a white post every 25 m wherever the ground falls away, so a climb's stacked switchback legs read as road from below.
- The slope between stacked switchback legs is grass and trees with rock outcrops, no longer one bare grey wall beside the road.
- Clocks, watts and every other number now keep their width as their digits change, instead of shifting on each tick.
- TV mode shows your watts once, large, with W/kg and your zone beside the block, what comes next and a 3-2-1 count; the workout graph is a slim band along the bottom, and the exit button sits in the top row, readable from the sofa.
- The world capture frames draw the rider alone, with no stand-in beside them.
- Far props fog the way the ground does, and flags, signposts and wayside crosses fade out of your sightline like trees.

## [2026.10.1] - 2026-10-11

### Added

- Rides now earn Batzen, WattRoom's currency for the cosmetics garage that
  is coming. One Batzen is one minute ridden at your own FTP, up to 180 a
  day, and 1.2 × as many in a group session. Every account starts with 100.
  Riders who were already riding before this release get a one-time grant
  from their past rides, up to 1,500. Batzen can only be earned by riding,
  never bought, and your data export now lists them.
- Your numbers under the power gauge are now a bike computer with two pages. RIDE shows your power (a 3-second average), cadence, heart rate, W/kg and, where they apply, grade, gear and execution. POWER shows your 3, 10 and 30-second power, the block against its target, NormPower, Intensity, your work so far as XP (1 kJ is 1 XP), Load and your time in each zone. Turn the page with ← and →, a tap on the panel, or a dot. Every ride starts on RIDE, and the TV shows the same pages at three-metre size.
- A session on a road now draws the whole bunch in the world, not just you: everyone who joined rides in formation around you, the front row swaps every two minutes, a rider who stops pulls over and the team car tows them back, and the coach wears a violet chevron — or drives the team car when they ride without a trainer.
- Cheer one rider on the road: right-click a crewmate riding the session and cheer them. A thumbs-up shows over their head, and their tail light blinks for 10 seconds (steady if the device asks for reduced motion). A cheer pays nothing, and it never reaches anyone you or they have hidden.
- On a road with a classified climb, your bike computer gains a CLIMB page. It shows which climb of how many and its class, how far and how much height to the top, and the average gradient left, above a profile of the climb with your dot on it. On a free or route ride it opens by itself as the climb begins, with a short sound, and a second sound marks the top. In a workout or a session it stays on your workout's numbers, and the climb's class sits beside the page's name, one tap away. The road line at the top of a road ride now names the next climb ahead instead of the top of the one you are on. Riding in the world, while a workout asks a target, the Skyline below draws the climb in place of the profile, and the world now needs a window at least 860 px tall, up from 820.
- In the desktop app, the Dock icon on a Mac shows how many things are
  waiting for you: unread chat lines, unread conversations and friend
  requests. It is the same count the sidebar shows. On Windows the taskbar
  icon gets a dot, and on Linux the launcher gets the count where your
  desktop supports it. This needs the next desktop app update.
- You can import a route from a Garmin `.fit` course, the same way as from a `.gpx` or `.tcx`. A course exported from Strava stays private to you, as Strava's GPX exports already do.
- Games on a road ride their own pace: the bunch rides Backyard and Collective Ramp's line, or the middle of Floor is Lava's called zone. Backyard Ramp's next round waits under an arch on the road. In Collective Ramp a fog sea rises out of the valleys round by round. A rider a game puts out stands at the next hairpin, and the cowbell rings as the bunch rides past.
- You can hide a rider, from their card or from the menu on their name. A
  hidden rider can no longer message you, ask to be your friend, or reach
  you with cheers, pokes or reactions, and you no longer reach them; they
  are not told. In a crew you share you still ride together — an admin can
  remove a member. Settings → Notifications lists the riders you hid and
  shows any of them again, and your data export includes the list.
- Heart-rate hold: a steady step with a heart-rate band can now hold it. Tick "Hold my heart rate in this band" in the workout editor, and on a solo ride the trainer moves your watts slowly, by at most 2 % of FTP a minute and never more than 10 % either way, to keep you in the band. A ceiling alone only ever lowers the watts. If your strap stops reading, the watts stay where they are and the ride says so. A hold is never scored and rides alone: a session will not start a workout that has one.
- Pull your planned week from intervals.icu into Import a workout. The next seven days of planned workouts arrive as a list, each previewed and saved like a `.zwo` you picked, with anything WattRoom could not carry said. WattRoom asks intervals.icu for your calendar only, keeps no access and stores nothing until you save. Offered where the server has an intervals.icu client (`WATTROOM_OAUTH_INTERVALS_ID` and `_SECRET`).
- On a road, the riders nearest you and anyone talking carry a name tag with their level, every rider whose numbers you can see wears a thin live-zone ring, and a game that hides the meter hides the rings too.
- Riders in the world wear their outfit, its jersey pattern and colours included, and a rider who chose none gets a look of their own.
- Ride your own workout in a voice channel, beside whatever session is running there: on the channel's Training page, "Ride a workout" opens the same picker, and the workout runs the way a ride alone does — a 3 s count-in, your own clock with +1 min and Skip block — and saves and scores like one. The call sees your live numbers, never the workout. Nothing of it counts toward the session, and joining the session saves it first.
- The server now keeps when your weight last changed and when you last confirmed it. The voice channel's roster says where your FTP and weight came from. Together these let a race tell a settled number from a guess or last week's change.
- In a race, the bike computer has a RACE page: how far ahead of or behind your Category's par you are, and your place among the riders of your Category. A team-car radio line in the ride's header calls the race — the neutral zone, km 0, a hold, the kilometres to the line, the finish — at most once every 20 seconds.
- /ride opens on a Ride card: choose Free ride or Workout, then the road it rides — your last road comes back by itself, with where to start and how the grade will feel — and a free ride on one of your roads now starts right there. The page fills the window instead of a narrow centred column.
- If you're in a crew, /ride and Home now offer two equal choices: ride
  alone, or ride in your crew's lounge where they can drop in. The lounge is
  the voice channel you last rode in for that crew, or its first one. It
  opens with your mic off, shows who is there now, and says once who sees
  your numbers. Riding alone stays one tap and shows nobody. The last choice
  leads next time, and a rider in several crews picks the crew once.
- A ride on a road comes out as a poster. Its downloadable card draws the road
  you rode — the climbs and descents over the distance, painted with the zone
  you were in on each stretch — under the route's generated name, with a line
  saying where the heights came from. The button on the ride's page says
  "Download the poster" for such a ride.
- Every ride you save now remembers how you rode it — a free ride, a
  workout or a game — and the weight you had set that day (never a
  default one), and your data export includes both. It is ready for rides
  on your own routes, which will show their distance and climbing in your
  history.
- A workout ridden on a route whose blocks run by the clock now says so beside its target: "ERG: the road is scenery". The trainer holds your watts, and the road is only shown.
- Ride one of your roads with your crew. The session picker gains a Roads tab
  next to Workouts and Games: filter your routes by distance, climbing and
  time, choose the whole road, one of its climbs or a start km, and start or
  plan it. The crew rides the road's own workout, ERG by its grade. A workout
  can take a road too, and a route from Strava stays yours alone. Racing a
  road arrives with races. For now it sits behind the same switch as the
  other route rides.
- Spectators at the roadside can chalk the next climb with one of six stamps (an arrow, a heart, Allez, Hopp, a cowbell, or a riding rider's initial), and the riders see it on the road as they climb.
- The roadside. Every cheer row now ends in a cowbell (any one rider hears at
  most 12 a minute, however hard the crowd rings), and anyone watching a
  session — on a phone beside the bike, at a desk, or knocked out of Backyard
  Ramp or Floor is Lava — can hand a rider in it a bottle. The bottle waits on
  the rider's screen until the ride next eases off, so it never lands in the
  middle of an effort, a game's included. Riders a game puts out are told
  they are at the roadside, with the deck right there. Nothing a spectator
  does ever touches anyone's trainer.
- On phones, cheers and the other cues are heard from the first tap. A
  phone used to stay silent however much you tapped until something else
  unlocked its sound.
- Operators: `/metrics` has `wattroom_room_spectators`, the sockets watching
  a running session without riding it, beside `wattroom_room_riding`.
- A route's page now shows every ride you have made of it at its average speed, by date. Timed rides are solid dots, and rides done together or in ERG are hollow. A trend line runs through your timed rides, and your best time up each climb is listed.
- Import a route. Workouts › Import now takes a `.gpx` or `.tcx` file and
  shows what it became before anything is stored: the road from above, its
  profile and classed climbs, how long it rides at your pace and at the
  reference pace, what was fixed on the way, and the generated name it goes
  out under — with your own name for it, which only you see. Save keeps it on
  your routes; riding it arrives with route rides.
- Your routes have a home. Workouts lists the routes you imported, and each
  one opens on its own page: its map (only you ever see it), its profile and
  climbs, your own name for it, and Delete — which asks first, since a crew's
  plan that carries the route loses its road. Your rides keep theirs.
- The server can now keep riders' routes (GPX and TCX), ready for importing
  a route in the app. A route's map and its full road, with every turn and
  its height above sea, are sealed with `WATTROOM_TOKEN_KEY`, and only its
  owner can open them. A server without that key keeps only a route's
  heights, measured from its start, and never its map. An account keeps up
  to 200 routes, adding at most 10 a minute. Deleting a route or the account
  erases it, and the data export now includes each route as a GPX file. If
  you rotate the key, run `/wattroom reseal-routes` once with the old key in
  `WATTROOM_TOKEN_KEY_PREVIOUS`; deploy/README.md has the steps.
- A ride in a crew session on a road now keeps its road, the way a solo road
  ride does. The ride page shows the road's name, the distance you covered
  and what you climbed, and the ride appears among that road's attempts as
  ridden together. A ride the bunch towed you along still never times a
  climb.
- A workout ridden on one of your roads now shows the road ahead at the bottom of the screen, where the interval graph was, and on the TV: its steepness, its climbs and your dot. Where the road decides when a block ends, the blocks run along it in their zone colours.
- Riding a road now shows the road ahead under your numbers: the next kilometres shaded by steepness, each classified climb marked where it tops out, and your dot moving along it. It looks further ahead the faster you go, and for a rider who asked for less motion it moves once a second.
- /ride offers three games you can play alone: Watt Golf, Floor is Lava and
  Backyard Ramp. One tap opens your crew's lounge with your mic off and starts
  the game there with you as its coach. Anyone who opens the channel can join
  in, and its ride and recap are kept like any session's. Alone, a game shows
  your own score; medals still need three riders. Without a crew the games
  show, disabled, with a link to start one.
- Rides now earn the Swiss calendar's items for the garage that is coming.
  Three rides inside a window earn its item: Räppli confetti in Fasnacht
  week, the Treichel cowbell around 1 March, Spring meadow socks in
  Sechseläuten week, the Längster Tag cap around 21 June, the paper lampion
  around 1 August, the Alpabzug flower crown in September and October, the
  Samichlaus hood around 6 December and the Längste Nacht gilet around
  21 December. Every window comes back each year, so missing one costs you
  a year's wait, never the item. None of them can be bought.
- The server can now sell wardrobe items for Batzen, undo a purchase within
  10 minutes if the item has not been worn on a ride yet, and save the outfit
  you wear, which may only use items you own. If you cannot afford an item,
  it says how many rides like your last one you need. The garage screen that
  uses this is still to come.

### Changed

- Appearance in settings lines its theme cards up with the scheme and road buttons, so every row starts at the same place.
- The card after a ride uses the whole width of the page. Its buttons sit
  beside the title, so See your ride and Done no longer hide below the fold.
  Six tiles with the ride page's numbers sit under the title, and on a wide
  screen the power trace and the zones stand to the left of the rest. A free
  ride on a road now closes on the same card, and a session's card lists who
  rode with you again.
- Desktop app: closing the window now keeps WattRoom running in the menu bar or tray, the way Discord and Slack do, so messages and session reminders still reach you. Closing it takes you out of voice and turns off your mic, camera and screen share, but a ride in progress keeps going. Quit with ⌘Q or from the tray. Started at login, the app now loads in the background, so it is ready the moment you open it. (Needs the next desktop app update.)
- Your conversation list updates the moment a message, an edit, a reaction
  or a poke arrives, and a thread you read on one device clears its dot on
  the others at once. Each open tab used to re-read the list every ten
  seconds, even mid-ride; now it only asks when something changed.
- The world draws every rider as a dressed figure on a road bike — helmet, kit, drop bars and spoked wheels — instead of the clay rider. Legs turn at the rider's cadence, and riders sit or stand by their effort.
- Conifer stands now line the road, trees grow in groups, and houses stand in small clusters.
- On high-refresh displays WattRoom now stays under a fifth of the graphics
  chip while someone rides, while a screen is shared and during your own
  ride; on a 165 Hz 5K monitor a shared screen took 40%. To get there, the
  riding bars, the breathing logo and the speaking pulse update about 22
  times a second instead of on every frame, the watts number glides to each
  reading in a quarter second instead of half, and the stage's zoom controls
  sit on a plain dark pill rather than a blurred one.
- Home's list of planned sessions is now This week: today and the next six
  days under their own day headings, each row showing the time, the crew
  and channel, and how many said they are in. A session riding right now in
  one of your crews sits among today's with a green dot. With nothing this
  week, the next planned session shows under Next.
- Home now reads top to bottom: your greeting, one row of actions, the set-up card while steps remain, your four numbers, then This week beside who is around and your recent rides. "Start a crew" is offered once, and the desktop-app offer moved to the foot of the page.
- The HUD in a browser tab scales to the window: on a second screen the watts fill about a quarter of the height and every word is readable from the saddle, while the desktop app's small floating window looks as before. On a road ride the HUD names the road: “Free ride · <road>”.
- In a session on a road, a KOM sprint now rides the climb itself: a geared rider's trainer feels the road's grade under their place in the bunch rather than their own sprint grade, and a single-speed rider still holds 2 × FTP. If the connection drops, the grade eases back to flat after five seconds instead of holding the last climb.
- The WattRoom mark is violet throughout, no longer fading to magenta, so magenta only marks live data.
- A long road's world opens sooner. The work it did over the whole route
  before the first frame (the riding clock, the village sites, the horizon's
  bearings and the route's smoothing) is about 45 % cheaper on a 124 km loop,
  and the world it builds is the same, bench for bench.
- Animations now share one set of speeds and curves. Every bar that follows
  live numbers settles at the same pace. The side sheet, the menu drawer and
  riders joining or leaving a voice channel arrive and leave the same way,
  and a rider who asked their system for reduced motion still sees none of
  it.
- The privacy policy now says what a flag report keeps, that a copy without your name becomes a public GitHub issue, and that deleting your account removes the report but not that issue.
- The privacy policy now names intervals.icu: what a pull of your planned week reads, that the token is dropped at once and nothing is kept, and the one short-lived cookie it sets.
- The world behind a ride is now an Alpine blue hour lit by the sky alone: a cool blue sky with a thin peach band on the horizon, no warm side-light, and a dusk that deepens as the ride goes on until the first stars come out at its end. Your trail and zone ring keep your theme's colours.
- The top of the ride screen now leads with how long is left in the block,
  in big numbers. Next to it you get your target with the range that counts
  as on target ("262 W · 249–275"), which rep of an interval set you are on,
  and a larger "next" line. For the first six seconds of each block it also
  shows how the previous block went: your average and the share of it you
  held on target.
- Riding a road in the world, your numbers sit in flat panels at the riding sizes around the road ahead: the workout's band at the top with its controls, the bike computer with your 3 s power, W/kg and zone at the left, the Skyline along the bottom. A session folds the people column away so the world keeps its width, and a sprint shows as a card beside the road. A window too short for all of that rides the flat road and says why.
- A road is drawn the same way everywhere — on its page, in the importer and when you plan a session: the map in its own panel with start, finish and km markers and its climbs in the grade colours, and the profile filled by grade with a badge over every climb, its kilometres and heights, and a legend.
- The road looks like a road: grey asphalt with a fine grain, flat lines, a gravel shoulder and a green verge, and nothing on it glows.
- A route's page now shows the road on the left and how to ride it on the right. The road shows its stats (km, metres climbed, classed climbs, loop or point to point), the map, the profile, one table of its climbs with your best up each, and your best and last rides. How offers Ride it over the whole road, from where you left off, or from the foot of one climb. The card after a road ride links back to the road's page.
- Every list of your routes — the Workouts shelf, /ride's road picker, a workout's “on a route” and the session picker — shows the same row: the route's climbs as class chips, its length and climbing, whether you have ridden it or where you left off, and a Ride (or Carry on) that takes you straight onto it. A route's name always opens its page, and right-click offers Ride it, Open and Delete.
- AI tools connected through MCP now see a ride on one of your routes as
  "Route ride", with only that road's length and climbing. They never see the
  route's name, which is often a place. Flag reports also have your route
  names and anything that looks like a coordinate removed before they are
  saved or filed.
- While you ride, the sidebar reads at the bike computer's 24 px: its rows, section labels, the voice channel's session line and who is in it, and your name and buttons, with rows you can hit mid-pedal. Making a channel waits until you are off the bike.
- "Sign out everywhere else" in your profile settings now lists the
  personal tokens it leaves signed in, each with a Revoke button. Signing
  out never revokes tokens, so a coach's tools keep working. Now you can
  also see whether a session you didn't trust left a token behind, and
  revoke it on the spot.
- The public site no longer promises a WattRoom without roads, a world or avatars: routes you import (with their profile and climbs) are part of it now. It still says what holds today: no drafting, no power-ups, no subscription. The smart-trainer page says the free ride has held a set grade or set watts since 24 September 2026.
- With reduced motion switched on in your system settings, the road profile
  under a workout on a road no longer scrolls. It shows a fixed 2 km stretch
  that your dot moves across, and turns to the next stretch when you reach
  its end.
- The screen you ride in front of no longer shows riders' status lines. That
  covers the crew strip, the sprint takeover, the game panel, the session
  summary and the hand-off list. At three metres they crowded the numbers.
  Status lines still show everywhere else a rider's name does.
- The desktop app no longer puts an icon in the macOS menu bar; the Dock already opens and quits it. Settings → Notifications → This computer has a switch to show the icon again, on every platform. On Windows and Linux the icon stays on by default, and turning it off makes closing the window quit WattRoom.
- A ride on a long route now starts as fast as one on a short route: the world's trees, houses and roadside pieces are placed around you as you ride, instead of along the whole route before the first frame.
- The 3D ride world (still behind its flag) draws the ground and road around
  you as you ride instead of the whole route's in every frame: the road and
  the detailed ground within 4 km, plainer ground out to 10 km, the far part
  built on a background thread. The busiest frame of the test loop drops
  from over 400,000 triangles to about 250,000, and a long route's ground no
  longer stops 1.4 km from the road.

### Deprecated

- For scripts and AI tools that read your rides with a personal token: a ride now says `inSession` when it was ridden in a crew session, in the ride list, the ride page and the MCP `list_rides` tool. The old `room` flag gives the same answer for one more release and is then removed, so move your tooling over now.

### Fixed

- Settings → Appearance lines its rows up on one label column, and the light theme family is called Light, not White.
- Away ends your screen share for everyone in the call. In the desktop app the share bar went off while crewmates still saw your screen.
- Riders side by side on a shared road wear clearly different jerseys, the same on every screen.
- Link previews in chat no longer push the conversation around while they load. A link shows as plain text until its preview is ready, a slow preview never holds a grey placeholder, and a link posted again does not draw a second card.
- Your best time up a climb now shows for a climb at the very start of a route, as on any route imported from a climb's foot. Until now those climbs were never timed.
- The closing card now reads the XP the ride put on your account, streak bonus included, so it matches the ride page instead of running 25 XP short.
- A coach riding a road session without a trainer now rides in the team car on their own screen too: their figure no longer stands on the road beside the car, and only one violet chevron shows.
- The right-click and long-press menu is drawn flat, on the panel's own hairline, with no drop shadow.
- The count-in digit is no longer drawn in the magenta watt accent with a glow.
  It counts down to the start rather than showing a measured reading, so it is
  now plain ink, and the watt accent stays on your live power.
- On a Mac, ⌘W closes the desktop app's window again, and clicking the
  WattRoom icon in the menu bar opens its menu instead of just raising the
  window. Clicking a message notification now opens that conversation, even
  one that has sat in Notification Center for a while. Before, it only
  brought the app forward.
- On Windows and Linux, the desktop app answers Ctrl+= and Ctrl+Plus to
  zoom in, Ctrl+Minus to zoom out, Ctrl+0 to reset, Ctrl+R to reload and
  Ctrl+W to close, as a browser does. Before, none of those did anything
  there. Ctrl+= zooms in on a Mac too.
- In the desktop app, right-clicking in the chat box or on selected text
  opens the usual Cut, Copy, Paste and Select All menu, with spelling
  suggestions where the system offers them. Before, a right-click there
  did nothing.
- The DJ trophy now counts only tracks that actually played. A track needs
  at least a minute of real play (pauses don't count), and an uploaded track
  also has to play to within five seconds of its end. Before, the client
  simply reporting "ended" earned the credit, so the trophy could be farmed
  by queueing a track and ending it at once. The queue still moves on
  exactly as before, and trophies already earned stay earned.
- The workout editor's cadence and heart-rate bands toggle and its Discard are big enough to hit with a fingertip.
- Floating panels (pickers, dialogs, toasts, menus, the soundboard and the drawers) no longer cast a drop shadow, so they read like every other panel: a hairline and a fill.
- On a ride, the people column puts the jukebox on top and the crew under it, with no empty gap between them.
- The free ride now says what each mode does: grade is the free ride without ERG, where you set the slope and shift your own gears, and watts has the trainer hold your power whatever your cadence. On a one-gear setup (a Zwift Cog) it opens in watts, since the slope has no range there, with grade still one tap away. The Equipment setting now reads "One gear (Zwift Cog), or don't make me shift".
- If your trainer reconnects during a free ride on a grade, it goes back to
  your grade. Before, it came back flat.
- In a game on a road, a rider back from a rest rides back into the bunch on their own; the team car tows only in bunch rides and ERG sessions.
- WattRoom uses far less of your graphics chip while someone rides, while a
  session runs, while a screen share is on the stage and during your own
  ride. On a MacBook these screens took 20–45% of the GPU; now each stays
  near 10–15%. Nothing looks different: the glowing riding bars, the
  breathing logo, the gliding watts number and the stage's blurred zoom
  controls are drawn the same way, just no longer redrawn from scratch on
  every frame.
- Minutes that reach a group ride after it was first saved now earn the group session's × 1.2 Batzen, as the rest of the ride did. Before, they could be paid as if you had ridden alone.
- Riding in the world, your W/kg now stays beside your 3 s power up to 999 W, instead of dropping under it once you pass 100 W.
- An empty ride history now says it in one line, the same one Home uses, with a single Ride solo button, instead of apologising across three.
- The Rides page's FTP card is as tall as its content, and with too little history to draw it sits under the power-by-duration chart instead of stretching to the chart beside it.
- The horizon's ridges blend their rock and snow colours over a height band, so a peak no longer draws a vertical streak where it crosses the snowline.
- The mountains on the horizon now rise where you ride toward most of the time: a road ridden partly westward no longer pulls its main peak toward the wrong side of the sky.
- A heart-rate hold whose strap goes quiet now says it has lost your heart rate after three seconds and holds its watts, instead of steering on the last number it heard. A heart rate your trainer stops relaying also leaves the screen instead of staying there.
- The HUD in a tab on a second screen centres its numbers as one block, with the watts about a quarter of the screen's height and the ride's clock as large as on the TV; a road's name wraps onto a second line instead of being cut short.
- The import page's drop card now lines up with the page title, so its left edge sits on the same line as the title and the sections below it.
- Before you pair anything that measures power, the big power readout in a
  voice channel no longer shows a glowing 0 as if it were measuring you. It
  shows a dash and "no trainer — pair one to see your watts", on the desktop,
  on a phone following you, in a free ride and in TV mode. A trainer or power
  meter paired on another of your screens counts.
- The "try the sprint" game on the home page no longer flashes its frame on
  and off while you wait for the go. The frame turns pink and stays that way
  until the sprint starts.
- The mobile drawer, the round open-navigation button and the landing page's phone menu no longer cast a shadow, like every other panel.
- For self-hosters: the server's once-a-minute check that the voice server is up no longer gets a refusal from LiveKit each time. Before, it logged a "permissions denied" line every minute, and it could not tell a working LiveKit from one with a wrong API key.
- A context menu, rider card, confirm dialog or toast that opens mid-ride now stays dark in the light scheme instead of drawing white over the riding view.
- When every cue fires at once with a soundboard clip at its loudest, the
  sound no longer clips on your speakers. A limiter now holds the mix under
  full scale, and it changes nothing that was already quieter than that.
- The mixer's Advanced fold and its "My voice ducks it too" checkbox are now at least 24 px to hit, so a tap on a phone or a laptop lands on the first try.
- Numbers now share one typeface everywhere, including ride rows, track
  lengths, ping, XP and kJ totals, game timers, execution percentages and the
  jukebox's vote counts. About thirty of them were still drawn in your
  system's monospace font beside the app's own numbers.
- A road ride's page gives the same distance as its Rides row: the server's replay of the ride.
- A voice channel's people column is riding size while you ride: the cheers, the soundboard and the jukebox's controls are 44 px targets, and the jukebox's search field reads "Search or paste a link…" in full.
- The jukebox's Playlists and Just played toggles are big enough to hit with a thumb or a fingertip.
- The Rides page's power-by-duration chart no longer overlaps its duration groups on a phone, keeps its first bar whole, and puts the mid-line's watt label beside the bars instead of on them.
- A voice channel's right rail reads at riding size while you ride: labels, rider names and the jukebox's track lines are large, and the desk teaching sentences are gone.
- Every slider — the mixer, the voice gate, volume faders — is now 24 px tall, so it clears the minimum tap target instead of sitting 4 px under it.
- The Rides page's records charts, best power by duration and FTP over the last year, now draw in the violet neon of the rest of the records instead of the Z2 zone blue, so a zone colour no longer reads as a fixed decoration.
- A free ride on one of your roads is now called by the road's name on its
  page, in Rides and on Home, not "Free ride", and its "Against your best"
  sets it beside your best ride of that road, the route page's Best. Opened
  from the road's page (Best, Last or a climb's best time), its back link
  returns there.
- A rider's menu opened mid-ride now reads from the bike: large words and rows, the riding panel, and a place clear of the road ahead and of the tile it came from.
- On the Rides page, a ride row is as tall as what it holds: a one-line ride no longer sits over a blank band because its neighbour's title wrapped, and every row puts its figures and its share link in the same place.
- When a ride's row on History wraps onto a second line, "Share with friends" now starts on the same edge as the ride's name instead of 12 px in.
- If the server drops mid-ride and you tap back into your voice channel,
  the ride's status now stays on screen even when the channel's page can't
  load: the reconnect, how much riding this device is holding, and End ride.
  Before, only the page's load error showed there, while your trainer and
  the recording carried on unseen.
- Magenta and glow now stay with live numbers: the "riding now" bars are violet and unlit, the presence dots and floating buttons lose their glow, and the buttons that start or join a ride ("Join the ride", "Start a session", "Walk in") are framed in violet.
- The card after a free ride on a road ends on the time you rode, not 0:00.
- The first and last stretch of an imported road now feel as steep as they are: a steady climb no longer eases in over its opening 150 m, or flattens out over its last.
- A free ride on one of your roads is dark from the first stroke to End ride, sidebar included, as a workout ride is. A stray tap on the sidebar now asks before it leaves the ride, and the desktop app's floating numbers and the waiting of direct messages follow it too.
- Riding one of your roads opens on the Ride card with that road chosen, so its setup fills the page like any other ride's, instead of a narrow centred block.
- On a solo ride on your own road, the keys the hint names now shift: `.` `+` `=` Harder and `,` `-` Easier, and a clicker that sends them, as on every other ride.
- A road ride's setup says why Start riding is disabled before the trainer is paired, and says when the trainer is reconnecting.
- A route's page rides it: **Ride it** opens the road ride, and neither the route page nor the importer promises route rides or a route shelf any more — both have shipped. Saving a route says so once, in the page, instead of again in a toast.
- A session on a road reads "Road" in the sidebar, as it does above the ride,
  instead of the whole stored road's length beside the shorter stretch the
  session actually rides.
- The live session row under a voice channel in the sidebar is a full 24 px tap target and ends in an ellipsis when it runs long.
- On a short window, the power readout in a session no longer spreads over the header, where it blocked a tap on End and Hand off. If the window is too short for all of it, it now keeps the watts and trims the gauge below them.
- While you ride, the sidebar drops its desk teaching lines (joining a crew, messaging a friend, making a first channel, getting the desktop app); its rows stay where they are.
- A resistance change your trainer missed is sent again. When a write timed out or was refused, or the trainer dropped and reconnected mid-ride, a solo ride could leave the trainer on its old ERG target. That included the whole of the spin-out release and auto-pause, when you should be freewheeling.
- The Sound dialog's faders, gate slider and Done button are now 44 px to hit, and its microphone, camera and speakers pickers stack in one column, so no label wraps and no device name is cut to "System de…".
- Standalone text links — Home's All rides, the landing header's links, How group workouts work, and a ride page's Rides back link — are 24 px tall instead of 16–20, so they are easier to hit on a phone and a touch screen.
- On light themes, status words are now easy to read. This covers "on target"
  under the gauge, "in voice" and "voice reconnecting…", "gate open", "no
  signal" on a rider's tile, and the confirmations after a ramp test or a
  flag. They were drawn in the zone greens and ambers, which are too pale on
  a white page to read as small text. Dark themes look the same as before.
- In the workout editor a step's Delete sits last, after a divider, apart from the step's other actions.
- An uploaded ride that started more than a week before you saved it no
  longer counts toward your weekly streak. The ride is still kept, with its
  stats and XP. A ride saved the morning after, or any time the week after,
  counts as before.
- The big watts figure keeps one width as it changes: each digit sits in a cell of its own, so the number no longer shifts sideways from one second to the next, and a four-digit sprint stays inside its box instead of running off the edge.
- On a phone's Watch view, a rider tile's avatar no longer runs into the coach chip or the cadence and heart rate figures.
- In TV mode, the "FTP" label on the workout graph can now be read from the
  saddle. It was a tiny 9-pixel label, and it is now the same size as the
  TV's other labels.
- TV mode is readable from the saddle three metres away. Block time left is
  bigger, and so are cadence, heart rate, your crewmates' watts and every
  label. Nothing on the TV is now smaller than the size you can read at that
  distance on a 55-inch set.
- One tap of Harder or Easier moves a virtual gear by at most a step and a half, even when your trainer's reported speed makes no sense for the cadence. Before, a trainer reporting a crawl at a turning crank could turn a single shift into the heaviest resistance it can make.
- A voice channel's page is riding size while its session runs: the riders' names and numbers, Join the ride, Free ride, the trainer's buttons and the bottle read at 24 px or more from the saddle, and the layout and TV buttons are 44 px targets.
- A workout you saved now keeps Delete at the end of its card, after a
  divider, instead of between Edit and Ride.
- On a workout card, Edit, Save a copy and Delete now line up with the workout's name and length above them, instead of sitting 12 px in.
- The riding screen opens with the workout's name above the block, and Home's Recent rides rows lead with the ride's name, so the workout keeps its name from the picker to Home.
- With the world on, your numbers no longer get cut off beside the road. The ride's controls and your numbers now share the left column, each only as tall as it needs, so the whole bike computer page shows at 1440 × 900 and at 1280 × 720. Power now sits once, in the head above the computer.
- The 3D ride world (still behind its flag) draws the ride you are on. It
  builds from the road your ride carries instead of a made-up mountain pass,
  your rider stands where the ride's own distance puts you, and a solo ride
  shows only you, with no stand-in riders. A workout with no road keeps its
  usual screen, and your trail is a thin line on the road behind your wheel
  instead of a wall of light.
- When your trainer goes quiet, the ring under your wheels in the 3D world turns neutral and your trail stops, instead of keeping the zone colour and the glow of a ride that is no longer live.
- Outrun's hardest-effort colour (Zone 7) is no longer a near-twin of the live-data magenta: a sprint bar now reads as deep crimson, not as live watts. Miami's Zone 6 and Tron Ice's Zone 3, which sat just as close to their watt colour, moved off it too.

### Security

- A ride saved from the browser can no longer be used to farm XP. A ride that
  overlaps one already on your account is refused, since nobody rides two at
  once. Rides saved from the browser now pay at most 6,000 XP per UTC day,
  about six hours at 280 W, and deleting a ride no longer frees up room to
  post it again. No real ride comes near the limit, and rides saved from a
  live session don't count toward it.
- The app no longer lets just any inline script run. Only the handful of scripts WattRoom itself ships are allowed, each by its fingerprint, so a script slipped into a page is refused by the browser instead of running.
- The desktop app locks down three Electron switches (running as plain
  Node, `NODE_OPTIONS`, and the `--inspect` debugger) that let other
  software on the same computer run its own code as WattRoom and use the
  camera, microphone and Bluetooth access you gave WattRoom.
- Deleting your account now also deletes, from our server, the problem
  reports you sent with the in-app flag button: your name, the last two
  minutes of your ride and your own server log lines. Before, they stayed in
  the server's report file after your account was gone. Each report also
  opened or added to a public issue on GitHub, without your name. That issue
  stays, including the note you wrote, your browser, your trainer and the
  last two minutes of your ride. Reports sent before release 2026.09.146
  carry only a display name, which can't be tied to your account safely, so
  those stay on the server too.
- What you call a route stays yours. A workout built on one of your routes
  now goes out under the route's generated name ("Road · 52.9 km · 1,312 m")
  wherever someone else can read it — the session, the presence radar, the
  crew's calendar feed and emails, friends' shared rides, ride cards and the
  Strava title — so a name like "from home to …" no longer says where you live.
- A voice channel's session controls (pick, start, pause, end and the other coach controls)
  are now rate-limited on the server, like cheers and the jukebox already
  were: one rider can send the same control at most four times a second.
  Before, a misbehaving client could repeat a workout pick as fast as its
  connection allowed, and the server re-checked every one. Riding and
  coaching are unaffected, and a tap that comes too quickly now says so.

## [2026.09.147] - 2026-09-26

### Added

- wattroom.ch now explains itself. The new landing page has an FTP slider that shows one workout scaled to four riders, and a sprint you can play with your thumb. New pages cover:
  - group workouts with friends
  - the seven game modes
  - a free FTP ramp test, with an FTP and zones calculator
  - riding a smart trainer from the browser
  - self-hosting
  - honest comparisons with Zwift, TrainerRoad and MyWhoosh
  - a page in German.

### Changed

- The landing page arrives finished: it draws before any script runs, and search engines, AI search and link previews read the whole page instead of an empty frame. wattroom.ch now has a sitemap, and a mistyped address answers "not found" instead of a copy of the landing.

### Fixed

- A paused session that everyone has left now ends on its own after 10
  minutes, and saves everyone's ride. Before, it waited for the coach or an
  admin to come back and press End, kept the voice channel locked to everyone
  else in the meantime, and the next update threw the rides away.
- Strava uploads work again on servers that set `WATTROOM_TOKEN_KEY`. Once
  that key encrypted the stored Strava sign-ins, the uploader could not read
  them, so every ride failed to reach Strava as soon as the rider's short-lived
  access token expired. Update, then retry any failed upload from the ride's
  page. Nobody needs to reconnect Strava.

## [2026.09.146] - 2026-09-26

### Added

- Operators: `/metrics` now says how much the instance is used — accounts,
  signups and riders who rode over the last day, week and month, rides, time
  and work ridden, crews, workouts, jukebox tracks, Strava connections and
  upcoming sessions. Counts only, recounted from the database every five
  minutes, so they survive a restart; nothing names a rider or a crew.

### Changed

- Every "are you sure?" question now offers the same way out, "Keep it",
  or "Keep riding" / "Keep going" while you are mid-effort. A few had
  drifted to "Leave it", "Keep it running" and "Keep playing".
- Deleting a channel or an account, opening your messages, and checking your
  medals no longer get slower as the server's ride and message history grows:
  the database now has an index for each of them.
- A voice channel with playlists queued now uses a fraction of the data it
  did. The jukebox queue is sent when it changes, not every second: with a few
  long playlists queued, each second's update drops from about 14–25 KB to
  about 0.2 KB, which matters most for a phone on mobile data over a two-hour
  ride.
- Quieter screens: the WattRoom mark glows only while something is live, Home
  no longer lists a friend in a voice channel twice (and says "Nobody is in a
  voice channel" rather than "Nobody's around" when friends are online), Join
  voice is no longer the brightest button on the riding screen, and the
  people column starts at the width it was designed for.
- The ride graph does less work on long rides. It used to rebuild every
  second from every second of the ride, which grew heavier on phones and TV
  sticks as a ride went on. It now draws the peaks and troughs the screen
  can show, so the last hour of a long ride costs no more than the first.
- A voice channel no longer downloads YouTube's player — over a megabyte from
  Google, running for the whole ride — until someone queues a YouTube link.
  Channels that never use the jukebox, or play only your own tracks, load
  nothing from YouTube at all.

### Fixed

- Small words are readable again in the light themes. "Start a session",
  "Start" and "Walk in" buttons, the "Reload" and "running now" labels, the
  crew switcher's "riding" count and "starting soon" were drawn in the
  magenta or violet accent at 3.2–4.3:1; they are now in the text colour,
  with the accent kept on the button's edge and on icons. Red error and
  Delete text in Monokai Day now clears 4.5:1 too.
- Someone stepping away and back over and over can no longer flood a voice
  channel's timeline and push out the lines that matter, like a session
  starting or a game's result. It now shows one line a second for them,
  saying where they ended up.
- On a phone, or in a narrow window, the message box now spans the
  width beside Send, with the image, emoji, poke and timer buttons on a
  row above it. Before, those buttons left about one word's width to
  type in.
- When your connection drops mid-ride, the banner now counts how much
  riding this device is holding, and an elimination game's disconnect
  grace counts down. Both used to sit at 0:00 and 30 s for the whole
  outage, so a rider was knocked out with no warning. With no ride
  running, the banner no longer claims riding is stored.
- When a crew's founder deleted their account, everyone left in that crew
  could no longer load any of their crews ("Your crews could not be
  loaded"), and live sessions and plans vanished from every crew they were
  in. The crew list loads again.
- A crew page you are looking at when you are banned from that crew now closes
  and offers Home. It used to keep the crew's code, its members and a Retry
  that could never work. The Schedule's Start button now says "Start without a
  trainer" when none is paired, the same as the plan card in the voice
  channel.
- Removing a crew's picture asks first, since everyone stops seeing it and putting it back takes the file again; taking a member out of a private channel now offers an undo.
- A voice channel can no longer be deleted while a session is running in it.
  Deleting one mid-session used to throw away every rider's ride from that
  session. End the session first, then delete the channel.
- The desktop app has its WattRoom icon again. Since desktop 2026.9.11 it
  showed Electron's default atom in the Dock, the Applications folder and
  the Windows and Linux installers.
- In the desktop app, Connect Google, GitHub or Strava and Add a passkey in
  Settings now open that page in your browser, where they work. Before, Connect
  Google left the window stuck on a Google page with no way back, and adding a
  passkey waited forever.
- The desktop app's sign-in screen, and the browser page that hands a sign-in
  back to it, no longer claim the server has no sign-in providers configured.
  The desktop app's line now names the ways this server offers, Google
  included.
- The Diesel medal is no longer handed to whoever joined first when nobody
  rode a steady step — a game session, or a workout of only ramps, sprints
  or free riding. It now goes only to a rider whose steady power was measured.
- On a phone, a direct message with a friend whose status is long no
  longer scrolls sideways or pushes their status under the Poke button.
  The status is cut short in the header instead.
- A crew you founded that nobody else is in no longer sticks to you for good.
  Delete its channels and it goes with the last one, which frees one of your
  three founding slots. The confirm says so before you click. A crew with no
  channels left also goes when its last member leaves, and that member is told
  first. A crew with a channel is never deleted this way.
- While your crews, library or messages are loading, or if they fail to load,
  WattRoom no longer tells you to start your first crew, add your first tracks
  or message a friend. Home waits for your crew list before offering "Start a
  crew", so you cannot found a duplicate by accident.
- Your data export now includes the pins you wrote on a crew's board, the crew
  you chose as home, an invite you have not taken up yet, and whether your
  status emoji is a crew's own picture.
- Locked achievements, empty medal counts, away riders' names, an offline
  rider's initial, the jukebox's "just played" list and the small print on a
  few buttons are no longer faded below readable contrast. A locked badge
  still shows its lock, and an away rider their away mark.
- The power gauge no longer disappears in Windows high-contrast mode. The
  riding screen kept the big number and "on target" but painted the bar, the
  target band and its marker away, so there was nothing to read your power
  against; they now draw in your contrast theme's own colours, and so do the
  zone bars on rider tiles, the TV and the execution meter.
- Checkboxes, radio buttons, text fields and sliders have edges you can see.
  On the light themes an unchecked box was a faint outline, so settings like
  "list the crew in the directory" read as bare labels; every form control's
  edge now clears the contrast a control needs, in every theme.
- A free ride now counts as a ride everywhere: the screen goes dark as it does
  in a session, the desktop app's floating HUD shows your watts and time
  ridden, and tapping another voice channel asks before it ends the ride and
  lets your trainer go.
- Undo after removing a friend or withdrawing a friend request now sends
  them a new request, even when you share no crew with them. It used to fail
  for friends made by trading codes, told you to ask for the code you had
  just used, and still counted against your hourly friend requests.
- A game started during a workout session now ends when the workout does.
  Before, it kept running with nobody feeding it, knocked every rider out on
  the same second and named a random winner.
- Reloading the page, or a phone dropping Wi-Fi for a few seconds, no longer
  costs you Sprint Roulette or the Points Race, or your place in the Team
  Relay line. You leave the game only once you have been gone for 15 seconds.
- A coach can hand the session only to someone riding in it. Handing it to
  a spectator or to someone free-riding beside the session used to put them
  on its timeline and take over their trainer. When a coach leaves, the
  session also no longer passes to a rider who left the ride.
- You can see and stop your heart rate going to the call again. Whenever bpm
  is coming in — from a strap you paired, or relayed by your trainer with
  nothing paired here — the riding screen, the free ride and the Lounge say
  it is shared with the call, with a Stop sharing button beside it. The
  control had been missing since early September, so a trainer-relayed heart
  rate reached everyone in the voice channel with no way to turn it off.
  Your choice also sticks now: setting a status used to write back whatever
  the app had loaded at start, which could undo a sprint grade changed in
  Equipment and would have switched sharing back on.
- "In voice" now only ever means someone is on the call. The crew page listed
  everyone standing in a voice channel under "in voice", even with nobody
  talking; it and the sidebar's strip now say "in the channel", and the
  strip's count includes you.
- A crew code typed on Home or in the sidebar's + sheet now opens the crew's
  invite, which says whether the crew keeps a weekly board, before you join.
  Joining from that box used to put your kJ and time on the crew's board with
  nothing having mentioned it. A mistyped code is still refused right under
  the box.
- On your profile, Disconnect and Remove are now disabled on your last way
  to sign in, with the reason shown, instead of asking "are you sure" and
  then being refused.
- Joining a session partway through now saves the ride you rode. It is
  scored against the blocks you actually rode, counts as completing the
  session when you reach the end, and is dated (and sent to Strava) from
  when you joined. Seconds replayed after a dropped connection land where
  you rode them, with your trim and auto-pause, instead of at the end of
  the ride. An outage longer than an hour no longer loses its newest part.
- With "reduce motion" set on your device, nothing slides or glides any more
  — the menu drawer, side sheets and the big number crossing the power bar
  now simply appear. Backing out of "Leave the crew" with the keyboard puts
  you back on its button, and the big number no longer overlaps the "watching
  …" line above it on a phone.
- With your targets trimmed (the ± control), the next block now shows the
  watts your trainer will actually hold, on /ride, in a session and on the
  TV. It showed the untrimmed number, and in a session the current block
  did too.
- A request to the sign-in start or callback of the dev or synthetic
  provider now gets a 404 instead of crashing the handler and writing a
  stack dump to the log. Any handler crash is now logged at ERROR, where
  alerts can see it.
- The server and the desktop app stopped talking about "rooms": a refused
  poke, a too-big workout, a too-short ride, the DJ achievement, the email
  after deleting your account, the desktop app's offline screen and its
  microphone prompt now say crew, voice channel or session.
- Each number on the riding screen is drawn once. On a phone, your own tile no
  longer repeats the watts the big instrument already shows, and the rider you
  follow keeps just their name and ring in the strip; on a wide screen the
  execution scores sit only in the people column, which no longer prints each
  rider's target watts beside their live ones.
- Cancelling at Google, GitHub or Strava, reloading the page after a
  sign-in, or finishing one in a second tab now lands on a page that
  says what happened and links back to sign-in (or to your profile when
  you were connecting a provider). Before, it showed raw error text with
  no way back.
- The level number on avatars and the tick in a checked box can be read in
  every theme. Both were white on the violet fill, which in Monokai is a light
  blue — about 2:1 — and the level number was 7 px. They now take whichever of
  the theme's dark and light reads on it, and the number is 10 px.
- A voice channel's people column no longer calls crew members "offline"
  just because they are not in that channel. The last group is now "not
  here", only friends show whether they are online, and you are never
  listed there yourself, even when the channel cannot connect.
- On a phone, a voice channel's page now names the channel in the top bar
  instead of "WattRoom", and riders without a camera sit two to a row rather
  than one wide empty frame each, so the channel's buttons stay on screen.
- A playlist can be deleted from its row, not only from its right-click
  menu, so touch and keyboard riders can reach it. Deleting a crew playlist
  that a voice channel plays when its queue runs dry now asks first and
  names the channel. Undo can bring the tracks back, but not the channel's
  autoplay.
- The crew's door, Settings › Your data and the privacy policy now say who
  really sees your live numbers. Since free rides, that is whoever has the
  voice channel open while you ride there, in a session or not, and it
  includes your heart rate until you stop sharing it. Before, they still
  promised your numbers stayed inside a session.
- A dropped connection or a lost trainer during a free ride or a session now shows on every page, not only on the ride's own — a rider reading chat mid-ride is told, and sees how much riding this device is holding.
- A rider's page no longer says their live numbers "stay inside the session".
  Since free rides they reach the voice channel the rider rides in, and the
  page now says so, like the crew's door and the privacy policy.
- The header buttons you reach for while pedalling are now full riding
  size: "Start a session" on a free ride, and "Unpair trainer" in a
  running session. On a phone, "Save a copy", "Build a workout",
  "Import a file" and the "Advanced" folds are big enough to tap.
- Backyard Ramp and The Floor Is Lava no longer hand out places at random when
  riders go out in the same second. Riders knocked out together now finish in
  a fixed order, so the podium and the win credit stop depending on luck.
- A session is held to a day however it is started or planned. Before, a
  workout built from long steps could start or be planned for hundreds of
  hours, keeping its voice channel shut. A ride in a session longer than six
  hours now saves to its end instead of stopping at hour six.
- The sidebar's session line and the crew page's "live now" count only the
  riders who joined the session. Someone standing in the voice channel
  without joining made them say "3 riding" while two rode. The sidebar now
  says "N riding" instead of a bare number.
- Saving a ride, uploading a track or importing a file while the server
  restarts for an update now finishes instead of failing. XP earned in the
  last moments before the restart is kept too.
- A slow or waking server no longer leaves a black screen: opening a crew,
  channel or settings link shows WattRoom's mark while it loads, a tap in the
  sidebar shows a loading bar at the top, and a read that never answers turns
  into an error with Retry. Settings pages no longer wait on the build number
  in their footer.
- A voice channel's log now says a session "started" instead of "is
  starting", which stayed there long after it had started, and even above
  the line saying it ended.
- Revoking WattRoom on Strava's own site now disconnects it here too. Until
  now only the disconnect in Settings forgot the Strava sign-in and the ids of
  uploaded activities; revoking at strava.com left both with us, and every
  later ride failed its upload five times over. Operators: set
  `WATTROOM_STRAVA_WEBHOOK_TOKEN` and create the Strava subscription described
  in `deploy/.env.example` so a revocation is heard the moment it happens.
- Uploading music no longer holds whole tracks in the server's memory. A
  track went into memory in full before anything was checked, so a few large
  uploads at once could starve the server — and the database beside it — mid
  ride. Tracks are now written to disk as they arrive, one upload per rider
  at a time, and an upload that stalls is cut off after ten minutes.
- When your trainer drops, the power number stops glowing its last value
  and "on target": it reads "—" with "no signal", and so do rpm and w/kg,
  until the trainer is back. The crew sees it too — you drop out of
  "holding target" and your tile reads "no signal". Solo rides, the ramp
  test and sessions now show the same dropout banner, and each offers
  "Pair the trainer again" while the trainer is still reconnecting.
- A video nobody could play (removed, private, or blocked from embedding), or
  a library track that has gone, no longer counts towards the DJ trophy. The
  jukebox still skips it for everyone, and it now counts as a skip, not a play.
- When the server's voice service is down, Join voice now says so and stays
  off until it is back, instead of failing and telling you to check your own
  connection. A join that does not connect says it once, with one Try voice
  again, and no longer claims your call "didn't come back".
- The sidebar's "with you in" strip stays off Training and a session's own
  page, as it already did on the Lounge. Those pages show the riders in the
  crew strip and the people column, so the strip only repeated them.
- A ride that ended before the warm-up was over no longer saves as 0 %
  execution. Nothing in it was scored, so its ride page shows a dash like
  the end-of-ride summary did, and it no longer counts as your result in
  "Against your best".
- A Wi-Fi blip no longer tells your phone the trainer is free while your
  desktop is still riding on it. If the phone took it, the desktop stopped
  setting the trainer's resistance and its watts dropped out of the session.
- Zone names and crewmates' watts are readable at every effort. The zone
  under the big number, the watts in the crew strip, your heart rate and the
  zones on your profile were written in the zone's own colour, so a warm-up
  in zone 1 was near-invisible from the bike; they are now drawn in text
  colours with a coloured dot beside them for the zone.

### Security

- Joining a crew whose weekly board is off no longer puts you on that board
  when an admin turns it on later. The door said nobody would see your
  numbers, and now it holds to that. Riders already in such a crew start off
  the board too, and can switch themselves on from the Members page.
- A flood of requests from thousands of addresses can no longer lock new riders
  out of signing in, the crew door or account recovery. An IPv6 network now
  counts as one address, and when recovery is overloaded it says so instead of
  blaming the address you typed.
- A write in a text channel is announced only to riders who may enter
  it. Before, every signed-in rider's app was told the moment of each
  line in any channel whose id they held — private channels included,
  and after a ban. Following an old room link now also names only the
  crew and channels it would open, and is rate limited like a crew code.
- A chat link written as `wattroom.ch//another-site` (or with a backslash)
  now opens in a new tab with its preview card, like any outside link. It
  used to pass for a WattRoom link and replace the app with that site.
- A finished session's per-rider scores now go only to the riders who rode
  it. Anyone who joined the voice channel afterwards, before the next session
  started, used to receive every rider's score with each update, though the
  app never showed them.
- A crew's invite link no longer confirms which codes are real to anyone
  guessing at full speed. The page behind `/c/<code>` put the crew's name in
  its title with no limit per address, beside a door and a share card that
  were rate-limited against exactly that; it now spends the same ceiling and
  falls back to the site's own title past it.
- A flag report now keeps only your own server log lines, as the flag
  promises. Until now each report also stored the server's latest 400 lines
  about everyone else online — their joins, leaves and account changes.
- Making a voice channel private now removes the members it no longer admits
  from the channel and its call straight away. Before, anyone already
  connected kept seeing everyone's live numbers there, heart rate included,
  until they happened to disconnect. The same goes for an admin demoted to
  member while in a private channel that does not name them. And the rider a
  crew is handed on to gets the owner's controls on the connection they
  already have, without reconnecting.
- Signing in with a passkey now always asks for your PIN, fingerprint or face,
  never just the key. Phones and laptops already did; a security key without a
  PIN has to be given one before you can add it or sign in with it.
- Deleting your account in the middle of a session now keeps you off that
  session's recap too. Until now the recap written when the session ended
  still named you and your time in it, for the 90 days your crew can read it.
- Recovering an account by email now revokes every personal token too, so a
  token minted from a borrowed session no longer keeps reading your rides
  afterwards. The page after recovery says how many went, so you can mint your
  coach a new one. Creating a personal token now sends the same security email
  as adding a passkey.
- A laptop two riders share no longer hands one rider's unsaved ride to the
  next. A crashed or unsaved ride, heart rate included, is offered back only to
  the account that rode it and waits for them across a sign-out; a ride kept
  from before this release can still be downloaded but not saved into whoever
  is signed in. Deleting your account now also clears your rides, ride
  summaries and cached FTP, weight and LTHR from that browser, and an account
  with no LTHR no longer picks up the previous rider's.
- Signing out everywhere, removing a passkey or sign-in provider, recovering
  an account by email and deleting an account now cut off the screens they
  sign out at once. Before, a tab that was already open kept receiving the
  crew's live watts and heart rate, kept acting as the rider and stayed in
  the voice call until it was closed. The screen you do this from stays
  signed in. If it is in a voice call, it drops out and rejoins after about
  two seconds. Signing out in one tab also cuts the live feed to the other
  tabs of that browser, which share its sign-in.

## [2026.09.145] - 2026-09-25

### Added

- Whoever planned a session, and the crew's owner and admins, can now see who
  is out and who has not answered yet, under _Show names_ on the Schedule and
  on the voice channel's plan card. The rest of the crew still sees only how
  many are out.

## [2026.09.144] - 2026-09-25

### Removed

- A crew's old shared reaction set is removed from the database. Since
  2026.09.138 each rider picks their own, and nothing has used the crew's
  since. The privacy policy now lists a crew's own emoji in its place.

### Fixed

- A session's closing summary lists only the people who rode it, not
  everyone who was in the voice channel. The sidebar's line for a running
  session names its coach and says "paused" while it is. A phone no longer
  shows "block 1 of 1" for a paused session. A rider alone in a session sees
  their live execution score, as they would on a solo ride.
- A phone in a voice channel with a session running now offers **Watch the
  session**. TV mode's exit button is full size. **Join the ride** on a crew's
  Home now opens the session itself, as it already did from Home and from the
  session-start notification.
- The pre-ride now counts a trainer you paired in a voice channel as paired,
  and **Start** rides it — before, /ride called it unpaired and pairing again
  dropped the link. A new account's FTP is now asked about above **Start** and
  called what it is: the 200 W everyone starts at, not a measurement.

## [2026.09.143] - 2026-09-25

### Added

- A solo ride or ramp test left paused for 10 minutes now ends itself, and
  the stopped time is left off the ride. Getting off without pressing **End**
  used to leave the ride running all night, and pressing End the next morning
  filed a ride too long to save or export.

### Fixed

- A ride page's **Against your best** no longer shows "execution 0%" for a ride
  that isn't scored, such as a second ramp test. It shows "—", as the rest of
  the page does.
- Deleting a ride no longer warns that its XP goes with it. It doesn't: your
  XP and level stay, and only the power trace and medals are removed.
- Several ride screens stopped saying things that weren't true:
  - leaving a ride promised it would be saved even when it was under a minute;
  - a ride ended early said "Ride complete";
  - a ride whose save failed said its XP had reached your account;
  - "Keep my current FTP" after a ramp test threw the result away;
  - effort ratings 6, 8 and 9 showed made-up words where the scale has none;
  - a few leftover "lounge" and "session ended" lines now name the voice
    channel or say what actually happened;
  - a planned session's notes now say who is told, and where your own
    calendar link lives.
- A ride you rode with a crew no longer reads "solo" once that crew is
  deleted. It says "in a session". A crew you have left or been banned from
  is still named on the ride's page, but no longer as a link to a page you
  can't open.
- If your ride from a session takes a while to save, the session summary now
  offers **Your ride lands on Rides** instead of leaving you with no link and
  no word about where the ride went.

## [2026.09.142] - 2026-09-25

### Added

- Statuses now show wherever a rider's name does. That covers session and game standings, the crew tiles while riding, the list of who rode after a session, session recaps, the weekly board, rider volumes, the "who's in voice" lines on Home and the crew page, announcements, and the title of channel message notifications.

### Fixed

- A text channel line that arrives just as you read the channel stays unread until it is on your screen. Before, it could be marked read the moment it landed, and if you left the channel right then it never counted as new.
- A crew's Workouts page now has **Plan a session**, which opens the crew's
  schedule ready to plan. It used to send you to your own workout library,
  where every button started a solo ride, and once the crew had any history
  the page had no way to plan something new.
- A crew's own emoji now shows as its picture in more places: a message that uses one added moments earlier no longer stays stuck as `:name:` until you reload, pins draw them, the message box and the edit box show how the line will read, and the emoji picker no longer offers another crew's emoji as bare text in a DM, your status or your reaction set.
- **End ride** during a solo ride and **I'm done** during a ramp test now ask
  before they end it. A stray tap next to TV or Skip block used to end a ride
  that can't be resumed, or stop a ramp test early with too low an FTP.
- A ⚑ you tap during a solo ride or ramp test now reaches the developers
  even if you leave without pressing **Send**. Before, it was sent only from
  the button under the summary, and leaving the page dropped it without a
  word.
- The "your FTP looks low" prompt now shows up right after the ride that
  earned it, on Rides, and a session ride brings it too. Before, it appeared
  only after a reload or a visit to Home. It also shows when the charts on
  Rides fail to load, which used to hide it.
- If saving an imported workout fails, the preview and both Save buttons now
  stay on screen, with a **Try again** above them. Before, they disappeared
  behind a message that read as if the file were broken, and you had to pick
  the file again.
- A solo ride and a ramp test show your live execution score beside your
  cadence and heart rate again, as you ride. It never appeared during the ride,
  only on the summary afterwards.
- On a crew's Workouts page, **Plan it again** (it used to say "Ride it again",
  but it only ever planned) now works like the Schedule. The time starts at
  the next hour, you can plan with no voice channel yet, and a crew whose
  channels failed to load is told so with a Retry, instead of that it has no
  voice channel.
- A ramp test you ride all the way to its last step now shows your result
  when it ends. It used to stop on a frozen riding screen until you pressed
  **I'm done**.
- Session recap cards now say which day the session was ("Tue 16 Sep · 4
  riders · 1 h 02") on a crew's Members page, its Home and under a workout's
  sessions. A recap from weeks ago used to look like last night's.
- On a phone-sized screen, the ride's numbers row no longer runs off the
  edge once heart rate and execution appear. The bias buttons move to a line
  of their own and stay whole, instead of the + ending up off screen.
- A ride you are still riding, in another tab or in a live session, is no
  longer offered as a recovered ride. Saving it from there kept only the part
  ridden so far, and Discard could delete the only copy on this device of a
  session still in progress.
- When a ride or ramp test can't be saved because the server or your
  connection is down for a moment, the summary now has a **Try again** button.
  Before, it told you to reload and look for the ride on Rides.
- On a slow connection the sidebar no longer lets a late answer overwrite a
  newer one. A crew you had just left could come back until the next update,
  and a late answer could clear the "not updating" mark while the crew list
  was still failing.
- On a crew's Workouts page, clicking another page in the sidebar no longer
  does nothing now and then. If anyone in your crews joined, left or planned
  something at that moment, the click was dropped and you stayed on Workouts.

## [2026.09.141] - 2026-09-24

### Changed

- The list of who is in a voice channel now shows each rider's status, and marks anyone who is away. Moving a rider by dragging their name is smoother: the name lands in the new channel as soon as you drop it, the channel it can go to lights up while you drag, and if the move is refused, or the rider doesn't arrive, the name goes back and a message says why.

### Fixed

- A ride that crashed or never reached your account is now much easier to find. Home and your crew's Home say so until you deal with it, and **Rides** is where you save or download it. The ramp test's setup screen offers it too, and on a solo ride it now sits at the top of the setup screen instead of at the very bottom. **Recover the ride** after a server restart now goes to Rides.

## [2026.09.140] - 2026-09-24

### Added

- A message notification shows the sender's status emoji after their name, like "Sven 🤒", so you know they're out sick before you open it.
- **A poke now says who and when.** If you're looking at the screen, a toast names who poked you, with a **Poke back** button. Before, you only heard a sound. Between friends, each poke is saved as a line in your direct messages ("poked you · 14:32"), so you can see who poked you and when, even later. **Poke with a message…** adds a few words, and a bell button in the message box sends your next line as a poke. You can poke a friend from anywhere: their row in your friends list, their messages, a crew's member list, or the new **Poke** button at the top of your conversation with them. The person who pokes now sees "Poked Sven" when it lands.
- The crew switcher's **You** entry shows your status emoji.

### Fixed

- For self-hosters: a page a rider leaves before it finishes loading no longer
  writes an ERROR line to the server log. A normal evening of clicking around
  used to leave dozens of them, burying real failures and tripping error-rate
  alerts.
- Cancelling the 3-2-1 count-in on a solo ride or ramp test, or leaving the page during it, keeps your trainer paired and **Start** ready. Before, the trainer showed as unpaired while still connected, so pairing it again could come up empty or leave the trainer with two connections at once.
- A direct message that arrives just as you read the conversation stays unread until it is on your screen. Before, it could be marked read the moment it landed, and if you closed the conversation right then you never got a dot for it.

## [2026.09.139] - 2026-09-24

### Added

- **Rider hover cards.** Rest your pointer on someone's face or name in chat, the member list, the people column, the friends panel or the voice strip, and a card shows their level, their status, where they are, and buttons to message them or open their page.
- A crew's owner or admin can move a rider into another voice channel by dragging their name in the sidebar, or with the name's right-click menu. The rider's mic and camera come along, and a toast says who moved them. A rider who is pedalling can't be moved.

### Fixed

- A chat where riders carry a status line no longer grows a second scrollbar that lets the whole app scroll out of the window.
- When the server refuses a time you chose for a planned session, or for moving one, the reason now shows right under the time field instead of in a toast over the picker. It goes away once you pick another time.

## [2026.09.138] - 2026-09-24

### Changed

- A crew's text channels are now **chat channels** throughout the app, beside its voice channels, and carry a chat bubble instead of a `#` — in the sidebar, on their pages and on the toast and the OS notification a new line or a DM brings. A voice channel's announcement now links to the chat channel it was marked in, as the Board's does.
- Your reactions are your own: pick up to eight icons or emoji in Settings → Profile, and they are your mid-ride cheer buttons and the first row of the chat's picker in every crew and DM. Crews no longer set a reaction set, and everyone starts on the stock six.

### Fixed

- Reading a text channel always clears its unread count. When the server's clock ran ahead of the database's, the newest line could stay counted as unread right after you read it.
- The one-time offer to turn on notifications now also appears under the next session on your crew's Home and on the crew's Schedule. WattRoom opens in your crew, so a rider in a single crew might never reach Home's _What's next_, which used to be the only place it was offered.
- Reading a conversation on one device now clears its unread mark on your others: a text channel's count goes at once, a direct message's dot within ten seconds. Direct messages used to remember what you read per browser; the first start after upgrading counts every existing conversation as read.
- The voice strip shows your crewmates' statuses and keeps them current while you're on another page, and the tiles in a voice channel show them too.

## [2026.09.137] - 2026-09-24

### Added

- **Your friends' statuses in messages.** A conversation's header shows the other rider's status, and the message list shows their status emoji beside their name.
- **Free ride** in any voice channel. Press it beside Start a session and ride with no workout: set the grade or the watts with big − and + buttons while you stay in the call, and everyone in the channel sees your live watts. **End ride** saves it to your history and, if you've connected Strava, to Strava. A session starting beside you leaves your ride alone. Joining that session saves your free ride first, and so does leaving the channel.

### Changed

- Clicking a voice channel in the sidebar puts you in its voice straight away, a live camera stays on when you switch channels, and an arrow beside each voice channel lists everyone in it.

### Fixed

- Session emails say that their switch is in your WattRoom **settings**, not your profile. After you unsubscribe, **Back to WattRoom** opens Settings › Notifications, where you can turn the emails back on.
- A dropdown inside a dialog shows its whole list. "Clear after" in the status editor showed only its first two choices, and the device pickers in the sound dialog could be cut off the same way.
- TV mode now shows a large **Join the ride** button when a session starts in your voice channel without you, so you can join from across the room without leaving the TV.
- Switching voice channels while the crew is busy no longer bounces you back into the channel you just left.

### Security

- Deleting a private voice channel now cancels the sessions planned in it, and tells the riders who could have ridden them. Before, those plans stayed on the schedule with no channel, where every member of the crew and the crew's shared calendar feed could see them. The delete confirm now also says what happens to a channel's plans. A plan in an open channel stays on the schedule as before.

## [2026.09.136] - 2026-09-24

### Added

- **Set a status.** Pick an emoji (one of your crew's own emoji works too) and a short line, like "🤒 Out sick" or "🏔️ Riding outside", and choose when it clears. It shows beside your name in chat, the member list, the voice channel and the friends panel, and in full on your rider page. Open it from your avatar's menu or your rider page.
- A voice channel's reactions open the full emoji picker beside the crew's four: cheer with the crew's own emoji, any other emoji, or the rest of the crew's set.

### Fixed

- An announcement draws the crew's own emoji, bold and links the way the chat line it came from does — it showed `:name:` as text, in the channel, the voice channel and on the crew's Board.
- On the crew's Schedule, a planned session with no voice channel now lets you choose one on its own row when it's due, and the button says "Start in {channel}". Before, Start now was greyed out with a tooltip pointing at a control that no longer existed. A crew with no voice channel you can use says so in plain text.
- Chat: opening a busy channel or DM no longer makes the thread jump as it
  loads. Link cards and pictures hold their space while they load, so the
  lines you are reading stay where they are. The last message also has room
  above the message box again, where it used to sit flush against it. Link
  cards are more compact, and a picture no longer has a blank row above it.
- Chat: the "new messages" button counts only new messages from other
  people. Before, an edit, a reaction, a link preview loading or your own
  message could raise it, and several messages arriving at once could count
  as one.
- A plan's name on your Home, on the crew's Home and on the crew's Workouts page now opens that plan's row on the crew's Schedule, scrolled into view and marked. Before, some of these went to the top of the Schedule and some weren't links at all.
- A double tap on **Plan it** in a voice channel plans the session once. It used to put it on the calendar twice and mail every member twice.
- A session starting in your voice channel no longer takes over your trainer. You join it with **Join the ride** (the coach who starts it is in already), and until then you're a spectator: your trainer keeps doing what it was doing, and nothing you ride counts toward the session's podium, sprint, recap or saved rides. **Leave the ride** on the session's screen puts you back to spectating.
- Stopping a session's countdown no longer tells everyone the session ended or points them to a recap that doesn't exist. The voice channel shows "… was stopped before it started", is free for anyone to start the next session, and the person who stopped it is taken back to the channel.
- TV mode now shows the countdown when a session starts, instead of "No session yet" while the countdown sounds play. When a session you rode ends, TV mode closes so your summary appears in front, where before it opened hidden behind the TV screen.

## [2026.09.135] - 2026-09-24

### Fixed

- Self-hosters: the background-job staleness alerts in `deploy/alerts.yml` can
  fire now. They selected the app's `job` label, which a default Prometheus
  scrape renames to `exported_job`, so a job that stopped running paged
  nobody. They select on `exported_job` now. Keep `honor_labels` off in your
  scrape config, or they go quiet again.
- A video with a long Korean, Japanese or Chinese title now shows up in the
  jukebox's "just played" list and counts toward smart shuffle, and it can be
  saved to a playlist. Before, a long enough title in those scripts was cut
  mid-character and the play or the save was dropped.
- Following "See your ride" from your session summary now closes it. Before, coming back to the voice channel afterwards opened the summary again.
- Your session summary now stays open until you close it. Before, it closed for everyone the moment the coach picked the next workout, taking the "See your ride" link with it. It still goes away once your next session is actually under way. Once you've closed it, it no longer pops back up when the page switches to the voice channel at the end of the session.

## [2026.09.134] - 2026-09-24

### Added

- React with any emoji: the react button opens a picker with search, your recent picks and the crew's own set up front, and the same picker drops an emoji into what you are typing. A crew can now upload its own emoji — any member adds one from the crew's settings, it works as a reaction and inside a message as `:name:`, and the crew's cheer set can hold emoji and the crew's own as well as icons. A text channel's reactions now start from the crew's set rather than the stock one.
- A session's coach can hand it to another rider, from **Hand off** beside the session controls or from the rider's right-click menu. The new coach hears the hand-off cue, and the channel shows a line saying who handed it to whom. If the coach leaves and doesn't come back within about 15 seconds, the session passes on its own to whoever has been riding in it longest. It no longer sits there, maybe paused, with nobody able to control it.
- Temporary messages: the timer button beside the message box makes what you send disappear after 1 hour, 24 hours or 7 days, in a text channel or a DM. Each temporary line shows how long it has left, and when the time is up it is gone for everyone — deleted, not hidden.

### Changed

- Pins on a crew's Board are easier to read: each value sits on its own line under its label and never breaks mid-word, links show without the `https://www.`, and each pin's title is set as a heading instead of small capitals.

### Fixed

- A crew's owner or admin can now end a session someone else is coaching, from the voice channel on a desk or a phone, or clear a workout someone picked and never started. Until now only the coach had an End button, so a session left running or paused kept the voice channel shut. Members see who is setting up a pick, and the paused banner names the coach.
- When a session in a voice channel ends, anyone still in the channel can start the next one. Until now only the rider who had coached the last session was offered "Start a session", and the coach crown stayed on them between sessions.
- A rider's camera no longer sits under a white haze in the day themes; the name and watts over it stay readable in both.
- Chat takes a line break — Shift+Enter at a desk, Enter on a phone — and keeps it, in the box you type in and in the edit box; a long message wraps in view instead of sliding off the box's left edge. The log names the day above each day's first line (Today, Yesterday, Monday 21 September), and the time beside a line gives its full date on hover. Delete sits beside Edit, Copy and React on a line, and a ⋯ on every line opens its actions on a phone.
- Ending a game in a voice channel now asks first ("End Floor is Lava for 3 riders?"), the way ending a session does, because it ends the game for everyone playing. Clearing the podium of a game that has already finished doesn't ask.
- A game started in a voice channel is now a proper session. Everyone who plays it gets the ride saved to their history with XP, a summary at the end, and a recap on the crew's Members page. The crew's sidebar shows it running, and a dropped connection is buffered like any ride. Only the rider who started it (or a crew admin) can end it, and it ends by itself when the game finishes or nobody is left. Games don't pause, and the coach's sprint button is hidden during one.
- Leaving the ride for another page mid-session and coming back no longer wipes your power line from the workout graph, or the minutes ridden before it from the summary at the close.
- On a Mac, starting a ride in the desktop app no longer makes WattRoom vanish
  from the Dock, ⌘-Tab and the menu bar. Opening the floating HUD used to do
  that, so if the riding screen went behind another app you could only get
  back to it by quitting. Clicking the Dock icon mid-ride now also brings back
  a minimised riding screen.
- Changing your FTP, weight or name during a session now takes effect straight away for everyone in the voice channel. Before, the session kept the numbers you had when you joined: after an FTP change it scored your execution against the old targets while your trainer held the new ones, so you could hold every target and still show 0 %. Until now the fix was to leave the channel and rejoin.
- Clicking another voice channel, or another channel's session, while you're riding a session now asks first. Doing so leaves your call, stops your ride and lets go of your trainer. Everything else, such as the crew's pages, your own pages or a text channel, keeps the ride running as before, and the Leave button still leaves at once.
- During a session, the people column now shows each rider's target in watts. It turns green while they are holding it, so anyone watching can see who is on target right now, not only the running score. The target includes each rider's own trim, so a rider riding their plan at 90 % no longer looks off target to everyone else. Each row in the column also shows a headphones mark when that person is in voice: once a session starts, the column groups people by pedalling, and until now it no longer said who could hear you.
- A voice channel now shows the next session planned in it: its time, who's in, I'm in / I'm out, and once it's due, a Start button (which asks for your trainer first). The reminder email and calendar event already link there. Starting it from there, or picking the same workout, marks the plan as started, so the Schedule and Home stop listing it. While a session is running in a plan's channel, the Schedule shows who is coaching instead of a Start now button that would fail.
- The trainer no longer goes limp when your target drops away mid-ride. Auto-pause, the low-cadence release, the count-in and the time between sessions used to set the trainer to 0 W in ERG, which leaves nothing to pedal against. They now ride like a flat road, and your target comes back as before.
- A heart-rate strap, power meter or cadence sensor that fails to pair now says why under the sensor cards, instead of only "Couldn't connect". For a strap that shows up but will not connect, it says what to try: a Garmin HRM 600 has to be switched to its open connection type (press its button twice quickly until the light flashes 3 times), or another app may be holding the strap.
- Starting a session in a voice channel now asks for your trainer first, the way a solo ride does: the workout picker shows the pairing card and says "Start without a trainer" until one is paired. A rider pulled into someone else's countdown gets the same card on the countdown and in the Lounge.
- When a session ends, the page leaves the session's address and takes you back to its voice channel, where the call still is. Reopening an ended session's link, or reloading it, lands in that voice channel too instead of on a dead-end "This session has ended" page. The ride screen's ended state shows the session's recap card, and the summary's button names the channel.
- Starting a session now takes you to the ride, where the count-in is. That applies whether you start from a voice channel's Start a session, a game, the channel's plan card, or the Schedule's Start now. Before, you stayed on the voice channel page looking at camera tiles while the countdown ran. Riders who stay on the voice channel page see the count-in there too.
- With your camera on, the Training screen now shows your own picture first in the crew strip, mirrored, so you can see you are live and in frame.

## [2026.09.133] - 2026-09-23

### Added

- Inside a crew you still hear about yourself. A dot on your name at the
  bottom of the sidebar says a friend is waiting for your answer or a release
  is new. The crew's Home shows your week in one line and which friends are
  online outside the crew.

### Changed

- What's new and every update now live in one row at the bottom of the
  sidebar, just above your name, wherever you are. Click it for a sheet with
  the release. It also tells an open window when a newer WattRoom is out
  (reload to get it), and the desktop app's own updates show up in the same
  row instead of on your Home.

## [2026.09.132] - 2026-09-23

### Added

- A crew's Workouts page shows what the crew rode together over the last 90
  days: sessions, workouts, hours together and how many you rode. Each
  workout gets a card with its interval graph and who rode it, and opens to
  its past sessions.

### Changed

- The YOU section in a crew's sidebar is gone again, so Workouts is no longer
  listed twice. Your Workouts, Rides, Music and Friends are under You, and
  clicking your name at the bottom of the sidebar takes you there from any
  crew.

## [2026.09.131] - 2026-09-23

### Fixed

- Starting WattRoom opens the crew you were in again, or your main crew if
  you've set one, instead of always opening on your own Home.

## [2026.09.130] - 2026-09-23

### Changed

- Inside a crew, the sidebar now lists its Schedule, Workouts and Board,
  so a crew's plans are one click away. A YOU section below the channels
  keeps your own Workouts, Rides, Music and Friends there too, and opening
  one no longer takes the crew's channels off the sidebar.

### Fixed

- A voice channel shows just the call: the crew's totals, weekly board and
  invite link live on the crew's Home. "Plan for later" sits beside "Start
  a session" and puts the plan on the crew's schedule in that channel. Before,
  planning from a voice channel always failed. The crew's Home always shows
  what's next with a "Plan a session" button, and the planner asks which
  voice channel along with the workout and time.

## [2026.09.129] - 2026-09-23

### Removed

- The database no longer holds the old room tables. Nothing changes for
  riders, and old room links still open where the room went. This release's
  migration can't be undone, though: roll back only to 2026.09.128 (the
  release before, which no longer reads those tables), and keep the database
  dump the deploy takes first.

## [2026.09.128] - 2026-09-23

### Removed

- Your data export no longer includes `rooms.json`, `rooms-i-own.json` and
  `room-doors.json`. Everything they held now lives on your crews and
  channels, in `crews.json` and `channel-members.json`. Old room links still
  open where the room went.

### Fixed

- A crew owner deleting their account no longer wipes the crew. Their old
  rooms were removed with the account and took the crew's text channel
  history, its plans, the recaps, the crew's playlists, and other riders'
  medals with them. All of it now stays with the crew.
- Leaving a voice channel takes you back to its crew instead of to You, and the way out is a labelled **Leave** button — the voice-only hang-up beside it now draws a phone, not the same door.

## [2026.09.127] - 2026-09-23

### Added

- Every crew has a Board and a Workouts page. The Board leads with the crew's
  newest announcement, says which channel it was marked in, and shows the
  crew's pins. Workouts lists what the crew has planned and what it has ridden
  together, and "Ride it again" puts a past workout back on the schedule in
  one of the crew's voice channels.
- **A crew's page is its Home.** It shows what is riding right now with a Join the ride button, who is in which voice channel, the next planned session with I'm in / I'm out right there, the latest session's recap and the crew's streak. A quiet crew says where to start the first ride.
- Every crew has a Members page: its people with their roles and medals, the
  crew's streak and sessions this month, the weekly board when the crew keeps
  one, your own mail and board switches, and the sessions it rode in the last
  90 days.
- Each crew has a Schedule page. Plan a session in one of the crew's voice channels, say whether you're in, move or cancel your own plans, start one when it's due, and copy the crew's calendar link.
- **Crew Settings keep the channels.** A crew's owner and admins add, rename, reorder, make private and delete its text and voice channels there, name members into a private one, and set each voice channel's sounds and autoplay. The weekly board, the directory listing and the reaction palette are crew switches on the same page, and a room's own settings page is gone.
- **Start a crew from Home.** A rider with no invite names a crew and lands in it, with a text channel and a voice channel called Lounge already there. A rider founds at most three crews; handing one on frees the slot.
- A running session has its own page in its crew, `/crew/…/s/…`: the coach lands there on Start, and Home, the sidebar, a notification or a shared link open it in one click — without joining voice. A phone watching it sees the crew's numbers only while it runs; afterwards the link says the session has ended and where its recap is.
- Rides auto-uploaded to Strava now carry a description: the crew you rode
  with and a link back to it on wattroom.ch. Solo rides get the link alone;
  other riders never appear in it.
- A crew's text channels have their own page. Read and write a channel's chat
  (images, reactions, edits, deletions, mentions and the announcement
  included) without joining anything, and move from one channel to the next
  as plain navigation.
- Every voice channel has its own page: the stage, everyone's tiles, the deck
  and its crew's playlists, the crew's numbers, and what just happened there —
  with voice one tap away and the ride on its Training place.

### Changed

- Calendar feeds now follow crews. Each crew has its own feed link, and your own feed covers every crew you are in. The old per-room calendar links stop updating; subscribe to your crew's link instead. A crew's owner or admins can reset its link.
- The public directory lists crews rather than rooms, and a crew admin decides whether theirs is in it. A shared crew invite link now shows the crew's name and picture in its preview.
- The directory now lists crews rather than rooms, at /crews/directory, and each entry opens the crew's invite. Joining a crew takes you to the crew's page, and the invite says beforehand when the crew keeps a weekly board.
- A crew now has one schedule. Any member can plan a session, and a plan can name the voice channel it will run in. Starting a planned session opens it in that channel, or asks which channel if the plan named none. Session emails now name the crew and the channel, e.g. "Thursday Crew · Pain Cave".
- The sidebar is a crew's now: its Home and Members, then its text channels
  with what is unread, then its voice channels with who is in them and what
  is running. "You" is the first entry in the crew switcher and holds your own
  pages, and leaving a channel is the button beside Away.
- Friends see where you are as a voice channel now, not a room. When they may
  enter that channel too, Friends, Home, your conversation and your page name
  the crew and the channel, and "Walk in" takes them there; otherwise they say
  "in a voice channel" or "riding elsewhere", never which. A rider's page
  lists the crews you share instead of the rooms.
- Home's "Around right now" shows your crews' voice channels with somebody in
  them — who is there, and whether a session is running — and "Walk in" takes
  you into the channel. With nobody around it points you at a voice channel
  of your own crew, or at starting or joining one.
- Who may stand in a room's call is now decided by its crew: owners, admins and
  members enter an open voice channel, a private one admits admins and the
  members named into it, and a crew ban or a crew promotion reaches sockets
  that are already open. Rooms made from now on get their text and voice
  channel when they are created.
- A session starting in one of your crews, and a new line in one of its text channels, now say which crew and channel they're in. Tapping one opens the session or the channel instead of the old room, and on the desktop app you can reply to a channel's line straight from the notification.
- An old room link still works. It opens what the room became: the crew's
  text channel for the room and its chat, the voice channel for its ride (or
  the session riding in it right now), and the crew's schedule, members or
  board for those places. A saved link to the room list opens the crew
  directory, and a link to a room that never became anything lands on Home
  and says so.
- The privacy policy and terms now describe crews, channels and sessions.
  Your live numbers are visible only inside the session you ride in, a crew's
  owner and admins moderate it, and your data export lists your crews and the
  private channels that name you.
- Your ride history says where each group ride happened, e.g. "with Thursday Crew in Pain Cave", and the ride page links to that crew.
- A ride ridden in a session now remembers the crew you rode with, the voice
  channel you were in and the session itself, and your account export says
  which. A session in a channel that was never a room now saves its rides
  and medals like any other.
- A room's chat is now read over the web rather than the ride's live
  connection. Lines, edits, deletions and reactions still appear on everyone's
  screen as they happen, and a message you send now says so straight away if
  it could not be delivered, instead of waiting for a reconnect.
- A session now belongs to whoever starts it: any rider in a voice channel can open one and coach it, then hand it to someone else in the channel. Only one session runs per voice channel, and a second start says who is already coaching. The crew's owner and admins can end a session someone else left running.
- **Rooms are gone: a crew now has text channels, voice channels and
  sessions.** Every room became a text channel and a voice channel of the same
  name, in the same crew and behind the same gate — open to the crew, or
  private to the people who were in it. The room's chat is in its text
  channel. Its call, jukebox and autoplay are in its voice channel, where any
  member starts a session and coaches it until they hand it off. Roles, bans,
  playlists, the schedule, the streak, medals, recaps and the weekly board
  belong to the crew. The move never widens what anyone can see or reach: a
  room ban is now a ban from the whole crew (an admin lifts it in one click),
  a room owner who was not a crew admin is now a member, and you are on the
  crew's weekly board only if you were on a room's. Old room links and
  bookmarks open what the room became. **Calendar links are the one thing that
  does not follow**: a room's feed stops updating, so subscribe again with the
  link on your crew's Schedule page. Your own feed keeps working and now
  covers every crew you are in.
- Banning someone from a rider's tile in a voice channel now asks first, the
  same question as the Members page, instead of offering an Undo. Lifting a
  ban cannot give back the private channels it took, so the Undo promised
  something it could not do.
- Who can open your rider page, send you a friend request by id, and hear a
  track you put on the deck now follows the channels you share with them.
  Someone who joins your crew sees you through its open channels, and a
  private channel you are not named into opens nothing.

### Removed

- Rooms are gone from the server. Everything a room did — its chat, its
  jukebox, its schedule, its roster and its live session — now belongs to the
  crew and its text and voice channels, and the room addresses answer nothing.
  An old room link is looked up once, to find the crew and the channels that
  room became. Owning a room no longer keeps you in a crew: anyone can leave,
  or be banned, whatever rooms they once opened.

### Fixed

- A crew's admins can ban from a rider's tile or row in a voice channel, as
  they already could from the Members page. The ban is never offered on the
  crew owner's tile.
- Banned from a crew while in one of its voice channels, you are now offered
  the way Home. The page used to offer "Back to the crew", which led to the
  same dead end.
- **A crew no longer vanishes when its last other member leaves.** A crew started with "Start a crew" was deleted — channels, chat and all — the moment its only other member left, or when its owner deleted the one room opened in it. A crew with channels now stays until its owner's account goes.
- Your data export includes everything you wrote in a crew's text channels
  again: your messages, the reactions you left, the pictures you posted, the
  sessions you planned or answered on a crew's Schedule, and the sessions you
  rode in its voice channels. Since the move to crews these were missing. It
  now also lists your notification and weekly-board choices per crew, and the
  private channels you were named into or named someone into.
- Starting a planned session from the Schedule no longer shows you an "is
  starting" notice about the session you just started.
- A voice channel's people column no longer lists crew-mates who are in
  another of the crew's voice channels as offline. It shows them under "in
  another channel" with the channel's name. Offline now means connected
  nowhere.
- Start now on a planned session starts it. It used to load the workout and
  mark the plan started while nothing ran, so the plan disappeared from the
  Schedule unridden. Now the countdown begins in the plan's voice channel with
  you coaching.
- A crew's owner and admins can ban someone straight from their line in a
  text channel, behind the same confirm as the Members page. The crew owner's
  lines never offer a ban.
- A line in one of your crew's text channels no longer pops up over a
  session you are riding. It waits in the sidebar's unread count, the same
  way a direct message does. A session starting elsewhere still announces
  itself.
- Taking the crew's announcement down from a voice channel works. The button
  above the Lounge did nothing before, and it now shows for the crew's admins
  as well as its owner. Undo puts the notice back.

## [2026.09.126] - 2026-09-21

### Fixed

- A room's chat line makes one sound, not two, and signing in with unread messages waiting no longer blips for each of them a moment later.

## [2026.09.125] - 2026-09-21

### Added

- **A direct message can be taken back.** Your own line, from its right-click menu. Unlike a room's chat it leaves a "Message deleted" marker rather than vanishing: a conversation has two people in it, and a message quietly disappearing from one reads as if you imagined it. The words and any picture are gone either way.
- **Messages can be deleted.** Any line you sent, from its right-click menu — it goes from the room for everyone, and editing it to something else is no longer the only repair. A room's owner can delete anyone's, which is the half of moderation a ban was missing: it severed a griefer and left their words up. Deleting the line a coach announced takes the announcement down with it.

## [2026.09.124] - 2026-09-21

### Changed

- The room's **Pins** place is now **Board**, and it sits at the top of the room's list, above the Lounge. It holds the room's announcement as well as the crew's pins — what the room and its crew wrote down, in the first place a rider passes. The old `/pins` link still works.

## [2026.09.123] - 2026-09-20

### Fixed

- The 2026.09.122 notes said a room's **Pins** row appears only once the crew has pinned something. It is always there — the row is how the first pin gets made. (The published release notes for 2026.09.122 have been corrected; the entry in this file's history is left as it was collated.)
- A pin can be edited from the card itself. Editing was only reachable by right-clicking, which nothing on the card suggested.

## [2026.09.122] - 2026-09-20

### Added

- **Pins**: a crew can pin the things it keeps needing — a game server and its password, the Discord link, the door code — and read them in any of its rooms under the new **Pins** place. A pin is a title and a block of lines, and a line written `Label: value` gets its own copy button. Everyone in the crew can pin, edit and unpin; the row appears in the sidebar once there is something on the board. Everyone in the crew can read a pin, so nothing secret belongs on one.
- **Announcements**: a coach can mark any line in a room's chat as the room's announcement, and it stands at the top of the Lounge and of Chat until they take it down or mark another. No new box to type into — the sentence is the chat message, and it keeps its author and time. The marked line is kept even once the rest of the log has scrolled past the 500-message limit.

## [2026.09.121] - 2026-09-20

### Changed

- Cards and panels are drawn at one of four densities across the whole app,
  instead of whatever each screen had picked — the same component had been
  given eighteen different paddings, which is most of why the interface read
  as unfinished without anything in particular looking wrong. Expect notices,
  history cards and settings sections to sit a few pixels differently; nothing
  moved except the spacing, and surfaces read from the saddle kept their room.

### Fixed

- A long word with nowhere to break — a database column, a hash, a pasted
  link — no longer pushes the page sideways on a phone. It now wraps where it
  runs out of room: in chat, in direct messages, and on What's new, where the
  last release's own notes were doing it.
- Monokai's quiet text is quiet again. The theme's `muted` colour had been
  pinned to a near-white yellow-green that read as emphasis wherever it was
  used — notes, labels, timestamps — at nearly the contrast of body text. It
  now sits at the same lightness every other theme's quiet text does, keeping
  the yellow-green Monokai was built with. Monokai's deliberately recessed
  panels are unchanged, and no other theme moves.
- Fixed the release image failing to build, which left 2026.09.120 tagged with no image behind it. Installs inside the image were missing the dependency version floors the lockfile pins, including a security floor.

## [2026.09.120] - 2026-09-20

### Added

- Desktop app: a tray icon in the menu bar or notification area, with the window, the room you are connected to and _Quit_ a click away — and, in Settings → Notifications, a switch to start WattRoom when you sign in to your computer. It comes up in the tray with no window, it is off until you turn it on, and the same two places turn it back off.
- The server now says how many stored Strava refresh tokens are still
  unencrypted: `wattroom_identities_plaintext_refresh_tokens` on the metrics
  listener, plus a log line whenever the number changes. Zero means
  `WATTROOM_TOKEN_KEY` is set and every stored credential is sealed; anything
  higher means credentials are sitting in the clear in your database dumps,
  and `deploy/alerts.yml` now carries a rule that tells you so.
- A finished ride can now carry how it felt: a 1–10 rating on the Borg CR10
  scale and a sentence to yourself, both optional, both on the ride's own
  page. The note is private and stays private — sharing a ride with friends
  shares its numbers and never your words — and both travel with your account
  export.
- Import a training plan you already have: `/workouts` now takes a Zwift `.zwo` or an `.erg` course file and turns it into a WattRoom workout on your shelf. The preview shows the converted workout before anything is saved, together with a plain list of whatever the file asked for that WattRoom cannot ride — a free-ride block, a mid-ride text prompt, a single cadence where WattRoom shows a range — so nothing is lost without being named. Pulling a planned workout from intervals.icu is still to come.

### Changed

- Handing out an invite link or a session link from a phone now opens the
  phone's own share sheet, so the link goes straight into WhatsApp, Signal or
  a message instead of onto the clipboard for you to paste. The buttons say
  "Share" where that happens. On a desk nothing changes — the link is copied,
  the buttons still say "Copy", and a clipboard the browser refuses still
  hands you the link to read.

### Fixed

- Voice and video work on a phone. The room comes out of the loudspeaker
  instead of the earpiece: a phone joins voice listening now, and the mic
  button is what opens and closes the capture that was holding the earpiece
  route open. The input no longer lags or chops mid-word, the camera has a
  front/back flip beside it, and the Sound panel — with every other dialog
  opened from the nav drawer — comes up over the drawer instead of underneath
  it.
- `wattroom_room_riding` is back on `/metrics`. It has been missing since
  2026.09.118, when the endpoint moved to a registry of its own and this one
  gauge kept publishing to the old one — so a deploy guard asking "is anyone
  pedalling" got no answer and, on wattroom.ch, held each release back for its
  full timeout. Self-hosters: `deploy/` now points the Prometheus job at
  `wattroom:9091` rather than the app port, which is what `deploy/alerts.yml`
  needs to fire at all, and documents `WATTROOM_METRICS_ADDR` and its `:9091`
  default.
- The soundboard now opens in front of the video the room is watching instead
  of behind it. It used to land under the seated YouTube player, grip and all,
  so on the lounge it could neither be pressed nor dragged out while a video
  played.

## [2026.09.119] - 2026-09-17

### Added

- A hard 30-minute solo ride can now set your threshold heart rate. Ride 30
  minutes on your own, as hard as you can hold, and WattRoom offers the average
  heart rate of the last 20 minutes — the field test threshold heart rate
  actually comes from, and a far better number than the rough one a ramp test
  estimates. It appears on your profile and beside your power curve when it is
  more than 2 % above the LTHR you have set, and it is never applied for you:
  nothing in a ride says whether you were going all out, so that part is your
  call. Rides you have already done count, not just new ones. Your heart-rate
  zones follow whatever you accept.
- **Away now says which.** The arrow beside the Away button offers Nature break, Refuelling and Showering; each draws its own mark on your tile and writes its own line on the room's timeline, so a room can tell a shower from a snack without asking. The button's face is still Away and one tap still does exactly what it always did. Outside the room nothing changes — the sidebar and your friends see the same plain away dot as before.
- A planned session now takes **"I'm out"** as well as "I'm in" — and once you
  have said so, it stops nagging you. The hour-before reminder skips anyone who
  turned that session down; until now it mailed every member of the room, and
  the only way to stop it was to mute the room entirely. The session shows the
  answers as counts — "4 in · 2 out · 9 unanswered" — and never names who said
  no. Changing your mind is one tap, and moving a session to a new time clears
  the declines, so everyone is asked again.

### Changed

- A crew's owner and admins can now let a single crew-mate into one of the
  crew's private rooms, and take that door back again — until now only the
  room's own owner could, even though the same admins could already open the
  room to the entire crew. Letting one person in is the smaller move of the
  two, so it no longer needs the bigger permission. Nothing else about a room
  moves with it: its roster, its chat and its settings stay the room's own
  members'.
- A direct message arriving while you are riding no longer throws a toast over
  the numbers you are holding. The cue still sounds and the unread badge still
  marks it; in a room, the message also leaves a line on the room's timeline —
  who wrote, not what they said — so "what did I miss" has an answer when you
  are off the bike. Room chat, friend requests and a session starting in
  another room announce exactly as before, riding or not.
- A room that nobody has been in for two hours — no open tab, nobody in voice,
  no session running — is now let go of by the server instead of being kept
  alive until the next deploy. Walk back in and the room is there, but its
  jukebox queue, its timeline and what it was playing start empty. Chat comes
  back from your history as usual, and a finished ride was already saved. Two
  hours is long on purpose: nothing you could still be in the middle of is
  reclaimed.
- Every ceiling now refuses the same way: 429, with a message naming the number and what to do about it. Opening a room past the cap answered 409, and a track or clip upload that would cross your storage quota answered 400 as if the file were malformed. The playlist limit says which number it is now, too.
- A rider's page and the trophy case on it now decide who may see them with one shared rule instead of two written separately. Nothing changes about who can see what today; the two could have drifted apart, and the page is where WattRoom's privacy promise is kept.
- The coach-access card on Settings › Data now says where a token's reads end
  up. It promised "your data only, never anyone else's", which was true about
  whose rides a token reads and silent about the tool you hand it to; it now
  says that whatever you connect receives them under that provider's terms
  rather than WattRoom's. Nothing about what a token can reach has changed.
- **A room's calendar link stops naming who planned each session.** That link is handed to every member, rotates only for the owner, and is meant to be shared with people who are not in the room — so a name in it travels to anyone the link reaches. Events in a room feed now read "In <room>." Your own calendar link, the one on Home covering every room at once, still names the planner: it is yours alone and only ever lists rooms you are in.

### Fixed

- Leaving a crew that has no rooms and nobody else in it now ends the crew,
  instead of leaving its owner with one they could not leave, hand on or
  delete. The confirm says which case you are in before you press it: the crew
  ends here, or its code gets you back in. Banning someone still never ends a
  crew.
- Your friends list now tells riding apart from merely being in a room. A
  friend on the pedals reads "riding in <room>" where you share the room, and
  "riding elsewhere" where you do not — the room is still named only to its own
  members. Until now both looked identical to "in a room", so the one person
  you might have joined was the one you could not spot.
- A ride that grew after the session closed no longer pays a streak bonus the same ride would not have earned had your connection held.
- A ride whose stored samples cannot be read now shows its average power instead of a permanent 0 W NormPower, which also left it contributing nothing to that day's Load.
- A link preview that fails to draw answers in the app's usual error shape rather than plain text.
- A personal token can read your own trophy case again (`GET /api/me/trophies`), which is one of the five routes ADR-0017 says a token authenticates. It had been answering 401 since a fix to a neighbouring route. Another rider's case still needs a signed-in session, never a token.
- A ride that grew after the session closed — because your connection dropped and the app replayed the tail — is now judged for achievements on the whole ride. It was judged on the truncated version and never looked at again, so a ride that crossed a trophy's line in its last ten minutes missed it silently.
- A jukebox command refused by the room's throttle now tells you, beside the deck, instead of doing nothing. Two quick taps on skip or pause looked like the button was broken.
- Saving a room's autoplay settings is now one write. Picking a playlist that
  is not the room's own was refused *after* the on/off switch and the order had
  already been saved, and a failure partway through left autoplay on with the
  playlist you had just cleared still playing. The refusal now changes nothing,
  and the panel shows what the room actually holds.
- A soundboard clip that would not load, and a jukebox queue that would not open, no longer blame you for it: when the database is the thing that failed, the app says so and the operator gets a log line, instead of telling you the clip is gone or that you should join a room you are already in.
- A sprint moment needs two people who actually sprinted. A rider sitting in the room with a trainer paired reported 0 W every second, which counted as a second sprinter — so the one person who did sprint took the podium and the Sprint Snob trophy off a field of one. An all-zero effort is now left off the podium and out of the count, in sprint moments and in the Points Race sprints that pay by place.
- A game that ends with nobody to name now says so on the timeline. A Collective Ramp ends when the room average falls off the line and crowns no winner, and Team Relay only ever ends when the coach ends it — both used to stop in complete silence. The room now gets a line naming the mode and the round it reached.
- A refused jukebox tap and a poke on cooldown now answer in the same vocabulary as every other refusal, so the message reaches the deck and the room consistently rather than depending on which refusal you hit.
- The server no longer refuses to start when a migration written earlier than
  one the database has already applied arrives later — it applies the late
  arrival at boot and carries on. Two branches whose migrations merged in the
  opposite order to the one they were written in used to leave the next
  release unable to boot, rolled back by the health gate until someone edited
  `goose_db_version` by hand. Nothing to do on upgrade.
- Signing up from the WattRoom home page and being handed a crew-code box is
  over: the front door says *Open your first room*, and Home now says it too.
  Joining a crew only leads for a rider who was sent an invite link and has not
  gone through it yet — for them the code box comes first, as before. Either
  way both are one sheet, one click apart, and opening your first room still
  makes your crew.
- Home's *What's next* lists every planned session you have, not one per room.
  A room with three rides on the calendar this week showed one of them, while
  your calendar app showed all three; now the page and the feed say the same
  thing. Saying you're in still happens in the room whose session it is.
- **A phone can plan a session again.** A room's owner or coach holding nothing but a phone was shown no plan button and an empty state reading "Your coach plans them here" — told to wait for their own coach. Planning, moving and cancelling now follow your role wherever you are standing; so does moderating, which never was gated. Starting a session still belongs to the screen you ride on, so "Start now" and the workout picker's start half stay off a phone, and the menu says where to go instead.
- A mid-ride flag no longer risks naming anyone in the public issue it files. The report's route is now redacted against the app's own route list, so a rider id, a crew id, a ride id and a crew invite code are dropped the way a room slug and a DM peer always were.
- Link previews take a picture's type from the picture, not from the claim the remote host made about it, and the outbound fetch refuses several more address ranges that are not on the public internet.
- A room chat line that is too long is refused at the same limit the message box enforces, and says that number rather than a second copy of it.
- The ride page now says when a ride grew after it was sent to Strava. A late reconnect can add the last part of a ride here once the session has closed; the copy on Strava is the one that was sent, and nothing re-sends it — so the page tells you, and points at the FIT download if you want the whole ride over there too. WattRoom will not replace the activity itself: that would mean deleting it, kudos and comments included.
- A room's weekly board no longer prints a category for a rider who has never set their FTP or weight. It was computing one from the two starting defaults and publishing the result — usually a D — to everyone else in the room. The row still ranks: the kJ on it were ridden.
- The passkey button no longer appears on a server that cannot do passkeys. A WattRoom whose `WATTROOM_BASE_URL` has no hostname boots with passkeys off; sign-in and the settings panel now say so in a line instead of offering a button that fails on click.
- The sidebar now says when it has stopped updating. If two reads of your rooms
  fail in a row, a small mark appears on the crew header at the top of the
  column: the rooms, the presence dots and "32 min in" below it are frozen at
  whatever they last were, and until now nothing said so unless the list was
  empty. It keeps retrying by itself and the mark goes when a read succeeds.
- A screen that keeps its link to your trainer but no longer drives it now says so — the card reads "Targets come from your phone", and the bias trim is disabled there instead of moving a number that changes no resistance.
- Watt Golf gives you your numbers back between holes. The meter is meant to hide from 20 seconds before a hole to its end; the next hole was announced the instant the last one was scored, so it hid for the whole game. There is now a 20-second breather between holes with the meter on, which makes a round about seven minutes rather than four and a half.
- **Two sessions planned for the same minute stop swapping places.** A room may plan overlapping sessions on purpose, but the one labelled "next session in this room" could change between page loads, and the room's list and the sidebar could name different ones. Whichever was planned first now leads, everywhere and on every read.
- When a database read for your own account hiccups, the profile no longer quietly renders as though you have no connected sign-in providers with nothing recorded anywhere; the failure is logged and the page shows what it could load.

### Security

- The ten-passkey and ten-token caps are now counted and applied in one step, so ten browser tabs asking at once can no longer put eleven on an account.
- Opening a crew's invite link no longer writes to your account just by being
  opened. Reading the door at `/c/{code}` used to record that code as your
  pending invite, and a read carries no cross-site protection — so any page
  could link a signed-in rider at it and decide which crew a brand-new account
  is pointed at after sign-up. The invite is now remembered by a separate call
  the crew page makes, which a foreign page cannot make for you.
- Your profile picture is now shown only to the people your rider page is shown to — someone you share a room or a crew room with, a friend, or someone who has asked to be your friend. It used to be served to any signed-in account that knew your rider id, and ids travel further than faces should: a chat backlog carries one for every author, so a room-mate could still fetch the photograph of someone who left months ago. Where a viewer has no standing the face falls back to their initial and nothing else on the screen changes — you may see that on a crew roster with no room in common, on a friend request you sent by code, or on a banned person's row.
- A room's own page no longer answers a caller with no session at all. `GET /api/rooms/{slug}` used to hand anyone its name, slug, icon and listed flag — for any room, listed or not — which the share card had already stopped doing. Link previews are unaffected: a listed room's card still names it.
- The per-address limits on signing in, account recovery and the crew door now key on the connection the server actually sees, not on an `X-Forwarded-For` header the caller can write. A server running behind a reverse proxy has to say so with `WATTROOM_TRUSTED_PROXY=1` — the bundled `deploy/` sets it. **Self-hosting behind your own proxy: set it, or every visitor will look like your proxy and share one budget.**
- Saving a ride now has a per-account ceiling of ten a minute, the last rider-created row that had none. A real client posts one ride when a ride ends; nothing legitimate posts more, and each of these rows is up to 4 MB that your data export later has to hold in memory.
- The OAuth sign-in callback now has the same per-address ceiling the passkey door has, and every call it makes to a provider has a 30-second timeout. Without them an unauthenticated loop could aim WattRoom's outbound requests at Google, GitHub or Strava, and a provider that stopped answering held a connection open indefinitely.
- A server set up with a too-short `WATTROOM_SYNTHETIC_TOKEN` now refuses to start instead of opening the ride monitor's door behind it, and an extra passkey origin (`WATTROOM_EXTRA_ORIGINS`) is honoured only when it is a local address — that hatch exists for the dev server's second port.
- The rate limiters that guard sign-in, account recovery and the mail WattRoom sends now bound how many keys they will track at once. Several of them are keyed by something a stranger types — the recovery form's address — so a loop could grow one until the server ran out of memory.
- Your data export and a downloaded .fit now tell every proxy between you and the server not to keep a copy. Without that, a 200 with no caching directive is one a cache may hold by default — and the export is the file with every ride's heart rate and your account's tokens in it.

## [2026.09.118] - 2026-09-17

### Added

- Your data export now contains the files you uploaded: your profile picture
  and every soundboard clip, as files in the zip. The pictures you pasted into
  a room or sent in a message are listed with their ids and sizes, so the
  archive no longer names a picture it does not describe.

### Changed

- Small consistency pass: the workout editor's move buttons say "Move up" and "Move down" with the same chevrons its menu uses, the landing's icons are the app's own, a dialog taller than the window scrolls instead of being clipped at both ends, selected text is readable in the light theme, and the licences page reports a failed load the way every other page does.
- Numbers across the app are set in WattRoom's own face rather than whichever
  monospace your system happens to ship, so a row no longer mixes two
  typefaces. Codes, tokens and addresses keep their monospace, where the
  alignment is the point.
- The ⚑ on a solo ride and a ramp test now says what the tap does before you press it, the way the room's already did, and a copy the browser refuses says so wherever you copy from. Behind both: one clipboard helper, one flag button, one room type and one declaration of the message and code lengths the server and the app have to agree on.
- The Friends page draws one row for everyone on it: a request now carries the asker's face, a link to their page and the same right-click menu an accepted friend has. And the rider page can answer both ways — Dismiss beside Accept, and Withdraw where it only said "asked — waiting on them".

### Fixed

- A flag from a ride now refuses a flight-recorder buffer larger than the recorder can honestly have produced, instead of accepting it and failing silently when the report turns out to be too big to file.
- Fixed a race between promoting a rider mid-ride and the samples arriving from their screen: the role the saved ride and the podium recorded was read while it was being written.
- Fixed: a sprint's "best five seconds" could be measured across a gap in a rider's samples — a dropped connection or a trainer blip — stitching two separate efforts into one and putting the wrong rider on the podium.
- A crew's name is readable in its own header on a phone. For anyone in more
  than one crew it was squeezed to an ellipsis by the two buttons beside it,
  which now take a row of their own. Making a crew your main one is also called
  the same thing on the page as in the sidebar's menu.
- Handing a crew over and banning someone from it are now buttons on the
  people list, not right-click-only actions — so they work on a phone, where
  the page was already telling owners to hand the crew to someone in that list.
- On the crew page, a room's row says how far the room currently reaches, and
  the button beside it says what pressing it will do. The two used to be one
  label, so an open room's only descriptor read "Only its members" — the
  opposite of the truth.
- A crew's people list always names the crew's owner, whatever rooms you have
  in common with them — it used to leave them out and show fewer people than
  the header counted. The list now says how many crew-mates it is not showing
  you, and why.
- The crew strip no longer prints "0 bpm" under every rider without a heart
  rate strap — a permanent zero reads as a broken strap. It shows a heart rate
  only when there is one, the way every other rider surface already did.
- A direct-message row in the sidebar no longer offers "Add friend" to someone
  who already is one — pressing it only ever produced a refusal. The friends
  list and the sidebar now describe the same person the same way.
- On a phone, an action picked from the navigation drawer's own menus no longer happens behind it: the drawer steps aside for the dialog or toast it raised, and a toast now sits above the drawer instead of showing a sliver of itself.
- The crew invite door reports a refused join the way the join form does and its way out says Home, not "your rooms" — a rider arriving by invitation may have none. A one-step workout reads "1 block". And two phone layouts stop squeezing: the rider page gives the name its own row above the button, and the workouts search gets the width to show what it searches.
- Home's "Around right now" no longer says a friend is riding when they are
  only in a room. It shows the same presence badge as the rest of the app, so
  one person reads the same way on every screen.
- The desktop app's floating HUD sits in the bottom-left corner instead of the
  top-right, where it covered part of the video in TV mode. Nothing in the page
  could move it, because it is an always-on-top window of the app itself.
- The desktop HUD now calls a second "on target" exactly when the riding
  screen does. Under a 200 W target it used a ±5 % band with no floor, so it
  read off target while the screen it mirrors read on — at a 120 W target,
  anything more than 6 W out instead of the 10 W everything else allows.
- The floating HUD now says when the trainer has gone quiet even if it never
  sent a reading at all — the case a rider meets with a unit that reports
  cadence or speed but no watts, and exactly when they are looking at the HUD
  rather than the page.
- The button that starts a message from the Friends page, the friend-code copy and the chat composer's attach and GIF buttons are real tap targets now: the message one was a 15-pixel icon, and the GIF button stayed bright while a locked box dimmed the one beside it.
- "Join a crew" and "Open a room" now agree with each other. A rider who is in
  someone else's crew but administers none was offered "Open a room" and then
  handed a sheet that led with joining one, and the dialog in between called
  itself "Open a room" whichever button had been pressed.
- Renaming a passkey now happens on the row, with a box and a Save, instead of
  the browser's own prompt — which the desktop app does not implement at all,
  so Rename there did nothing and said nothing.
- A room playlist's name is no longer a rename box for riders who are not the
  room's coach or owner. Tapping it used to open an editor and then refuse the
  save.
- A refused profile save now says so under the field it is about — FTP, weight,
  LTHR and your address, not just the display name — and a picture that cannot
  be read says so under the picture instead of in the same grey line that says
  "Saved." Emptying your display name is refused rather than quietly refilled.
- The profile form no longer throws away what you have typed. Uploading a
  picture or disconnecting a provider before pressing Save used to put the
  saved numbers back over your edits without saying anything, and the
  auto-upload checkbox used to save whatever was in the name, FTP and weight
  boxes along with it.
- Someone else's trophy case no longer hands back where their XP came from: two of those four numbers were the private progress counts in another unit, so a room-mate could read a badge's progress bar off the breakdown.
- A ramp test now says when the trainer has gone quiet, and its pairing card
  names a trainer that reports everything except watts. A unit that never sends
  power used to leave the ramp running its full length in silence and then hand
  back a 0 W result.
- A reply typed into a notification that the server then refuses now tells you where you are: a notification back, carrying the words you typed and a way into the thread. The toast inside the app waits for you instead of expiring after four seconds into a window you were not looking at, and it shows the whole sentence.
- Riding surfaces: the room's mid-ride TV button is a thumb's size like its neighbours, the ramp's graph clears the phone's floating navigation button, /ride keeps the 16-pixel gutter every other page has, and a trainer that has gone quiet is reported after the same three seconds wherever you are riding — the room used to wait ten. A trainer that sends everything but watts is offered "Pair another device", which is what its own advice says.
- Your own settings for a room — "Notify me" and "Include me on the weekly
  board" — now actually save. Every press was refused by the server, and the
  switch stayed where you put it, so the screen said yes while nothing
  changed. A refused save now says so and puts back what the server holds,
  without undoing a change that saved a moment earlier.
- A room's Settings page no longer nests a second `main` landmark inside the
  room's own, which made screen-reader navigation offer two "main" stops for
  one page.
- In a room: the lounge's layout buttons are a thumb's size, a refused "Set as active" says so where you pressed it, the two "Move" buttons on a planned session say which one moves it, a lost trainer or room is announced as the alert it is, the picker's hover-only remove stops being an invisible target on touch, and the Sessions place's rows stop squeezing on a phone. The word "crew" now means the crew, not the riders in front of you.
- Right-click (or long-press) now works where it did not: the phone's conversation list offers a room its places and a friend the person menu, exactly as the sidebar does, and Home's recent rides offer Share and Delete like the same ride on the history page.
- Settings: a switch that saves itself goes back when the save is refused, and says why beside it instead of at the top of the page; the email address is described the same way on the sign-in page, the confirm dialog and the profile — recovery, and the session mail if you switch it on; a refused ride delete sounds like a refusal; tapping the FTP trend no longer raises the keyboard; "Export everything" says it hands you a .zip with your uploads in it; and a rider with only device-only rides sees the device list rather than an empty panel.
- The button that shares a ride with your friends now says what pressing it
  does on the ride's own page as well as in the list. It used to name the
  ride's current state there, so "Private" was the button you pressed to make
  a ride public.
- The sidebar no longer says "Not in a crew yet" while it is still reading your
  rooms, or when that read fails — a server blip used to tell a rider with ten
  rooms to go and join a crew. It shows the rooms loading, and a failed read
  says so with a Retry.
- Friends: a refused action now says so where you did it instead of leaving a red line at the top of the page, a copy that the browser refuses admits it, a long name gives way rather than pushing Remove off a phone, and right-clicking a room's people line opens the rider the room feed means — not whoever shares their display name.
- TV mode on a solo ride and on a ramp test now shows what the riding screen
  shows: a trainer that has gone quiet, auto-pause and the count back in, the
  spiral release, and the warning that this ride has no crash-safe copy — with
  the "Pair the trainer again" button reachable without leaving TV mode. The
  rider's tile also greys out during a dropout instead of drawing a confident
  0 W.
- A room that empties now records who left when they left. It used to skip the line while nobody was watching, so the room's timeline lost the departure — and the next rider in was mistaken for the same person coming back, and lost their arrival too.
- On a phone a toast no longer sits over the button that opens navigation: the stack drops below the header bar, so the way out of a page is reachable even while an undo toast is waiting for you.
- Fixed: "against your best" on a ride page found nothing whenever it was asked without a ride to exclude, so a rider comparing a workout to their own history was told there was none.

### Security

- Fixed: the undo behind a dismissed friend request could be called without one, which made a request rather than restoring it — two calls and a stranger was your friend, with access to your messages and your presence. The undo now works only where a dismissal happened.
- `/metrics` now has its own listener on port 9091 and is no longer served on
  the app's port, where only an edge proxy's configuration kept rider counts
  and runtime internals off the internet. **Operators upgrading must move their
  Prometheus job and any deploy check from `:8080/metrics` to `:9091/metrics`**
  — the old address answers a 404 that says so. `WATTROOM_METRICS_ADDR` changes
  the port; the empty string turns the listener off.
- Disconnecting Strava now also removes the Strava activity ids your uploads
  left behind, instead of keeping them indefinitely. Your rides stay on Strava;
  what goes is our copy of their numbers, which is what Strava's terms ask for.
- Fixed: when the GIF provider could not be reached, the failure was logged with the request URL — which carries the server's API key — into the log ring that rider reports attach to a public issue. The refusal now says what failed and nothing else.
- Fixed: the ride routes — including deleting a ride — accepted a mutating request from another origin. The one cross-origin check every other route goes through was being skipped for them.

## [2026.09.117] - 2026-09-16

### Added

- A rider in more than one crew can make one their main crew, from the crew's
  page or the crew row's menu. The sidebar opens in it on every device, instead
  of whichever crew happened to be listed first.

### Changed

- Joining a crew comes before opening a room for a rider who administers no
  crew. Home and the "open a room" sheet used to lead with "Open your first
  room — it makes your crew", so every newcomer was steered into founding a
  crew of their own; that is still on offer, one step down.
- The bounds on FTP, weight and LTHR are now declared once and shared by the
  server and the app, so the number a form lets you type and the number the
  server accepts can no longer disagree.

### Fixed

- Dragging a file onto the music library or the soundboard's clips no longer
  flickers its highlight off and on as the pointer crosses the buttons and
  text inside the drop area.
- A rider who opens a crew's invite link and signs up now lands in that crew.
  The invite used to live in one browser tab, and a new account's email
  confirmation opens another — so the rider came back to an empty Home with
  no way to the crew they were sent to. The door now remembers the invite on
  the account until it is joined, and every landing follows it.

## [2026.09.116] - 2026-09-14

### Changed

- The landing page now names the category above its headline — WattRoom is a Zwift alternative — so a search result's description matches what the page actually says.

### Fixed

- The WattRoom mark now shows beside the site in Google results instead of a generic globe, and results are labelled "WattRoom" rather than "wattroom.ch". The served page carries its own icon, canonical URL and site identity, so a crawler that does not run JavaScript sees all three.
- Switching networks in a room — wifi to ethernet, say — no longer leaves you invisible to everyone while voice keeps working. The app notices within five seconds that the room went quiet and rejoins by itself. When your own device loses its network, the banner now says so instead of "Reconnecting…", and the room comes back the moment the network does.

## [2026.09.115] - 2026-09-12

### Added

- Right-click anyone in a room and pick **Connection** to see how their link is
  doing: their ping in milliseconds, what the voice server makes of their
  connection while they are in voice, and whether they are on a PC, a phone or
  a tablet. The ping is measured by the server rather than reported by the
  rider's own browser, so it means the same thing for everybody in the room.
  Your own panel also shows your public IP address — yours alone, on your own
  screen; nobody else in the room can see it, and it is never stored.

### Fixed

- Your account export now carries the rest of what the app shows you: your soundboard clips, your coach-access tokens, your crew standing and the crews you own, the sessions you scheduled (not only the ones you said yes to), the rooms you own with their settings and calendar link, who you let through a private room's door, your per-room notify and weekly-board choices, your emoji reactions, where each ride was delivered, and your friend code, calendar link and pending email address. Edited and picture chat lines now export their edit time and picture, and a ride exports the FTP it set. As with uploaded music, clip audio stays out of the zip and a row names the clip it belongs to.
- A ride nothing is backing up now says so. When the browser's storage will not
  open — a private window, site data switched off, a full disk — the ride used
  to record an hour with no copy to recover and never mention it. The room and
  the ride screens now carry it as persistent status, before the first pedal
  stroke. A browser that refuses storage by throwing (Firefox private windows)
  also no longer stops a solo ride from starting at all.
- A room ride the server loses now has a way back. If the server restarts
  mid-session, the room reappears without it — and the browser used to mark the
  copy it recorded as finished, which threw away the last one in existence.
  It now keeps that ride, and the room tells you so with a link to download it
  as a `.fit` file. The ride still does not reach your account: the hub keeps a
  session in memory until it closes, and a `.fit` you can upload elsewhere is
  what the browser's copy can offer.

### Security

- Your sign-in picture from Google, GitHub or Strava is now copied into
  WattRoom once and served by WattRoom. Until now your browser fetched that
  picture straight from the provider every time a room, roster, chat or friends
  list drew your face — which told them which room you were in and at what
  minute, on every visit. Nothing reaches a provider's servers any more, and
  existing accounts are converted the first time the upgraded server starts. A
  picture that cannot be copied leaves your initial in its place, and you can
  always upload one of your own.
- With those pictures served by WattRoom, the last piece of the
  Content-Security-Policy is now enforced rather than only reported on: an
  image may come only from WattRoom itself and the handful of hosts the app
  knowingly draws media from, so an injected image has nowhere to send your
  address. The second, report-only header is gone — it was worth carrying only
  while one directive was still waiting on this change.

## [2026.09.114] - 2026-09-11

### Fixed

- `2026.09.113` never reached anyone. The release gate rides a real workout
  against production before it keeps a new version, and that harness could not
  start — which read as a failed ride, so a healthy release was rolled back on
  arrival and every release after it would have been too. Nothing was wrong
  with `2026.09.113` itself: everything its notes describe ships here.

## [2026.09.113] - 2026-09-11

### Added

- A room can hold 50 planned sessions and an account 200 saved workouts; going past either says so and names the one that has to go, instead of failing quietly. Your rides stay uncapped — the history is the point. Long shelves now load a page at a time, so a shelf built up over years shows all of it rather than the first slice.
- Lost every way into your account? The sign-in page now has "Lost your
  passkey or sign-in?", which emails a one-time link to the address you
  confirmed on the account and signs you back in. Opening it signs that
  account out everywhere else, so whoever else was in it is out before you
  are in — and the account alarm emails now carry the same way back. Needs a
  confirmed address and a server that can send email.
- Setting up now asks for your FTP and weight instead of quietly riding on 200 W and 75 kg. Until you answer, Home says that FTP is a starting guess rather than showing it like a measured one, and holds back w/kg — every workout target, your execution score and your training load scale from these two numbers, so a placeholder makes a whole season of them a guess. A ramp test still fills it in for you.
- Notifications now offer themselves. The first time a session is planned in
  one of your rooms, Home offers to turn them on, so the app can tell you the
  room is riding while it sits behind another window. Nothing asks your
  browser for permission until you press the button, and the offer is gone
  for good once you answer it either way.
- **Ride card** — download a ride as a square picture: the power trace coloured by zone against your FTP line, where the time went, the headline numbers and your power curve, on the dark WattRoom card. Strava's API takes the ride but never a photo for it, so the card is the half you add yourself — save it, then attach it to the activity that was already uploaded. It's on the ride's own page next to Download FIT, and on the screen you're standing at when the ride ends.
- Riding alone now counts you in: three seconds and a 3-2-1 before the clock starts, so you can tap Start and get back on the bike before the first target lands. The ramp test counts in the same way, and Cancel during the count-in puts you back on the setup screen with your trainer still paired.
- A terms of service page at `/terms`, linked from the sign-in screen, the landing page and the legal footer: what WattRoom is (an alpha on one server), what you may not do in a room, that your messages and rides stay yours and train nothing, how moderation and account closure work, and that Swiss law applies. The privacy page also now names where the service runs — Natron Tech AG's own infrastructure, in Switzerland — instead of saying only who runs it.
- A third-party notices page at `/legal/licenses`, linked from the legal notice: every open-source component WattRoom ships — 126 in the web app, 36 in the server — with its version and its full licence text. Required by the MIT, ISC, BSD, Apache and Open Font licences the app is built on, and regenerated automatically so a new dependency cannot ship unnamed.
- A workout's sprint block is a real sprint moment in a room now, not just a change of resistance: the klaxon counts everyone in on the same second, the numbers go live while you are on it, and the w/kg podium lands when it ends — the same as a sprint a coach arms by hand, Sprint Snob included.

### Changed

- The buttons say one thing each. **Cancel** no longer means four things: the
  red button on a planned session says **Cancel session**, a countdown says
  **Stop the countdown**, a friend request you sent says **Withdraw** (and now
  tells you it went, with an undo), and leaving a half-shaped workout says
  **Discard**. A confirmation's safe answer is **Keep it** everywhere except
  mid-effort, where it still says **Keep riding** or **Keep going**. Going home
  from a room says **Back to your rooms**, the Lounge is capitalised like the
  place it is, lifting a crew ban is **Unban from the crew** in the row and the
  menu, building a workout has one verb, and riding alone is **Ride solo**
  wherever it is offered. Destructive right-click entries now sit last behind a
  separator, the session picker and your rider counts teach instead of
  apologising, and toasts end in a full stop.
- Handing a crew to someone else now asks the same question every other
  unrepeatable action asks, in the same words: the safe answer is "Keep it",
  the button that does it carries the danger colour, both are thumb-sized, and
  the dialog opens on the safe answer so a stray Enter cannot give your crew
  away. It also spells out what you lose — you drop to admin, and only the new
  owner can hand it back.
- The app's first load now arrives as 6 files instead of 122, and 34 KB less over the wire (110 KB gzipped, down from 145 KB) — the shell used to be split into a long tail of chunks, 65 of them under 600 bytes.
- Four actions that could not be taken back no longer happen on a single click. Resetting your calendar link, resetting a room's calendar link, removing a passkey and discarding a recovered ride now ask first, and each says what it breaks — that every calendar on the old link stops updating, that the authenticator cannot re-create the same passkey, that a recovered ride's samples are on this device and nowhere else — before you commit to it.
- One name per destination. The page at `/u/<id>` is now called your rider page
  everywhere it is offered — right-clicking a rider says "Rider page" rather
  than "View profile", and Home's level tile no longer calls it the trophy
  case. "Profile" now means only the settings section where you edit your own
  details.
- A room's streak is now labelled "this room's streak" in the Lounge and on the Sessions page, because it is not the streak that pays you. The XP streak bonus has always counted your own weeks — anywhere you rode, this room, another, or solo — so joining a room on a long run does not pay you for other people's rides, and a solo winter still builds a streak. The ride summary now says so too.
- The screen you land on when a ride ends looks like the rest of the app now: an icon on every number, and the power trace filled in your zone colours against the FTP line instead of a thin flat stroke. Same numbers, told with the weight they deserve.
- Three things moved to where you would look for them. The two sprint settings — "Sprints stay in ERG" and the sprint grade — are now on Settings › Equipment with your trainer, instead of on Profile; the grade sits under Advanced and both save themselves as you set them. Your calendar link is now on Settings › Your data with the export, and Home's What's next points at it. And Sign out is on the menu your avatar opens, bottom-left, rather than only inside Settings › Your data between "Export everything" and "Delete account".
- Entering a room is called **Walk in** everywhere now — the sidebar, Home, a friend's row, a DM, a room's chat read from outside and the invite door all used to word the same door differently. A ride you are stepping into mid-session is still **Join the ride**, and a crew code is still **Join crew**. The RSVP button on a planned session and the share button on a ride now say what pressing them does rather than where you already stand.

### Fixed

- A room that keeps a weekly board now says so on its join door, before you
  walk in. Walking into one used to put your kJ and time on a board beside
  everyone else's with nothing having mentioned it — the board is the one room
  surface that publishes a number from your own rides, so the door now names
  what it publishes, that it resets each Monday, and where to take yourself off
  it. A room with no board says nothing, and nobody outside a room can read
  what is on one.
- Starting a session and cancelling during the 10 s countdown no longer leaves
  a session card in the room. A countdown nobody rode out is not a session, so
  it stores nothing — and a card for a session that did run now measures the
  ride rather than the ten seconds of counting in front of it.
- Dim text is legible again. Chat timestamps, the sidebar's room names, the rooms you cannot enter, the composer hint, the offline roster and every other faded line now meet the WCAG AA contrast floor in all ten themes, on both the light and the dark desk — several were previously under 2:1.
- Deleting the last room of a crew nobody else is in now deletes the crew too, instead of leaving you with one you could not leave, hand on or delete. The delete confirm says so first, and names what goes with it — the crew's name, its logo and its invite link — so your next room starts a fresh crew. A crew that still holds another room or another rider is untouched.
- Escape closes the session picker and the people sheet again: since the last release both refused it, because they count themselves open for the jukebox dock and the room read that as a dialog stacked on top.
- Your account export now carries the music library you uploaded: every track's title, artist, album, tags and BPM, and a playlist entry that points at one of your uploads now names it instead of exporting a blank. The audio files themselves stay out of the zip — a track's row names the file it belongs to. The privacy page now says what we store about uploaded music, which it had never mentioned.
- Your FTP chart now marks a ramp test's result on the test itself, the day you take it, instead of waiting for your next ride to show the new number. The line still follows the FTP each ride was scored against; the new diamond is what the test measured.
- Loading older rides in your history no longer steps over one. Two rides that
  started inside the same second landed on either side of a page boundary and
  the second of them was quietly left out, so a ride you rode was missing from
  the list with nothing to say so. A ride saved twice from one start is now
  impossible rather than merely unlikely.
- Self-hosted instances: the container image now ships the `/data/tracks` and `/data/feedback` mount points owned by the user the server runs as, so a fresh Docker volume is writable. Without it uploads and in-app feedback reports failed against a container that started and reported healthy — existing deployments need a one-time `chown 65532:65532` on those volumes.
- Deleting a ride no longer costs you a level. The ride's XP now stays on your
  lifetime total when you throw the record away — you rode it, and deleting it
  is privacy, not un-riding — so your level, and the badges hanging off it, hold
  where they were.
- A coach model reading your rides over MCP can now page past the first
  answer, and does not step over a ride at the boundary. `list_rides` read a
  page cursor it never told anyone about, and the one it asked callers to
  rebuild was accurate only to the second.
- Opening any dialog no longer freezes the page's controls: since the last release the "Open room" button in the sidebar's sheet (and every other form behind a dialog) stayed disabled however much you typed.
- The sidebar always says where you are. Finding a room, and reading messages
  from a link or with the conversation list folded away, used to leave the
  whole column unlit — nothing marked as the page you were on.
- Music, Workouts, Rides, Friends, What's new, Find a room and a crew's settings drew their title a size smaller than every other page. They are all the same size now.
- Deleting a saved playlist, or dropping one track out of it, can be taken
  back. A menu click used to delete a whole named list with nothing but a note
  that it was gone, and removing a single track said nothing at all; both now
  say what went and offer Undo, which brings the playlist back with its tracks
  in order, or returns the track to the place it held in the list.
- A finished ramp test no longer reports an execution score. The ride still lands on your history with its work, power curve, FIT and Strava export — but a ramp is ridden in ERG against its own climbing target, so the percentage only ever said the trainer held the wattage. It now reads "not scored", which also means a ramp no longer pays the execution half of its XP: the kJ you turned still count, the bonus for hitting targets you were being held on does not. Ramp rides already saved keep the numbers they were saved with.
- One word for trying a failed thing again: "Retry". The room directory, Music, the workout editor and a sensor card that could not connect said "Try again", and in the directory and Music the button sat inside the message instead of beside it. Connecting a sign-in provider that failed now gives you a Retry button too, where it used to just tell you to try again.
- Deleting a ride asks on the same dialog as every other irreversible action, with "Keep it" taking the focus first — pressing Enter as the question appeared used to delete the ride.
- The power line on the ride graph keeps the whole ride again. Past fifteen minutes it used to drop the oldest readings, so the start of a long ride vanished from the graph, the TV mode and the saved summary.
- A room's "Notify me about this room" switch now links to the setting that
  turns off every room's mail at once, and names it correctly: it sits under
  Settings → Notifications, not on your profile.
- A room's reach reads the same wherever you change it. Shutting a room from the crew page now says "Only its members" — the same step the room's own "Who can find this room" ladder offers — instead of "Make private", which was a second name for the same state and left you hunting for the setting you had just used.
- A workout's sprint blocks are sprints in a room again: the trainer flips to your slope and the block counts itself in, instead of silently going to no resistance at all. Solo rides were already right.
- A finished session's card in the room now opens your own ride from it. The card still says only who was there and for how long — a room's history is shared, your watts are not — but the numbers that session produced are one tap away instead of nowhere.
- A database hiccup at the moment you open a room no longer reads as "you are not a member": the room socket and the voice token answer with a retryable failure and log it, and the app keeps reconnecting instead of believing it was thrown out.
- A friend whose laptop went to sleep, dropped off Wi-Fi or lost signal mid-ride
  no longer sits in a room's roster — or on your friends list as "riding" — for
  as long as the network takes to notice, which could be forever. Every socket
  is now pinged every 30 s and dropped when it stops answering, so the presence
  you see is presence that is really there, and a rider whose connection died a
  few times can still get back in rather than running out of connections.
- With the same trainer open on two of your screens, only the screen that
  holds it now sets your resistance. Both used to write the trainer once a
  second, so a ±% nudge on one screen was overwritten by the other and the
  resistance flickered between two targets. The other screen still shows your
  watts and can still forget the trainer; when it takes the trainer back —
  after a dropped connection, or once you forget it elsewhere — it applies
  the interval's current target straight away.
- Your Load chart, your riding streak and your early-bird and night-owl trophies now use your own calendar day instead of UTC. A ride that finished at 00:30 no longer lands on yesterday, a ride at 07:30 counts as early where you actually live, and the week your streak bonus is paid for is the week you rode. A room's own numbers still run on UTC weeks, because a room's riders are in several timezones.
- Fixed a rider page that could fail to load, and a streak bonus that could quietly go unpaid, for riders whose browser reported an unusable timezone name.

### Security

- A crew's invite link no longer tells anyone holding the code how many riders are in the crew. The count was on the wire before you signed in; it is now a crew member's to see, on the crew's own page. The invite still names the crew and shows its picture.
- WattRoom's Content-Security-Policy is now enforced by the browser rather than
  only reported on: scripts, styles, fonts, ride audio, workers and embedded
  frames may come only from WattRoom itself and the official YouTube player, so
  an injected script has nowhere to load from. Which image hosts are allowed
  stays report-only for now — a sign-in picture from Google, GitHub or Strava is
  served by them, not by us, and locking that down without breaking those faces
  needs WattRoom to serve them itself first.
- Exporting your data is now one export at a time per account. Building the
  archive reads and unpacks every ride you own, and nothing stopped that from
  running several times over at once — a double-click or a second tab paid for
  the whole thing twice. The second request now says your export is already
  being built and to ask again once it finishes, and your own export is never
  slowed by anyone else's.
- Adding a passkey now waits for your confirmed email address on the server, not only in the app. An account that has to confirm one is told so instead of quietly gaining a credential that nothing could recover. Accounts from before the requirement, and servers that cannot send email, are unaffected.
- WattRoom now sends a `Permissions-Policy` naming the only three device
  features it ever asks for — the camera and microphone for voice and video,
  and Bluetooth for your trainer and sensors — and denying location and
  payment outright. Nothing you can do in a room changes; what changes is that
  anything embedded in the page can no longer inherit access to your trainer
  or your microphone.
- A link preview no longer tells one rider what another has read. A preview the
  server had already fetched for somebody else came straight back, and that
  instant answer settled a question nobody should be able to ask: has anyone on
  this server opened this link in the last half hour? It worked on links that
  draw no card at all — an unlisted document, a job posting — so it was a
  reading list, not a preview. Previews are now remembered per rider, so a fast
  one only ever means you looked at that link yourself. What you see in chat is
  unchanged.
- Turning a ride into a .fit file now requires being signed in, like every
  other ride route. Nothing changes for riders — both buttons that do it sit
  behind the sign-in gate already — but a stranger can no longer make the
  server encode six-hour rides for free. A self-hosted server run without a
  database no longer offers the export at all.

## [2026.09.112] - 2026-09-10

### Fixed

- Posting to a room's chat from outside the room now has the same per-account ceiling the socket and direct messages have: sixty lines a minute, sixty pictures an hour, refused with a clear "a moment, then again" rather than accepted without limit.
- The account export is built in full before it is sent: a failure part-way now answers with an error you can retry, instead of a download that silently stops short.

## [2026.09.111] - 2026-09-10

### Fixed

- Nine small API refusals now say what happened: a database hiccup no longer reads as "not signed in" or "not a member", a picture from another room attached to a chat line is refused with a field the app can point at, banning a rider by an oddly-cased id now also closes their socket, a crew you were removed from answers "no crew here" like every other crew route, names are bounded in characters rather than bytes so accented names get their full length, and the health and LiveKit-webhook routes answer in the API's error shape.

## [2026.09.110] - 2026-09-10

### Added

- Desktop app: the window opens where you left it — size, position and maximized — and falls back to the main display's default position when that screen is gone.

### Fixed

- Renaming a soundboard clip edits in a field of its own, and deleting one asks in the app's dialog. Planning a session: the day chips announce which one is chosen, and a time the box cannot read says so instead of silently snapping back.
- A toast with Undo no longer vanishes before you can reach it, timed toasts pause while your pointer or focus is on them, and the toast stack sits two Tab presses from the top of the page. Escape closes only the topmost dialog. On a phone, Tab stays inside the open navigation drawer.
- The crew and room icon picker walks with the arrow keys and has one tab stop, as a radio group should.
- Keyboard and screen-reader riders: closing a right-click menu puts focus back where it was instead of at the top of the page; the chat's @ list, a menu's fader, a reaction you pressed, a rider's presence dot and the voice gate meter now say what they are and what state they are in; the session countdown and the sprint klaxon are announced once instead of every second or not at all; the sidebar's navigation has a name; the jukebox's sync dots respect reduced motion.
- The small "live", "N new" and badge-earned lines are readable again: the magenta and violet stay on their dot, bars, line or tick, and the words are drawn in ink.
- Desktop app: a sign-in link from the browser is accepted only after the app itself sent you there, and it never loads over a ride in progress — a signed-in app says so instead. An updater that keeps failing is no longer silent: after three failed checks Home offers the download. Windows and Linux lose Electron's default menu bar under the app's own strip; macOS keeps copy, paste and reload.
- "Your own crew" is the one made for you with your first room, even after someone hands you another: a new room lands there, and Home's getting-started card sets up that one.

## [2026.09.109] - 2026-09-10

### Added

- A crew's owner or admin can make a new invite link from the crew's settings; the old code and every link carrying it stop working at once, so a link that got somewhere it should not have is no longer permanent.

### Fixed

- Desktop app: the heads-up display stays open instead of closing itself the moment it appears; a crashed window shows the retry screen instead of going blank; a long reply typed into a notification is refused rather than silently cut; the update prompt reaches a window reopened from the Dock; the embedded player can no longer inherit the app's microphone or notification permissions; the download page and the home offer describe what the app actually adds.

## [2026.09.108] - 2026-09-10

### Fixed

- Joining a crew with one room lands you in that room, and the crew page puts its rooms and people before the invite code. Making a listed room private from the crew page says it leaves the directory too, and Undo brings both back. The crew door counts its owner once. A banned person's row links to their page and has the same menu as everyone else's, with "Lift the crew ban" in it.

## [2026.09.107] - 2026-09-10

### Added

- A session starting in one of your rooms reaches you wherever you are in the app — a toast in front, a system notification behind another window — not only once you are already in the room.

### Fixed

- A video or track that fails only in your browser no longer skips it for the whole room: you sit that one out and rejoin on the next, while a video nobody can play — blocked, removed, or a track that is gone — still moves the room on. A soundboard pad no longer lights for a press the server dropped inside its one-a-second limit; the pads dim until the next press may go.
- The sidebar jukebox's play, skip, ±30 s and stop-for-me buttons are big enough to tap mid-ride.

## [2026.09.106] - 2026-09-10

### Fixed

- Cancelling a planned session says what is certain — who loses the plan, and an email only when one will actually go. "Move…" opens on the time the session has instead of an empty field. Home's empty calendar links straight to a room's Sessions place.

## [2026.09.105] - 2026-09-10

### Fixed

- A planned session that was started no longer offers itself again after the ride: the Sessions place and the sidebar's "next" line drop it, the hour-before email is not sent for it, and a coach cannot start the same plan twice. The Sessions place lists every upcoming plan instead of silently stopping at ten.

## [2026.09.104] - 2026-09-10

### Fixed

- Reading a room's chat from Messages now shows the "starts at" line ten minutes before a planned session, the same as inside the room.

## [2026.09.103] - 2026-09-10

### Fixed

- The hour-before session email says how far off the start really is — "in 30 minutes" for a plan made half an hour ahead or moved inside the hour — instead of "in an hour" whatever the gap. A rider banned from a crew no longer receives that crew's planned sessions in their calendar feed or their inbox. The session-email switch waits for a confirmed address and says what it turns on (planned, moved, cancelled, and the hour before). "Start now" reads the same clock as the room's reminder line.

## [2026.09.102] - 2026-09-10

### Fixed

- Deleting your account also removes the music you uploaded from the server's disk, not only its listing; a song someone else uploaded too stays for them.

## [2026.09.101] - 2026-09-10

### Changed

- The privacy page names every YouTube host the jukebox contacts — the player script and link lookups from www.youtube.com, artwork from i.ytimg.com — and says the player is created when you enter a room.
- "Email me when a session is planned" moved from Profile to Settings → Notifications, next to the browser notifications, and saves as soon as you flip it. The profile's email field points there.

### Fixed

- The docked player never takes a seat smaller than the 200 px YouTube requires — a sidebar dragged to its floor keeps the dock in its corner, and the floor itself is wide enough for the rail's seat. Moving the soundboard fader during a clip keeps the clip's own gain. "Stop the music for me" ends when you leave the room, so the next room plays.
- A trainer that reports over Bluetooth but never sends watts is told apart from a silent one: the pairing card and the room's banner say it sends no power and suggest a power meter, instead of "turn the cranks".
- Push to talk says its key — hold Space — wherever it is offered, and is not offered on a phone or tablet, where there is no key to hold. The room's Sound panel uses the same device pickers as Settings, unnamed-device hint included, and the mic, camera and share buttons announce their on/off state to screen readers.
- Forgetting a trainer or a sensor while it was still reconnecting no longer leaves a Bluetooth link open that nothing owns. In a room, a trainer that stops sending watts is called silent on your own clock, even while the room's connection is down. A ride that ends in the half second between a sprint's flat and its hill no longer writes the hill to a trainer that was just released.

## [2026.09.100] - 2026-09-10

### Added

- Typing `@` in a room's chat offers the people in it: arrow keys and Enter or Tab complete the name, Escape puts the list away.

### Fixed

- Picking a camera while yours is off now picks the camera that opens next, and "System default" no longer fails silently; a camera switch the browser refuses says why. Leaving voice takes the "another tab has the mic" and "let me hear" strips down with it. A network blip no longer moves your mic to a background tab. The "and its sound" note no longer outlives a share ended from the browser's own bar. The voice-failed recovery button comes back the way you left, muted if you were.
- A trainer that splits its Indoor Bike Data across two Bluetooth notifications (cadence in one, power in the next) no longer reports 0 rpm on every sample. A control-point answer that arrives after its timeout no longer counts as the answer to the next command, so a target the trainer rejected is not reported as applied.
- Opening a room, or joining a crew with a code, from the sidebar's + no longer leaves the "Open a room" sheet standing over the room you just landed in.
- Pressing Pair in a room takes the trainer you paired on Settings › Equipment as it is, instead of opening a second Bluetooth chooser over a link that was still up.

## [2026.09.99] - 2026-09-10

### Added

- Settings → Voice & audio lets you choose your microphone, camera and speakers before you are in a room. The pick is the one your next voice join uses, and a "name them now" link grants the mic once so the list shows names instead of numbers.

### Fixed

- Following "Get the desktop app" from the sidebar, or the legal and privacy links, no longer drops you out of the app: signed in, those pages open inside the shell with the sidebar and the way back still there.
- When the trainer drops out mid-ride, the "pair the trainer again" button now hands the new connection to the ride that is running, instead of pairing a second trainer the ride never listened to; the ramp test gets the same button. Start waits while a paired trainer is still reconnecting, and the app no longer opens a second device chooser for a trainer it already has.

## [2026.09.98] - 2026-09-10

### Fixed

- "Export everything" now carries the rest of what the account holds: which sign-in providers are connected and the ids they know you by, your passkeys' names and dates, your LTHR, timezone, the Strava switch and when your address was verified — never a token or a credential itself.
- Home's "getting set up" card now appears for every new account — it used to show only for riders who owned a crew, so the account that needed it most saw nothing — and its first step reads "Take your first ride", which is what it checks. Home also says where rides land before you have one, an old /sessions link now scrolls to the sessions, and the "new account" notice reaches riders who arrived through an invite link.
- Two trainer fixes: the trainer is now told to release its resistance before the app lets go of it at the end of a ride or on unpair — a Kickr used to keep the last target it was given — and in a room a trainer whose Bluetooth link drops and comes back mid-block gets its target set again instead of freewheeling for the rest of the interval.

## [2026.09.97] - 2026-09-10

### Changed

- Messages: a wide picture no longer runs off a phone screen; the empty Messages page and the sidebar point at Friends to start a first conversation; opening a thread no longer marks it read before its lines have loaded; an edit in a direct message says "they see the change" rather than "the room"; and direct messages no longer refuse two quick lines for a rule only rooms have. Your export now carries a direct message's picture id and edit time.

### Fixed

- A room ride whose connection dropped near the end and came back after the session closed now gets its last minutes added to the saved ride — its duration, energy, score and XP grow with them — instead of losing everything after the drop. Medals stay as they were awarded in the room.

## [2026.09.96] - 2026-09-10

### Changed

- Removing your recovery email now asks first, in the same words the account-delete does, since it also removes the only way back in and every account alarm; the delete-account warning now says the rooms you own go with you for everyone in them; the privacy page lists the third strictly-necessary cookie a passkey sign-in sets; and the "address removed" alarm is only sent once the removal actually happened.

## [2026.09.95] - 2026-09-10

### Fixed

- Deleting your account now also removes WattRoom from your Strava's authorized apps, the way disconnecting Strava already did — a full purge no longer leaves the app listed there.
- A direct-message thread with more than 200 lines now opens at its newest messages, and the line you just sent appears at once — it used to open weeks back and your reply could take a while to show.
- When your conversations cannot be loaded, the Messages page now says so and offers a retry instead of showing you an empty list.
- Replying to a message from the notification itself: if the reply cannot be sent — you are no longer friends, it was too long, you were offline — the app now says so and shows your words, instead of dropping the reply without a trace.
- The passkeys section in Settings now says when the list could not be loaded and offers a retry, instead of telling a rider with passkeys to "add one".
- A picture or GIF in a chat or a direct message now has the same right-click and long-press menu as any other line: react, copy, the sender's page. On a phone it was the one message you could do nothing with.
- Removing a friend now closes the conversation the way it was meant to: it leaves both riders' message lists, they stop receiving each other's current name, picture and level, and the thread's history stays readable with the box shut and a line saying why — instead of an open box whose Send was refused.

### Security

- Security: direct messages now have a ceiling per account — sixty lines, edits or reactions a minute and sixty pictures an hour — so one account cannot flood a friend's thread or fill the server with images. Past it, the app asks you to wait a moment.
- Security: a sign-in link meant for the desktop app can no longer be redeemed by a form on another website, and the per-address sign-in limits can no longer be sidestepped by writing your own forwarded address. Both were found by an audit; neither is known to have been used.

## [2026.09.94] - 2026-09-10

### Added

- The ramp test gets the ⚑ and the TV view a workout ride has: flag a problem mid-test and send it with a note afterwards, and put the test on the big screen with one tap.

## [2026.09.93] - 2026-09-10

### Changed

- When the trainer goes quiet mid-ride, the riding screen now offers the pairing card under the warning instead of a warning alone, and a trainer that never reports a watt counts as lost from the start. The ramp test shows the same pause, count-in and spiral-guard status a workout ride does, and Settings › Equipment shows your live watts even while a room holds the trainer.

### Fixed

- The seconds your own guard takes — auto-pause, the count back in, the spiral release — no longer count against your execution score on the saved ride or on a room's live meter, only ever on the meter you watched; a spiral trip used to show as ten missed seconds on the ride page.
- Riding alone now sounds like riding in a room: auto-pause, the resume countdown, the spiral guard letting go and coming back, a trainer dropping out and recovering, a sprint's klaxon and gun, and the end of the ride all announce themselves — on the ramp test too. Before, a solo ride only beeped on a block change.
- A sprint block in a solo workout now takes the screen the way it does in a room: a count-in, the window with your watts and the seconds left, instead of "no target — spin easy" for the fifteen seconds you were meant to go all out. The mid-ride buttons use the standard riding size, and Skip block is greyed out on the last block.

## [2026.09.92] - 2026-09-10

### Changed

- Section labels and page titles are set in one consistent size and spacing across the app — a handful of pages had drifted to their own slightly different lettering.
- The app's first load is lighter on every page outside a room: the voice, camera and jukebox code now arrives when you walk into a room instead of with the sign-in page, the ride log or a phone spectator's first screen.
- A room sends the workout definition to each rider once, when they arrive or the coach picks, instead of every second: less data on the wire and less work on every phone in the room during a ride.

### Fixed

- Planning a session in a room: when the server refuses the time, the picker now stays open with your workout and time still chosen, instead of closing and making you start over.
- The ramp test no longer ends itself — and offers you an FTP — when the trainer signal drops or the spiral guard releases the step; it says "signal lost" instead and keeps going once samples return. "Test again" actually starts a fresh test, and every page now gives the same length for it.
- A solo ride that runs to its end now lets go of the trainer, the screen lock and the recorder the way End ride does, so a .fit exported from the summary is exactly the ride that was saved. Auto-pause and the spiral guard now count seconds rather than trainer readings, so a trainer that reports twice a second gets the same three and five seconds as every other.

## [2026.09.91] - 2026-09-09

### Added

- The Rides page marks a ride that could not be sent to Strava and says how many there are, so a failed upload no longer hides until you open that ride.

### Changed

- The privacy page now names every email WattRoom sends — the address confirmation, opt-in session reminders and the account alerts you cannot switch off — and has a "What other people see" section: what friends, room-mates and visitors to your rider page can see of you.

### Fixed

- A solo ride that paused mid-block is now scored against the blocks you actually rode: the saved execution score agreed with the live one only on a ride that never stopped, because the server counted seconds by their place in the record rather than by the workout clock.

## [2026.09.90] - 2026-09-09

### Fixed

- A chat line you send while reading older messages no longer scrolls the log away from where you were; the "new messages" button remains the way back down.

### Security

- The server now tells browsers to stay on HTTPS once they have seen it there, forbids any base-URL or plugin injection outright, and reports (without yet enforcing) a full content-security policy so any violation shows in the browser console before it can ever block a ride.

## [2026.09.89] - 2026-09-09

### Added

- The workout editor can now add warm-up and cool-down ramps, and a steady block can be written in watts instead of a percentage of FTP — one link switches the unit and carries the number over, and a block already written in watts is shown as such instead of as 0 %.

### Changed

- The desktop app asks which trainer or sensor to pair in its own window instead of a system alert, and keeps listening while you read the list — a strap that wakes up a second late now appears instead of being missed. It also stops silently reusing the last device you picked, so pairing a different trainer works again.

### Fixed

- Your trainer stays paired when you walk around the app. Pairing on Settings › Equipment and then opening Ride showed "Not connected" over a trainer that was still connected, and pairing again put two connections on one machine.
- A heart-rate strap or power meter that drops now reconnects itself, the way the trainer always has, instead of quietly reverting to "Not connected".
- Right-clicking or long-pressing a chat line now leads with the person: their profile, a message, a friend request and, for the room's owner, a ban; the face beside a line opens their page. A line you send scrolls into view even if you had scrolled back, and a "new messages" button appears when lines arrive behind you. Reaction counts are easier to tap, the session picker says when your shelf is still loading rather than "nothing matches", and deleting a room says it takes the chat, the planned sessions and the recaps too.
- Revoking a coach-access token now asks first and names the token, since it cannot be undone; the once-shown token and the Claude Code command each get a Copy button, and a refused clipboard says so instead of pretending.
- The execution score on a saved ride now matches the one you watched while riding it. Trimming the intensity used to leave the two disagreeing — the ride screen banded your trimmed target, and the ride's own page re-scored the workout as written, so a rider who eased off 5 % finished at 100 % and found 93 % a click later, with the XP to match.
- Sending two chat lines within a second now says so and keeps your words and picture in the box instead of dropping the second line silently, and a picture that failed to upload stays attached for another try; a room-banned coach can no longer plan or move sessions through a stale role; a session starts only once the room has taken the picked workout, so a refused pick shows its reason; a member no longer sees an active-playlist picker that would fail; End and the countdown's Cancel are full-size; copying the calendar link says when the clipboard refused; and the room's chat shows a loading state and a Retry instead of "Nothing said here yet" while its history loads.
- A trainer or sensor that is reconnecting says so on its card, in the fault colour, with a button to give up on it — instead of an endless "Connecting…" with nothing to press.
- Sharing a screen from the desktop app no longer sends your machine's sound
  whether you wanted it or not. While a screen is live, the share notice
  carries a sound button beside "Stop sharing": one press takes the sound out
  of the room and closes the tap, and the answer is remembered, so a rider who
  says no once is not asked again every share. macOS is where this bit — its
  own picker takes system audio without offering a checkbox, and the shell
  never gets to ask.
- The desktop app's sidebar update row no longer stutters: its sweep is driven by a transform rather than a repainted gradient, and the arrow's hop is timed to it instead of drifting against it.

### Security

- A personal read token now reads ride summaries only: the second-by-second record with heart rate, the .fit export and the Strava delivery record stay on your account and cannot be handed to an AI client. The MCP server refuses an out-of-range limit instead of quietly answering thirty rides, can page through your rides and names each one, and answers a runaway client with a limit instead of running unbounded.
- A link preview now names a room only when its owner listed it in the directory; unlisted rooms show the site card, as unknown links always did. Crawlers are told to stay out of personal pages, a personal read token can no longer open another rider's trophy case, guessing crew codes against the crew's picture is limited like guessing at the door, and personal data answered as JSON is marked not for any shared cache.

## [2026.09.88] - 2026-09-09

### Fixed

- A rider who stepped away now shows as away in the sidebar and the messages list too, not only on their tile in the room; link-preview cards are rendered once and served from memory, and one address can ask for at most thirty room cards a minute.
- The home page's "around right now" row shows your friends who are online, which it never did before; a rider whose connection silently died no longer stays shown as online to their friends; coming back from a dropped connection while stepped away no longer switches your camera and microphone back on; the messages list no longer offers rooms you cannot enter; a reconnect no longer announces everyone who arrived while you were away as if they had just walked in; notifications name the room rather than its web address and fire once across your open tabs; the friends panel shows the same online, in-a-room or riding mark as the sidebar; and the sidebar catches up the moment a sleeping laptop wakes.
- Tracks queued from the Music page now carry their tempo to the deck, so cadence matching sees them. Queuing the same track from a playlist always did; the multi-select did not, and its tracks arrived untagged.
- A ride exported to Strava now reads "On Strava as activity 20104517199." — it used to run the words together as "On Stravaas activity".

## [2026.09.87] - 2026-09-09

### Fixed

- The desktop app's "Restart to update" now actually restarts: it used to close the window while the process stayed alive, which made the installer give up ("App Still Running") and leave you on the old version with nothing to show for the click. A downloaded update now announces itself as the first row of the sidebar rather than a panel on the home page, so it is in front of you wherever you are in the app, and the row says it is installing and will reopen by itself.
- Uploading a track you already have now writes the audio back if the server has lost the file, so a track that skips instead of playing is repaired by re-uploading it — deleting it first is no longer needed.
- The Workouts page has a search box that finds a workout by name or focus across your own shelf and the curated library; a workout that expands past the room's limit is refused in blocks, the word the riding screen uses.

## [2026.09.86] - 2026-09-09

### Fixed

- The people column marks whoever is firing a soundboard clip, the same drum the rider tiles already showed — so an airhorn has a face on it even when the tiles are behind the stage.
- A ramp block built in the editor now gets a real target on the server too, so the room's live execution meter follows it instead of showing nothing; a session runs for exactly the picked workout's length rather than a number the coach's browser sent; a workout too nested for the room to ride is refused when picked instead of starting an empty session; the workout editor asks before you leave unsaved changes, its inputs and the graph agree on the same limits, and your custom-workout shelf loads once per app instead of once per page.

## [2026.09.85] - 2026-09-09

### Added

- A ride's page now shows whether the ride is shared with your friends and flips it in one tap, and shows the ride's own best 5-second, 1-minute, 5-minute and 20-minute power, which was stored and exported but never displayed.

### Fixed

- The room no longer leaves a band of empty space at the bottom of every place while a pool track is playing or the mix is muted — the gutter was reserved for a video player that is not on screen. In the Chat place it pushed the message box a third of the way up the pane.
- Sharing a screen from the desktop app no longer sends everything the machine
  is playing without asking. The picker offers the sound as a checkbox, off
  unless you tick it, so a shared window stays a shared window and your
  notifications, your calls and the room's own voices stay out of the room.
  And whoever is listening can turn a shared screen down: the mix has a fader
  for it now, beside music, cues and the soundboard.

## [2026.09.84] - 2026-09-09

### Fixed

- The ramp modes' podium now says how many rounds each rider survived and Floor is Lava's how many lives they had left, instead of names alone; the sprint klaxon and podium announce themselves to screen readers.
- The room now hears a soundboard clip the way its owner cut it — the trim, gain and fades travel with the audio, so everyone else stopped getting the whole uploaded minute at raw level. A rider firing a clip wears a mark on their tile, the strip names the clip whoever owns it, and a rider who joins mid-clip picks it up part-way through instead of arriving into silence.
- Firing a soundboard pad now makes a noise even if you have not clicked anything on the page yet: the browser's suspended audio context is resumed on a keystroke as well as a click, so the board no longer stays silent until you happen to open its panel.
- "Against your best" on a ride's page now compares against every ride you have ever done of that workout, not just the newest hundred, and clicking an older ride in the FTP chart scrolls to it after loading it. The training-load tooltip says form the way the header does (a percentage of fitness), day labels are right in every timezone, the training-load, power-curve and FTP panels say they are based on your WattRoom rides, a click on a rest day says so instead of jumping weeks away, and a returning rider is no longer told their history is still building. Calendar feeds are marked not for caching, and the room directory no longer breaks when a room is listed while you page through it.

## [2026.09.83] - 2026-09-09

### Fixed

- The sidebar's rooms list says what a room is and how the first one gets opened when a crew has none yet, and a crew page you cannot see offers the way home instead of a Retry that could never succeed.
- The desktop app's floating HUD now keeps showing your numbers when you switch to the room's chat or lounge mid-session, or leave the solo ride page, and it says when the trainer's signal or the room's connection is lost instead of showing a confident 0. TV mode can be opened from the Training place, the home page's "this week" tile no longer flashes 0 rides while your rides load, a signed-out HUD window says to sign in on the main window, and What's new no longer mistakes a missing changelog for a build older than the first release.
- The jukebox deck draws a library track's real envelope instead of a flat wall of full-height bars — a mastered song clips in every bucket, so the waveform now reads the energy of each slice rather than its loudest sample.

### Security

- Making a room private from the crew page now also takes it out of the public directory, and the directory only ever opens rooms that are open to their crew; leaving a crew, being banned from it, or being removed from a room revokes the personal invitation into its private rooms, as the leave dialog always promised. Guesses at a crew code are limited per address the way sign-in attempts are, and codes are drawn evenly. Banning someone from a crew asks first and says which rooms they lose, instead of an undo that gave back the role and none of the rooms; a rider removed from a room no longer appears as coming to its sessions; and a crew is never handed to someone it banned.

## [2026.09.82] - 2026-09-09

### Fixed

- A rider whose friend request is waiting on you can now show you their trophy case, as their page already could, so "see who before you accept" is the whole rider; the note that someone dismissed your request is swept after 90 days like session recaps, and the asks of yours that were dismissed are in your data export as dismissed-requests.json.
- A room ride whose connection dropped near the end and came back after the timeline had closed used to lose the minutes the room never heard: the recording on this device now stays offered on the Ride page as a .fit whenever the room did not acknowledge a minute or more of it, instead of being marked finished on the room's word.

## [2026.09.81] - 2026-09-09

### Fixed

- On a narrow screen the riding screen's buttons now wrap instead of running off the edge — the ⚑ sat 39 px past the right of a 375 px screen and could not be tapped at all — and the workout graph clears the floating navigation button at the bottom.

## [2026.09.80] - 2026-09-09

### Added

- The ⚑ button now exists in a room, not only on a solo ride: one tap while you are riding sends your last two minutes of ride data and logs to the developers, so a problem that happens in a group session can finally be reported from the screen it happened on.

### Changed

- Riding solo, riding in a room and taking a ramp test are the same screen now: all three say which block you are in and what is coming next with its target, show rpm, bpm and w/kg at a size you can read from the bike, name the power zone you are actually in, and draw the workout with your trace across it. The ramp test gains all of it — it never showed a heart rate it was recording the whole time — and its staircase now fits on the graph instead of running off the top.
- Riding alone on the TV now shows what riding in a room shows: the block you are in and the one coming with its target, your rpm and bpm, and the zone you are riding at — the solo TV drew a watts number and a graph and nothing else. The roster column is simply absent when nobody else is riding.
- A planned workout is drawn the same way everywhere: the room's next session and your own saved workouts now show the interval graph the curated shelf shows, with the zones it spends time in named beside it.

### Fixed

- A room-mate's view of your trophy case now counts only the medals you won in rooms you share with them, as the rider page already did; the lifetime tally told them you ride in rooms they cannot see. Dismissing a friend request can be undone from the toast, the friend-code door refuses after 20 asks in an hour, "this month" on a rider's page is counted in their own timezone, a friends-list entry says "online" rather than "riding" for a rider whose room you cannot see, two riders with the same display name no longer share the riding badge, and a right-click or long-press on a crew tile opens the rider's menu.
- A sprint block in a solo workout now releases the trainer onto your sprint slope, the way an armed sprint in a room always has. It was commanding zero watts in ERG instead, so the one block that is supposed to be flat out was the one with no resistance at all.
- On a phone, toasts drop from the top of the screen instead of rising over the jukebox's corner player and the floating buttons at the bottom.

### Security

- Mail: removing the email address from your account now mails that address first, the way replacing it does, so a stolen session cannot silence the alarms quietly; a room can only cause so much session mail an hour, and moving a plan to the time it already had mails nobody; a room or workout name can no longer write extra lines into a mail's subject or text; every member gets their own send budget so one slow delivery cannot starve the rest; reminders for a busy hour go out in parallel; the security alarm and the confirmation mail can ship from their own sender (`WATTROOM_ALERT_FROM`); the unsubscribe link keeps working even when the sending key is unset; a failed confirmation mail no longer counts against your hourly allowance and says so plainly; and the mail provider's replies stay out of the server log.

## [2026.09.79] - 2026-09-09

### Fixed

- The room on a phone: when the browser is waiting for a tap before it plays the room's audio, or has refused the microphone, the fix is now on the page itself instead of behind the hamburger; the Lounge no longer scrolls sideways when something is on stage and its last row clears the floating buttons; a spectator is no longer offered "Join the ride"; the rider you follow is named during a sprint or a game and can be un-followed by tapping their tile again; a `?full=1` cockpit now survives moving between places; Escape closes the drawer without also dropping the rider you follow; and the reconnect banner's button gets its own row at phone width.
- On a phone, a long-press opens the menu even when your thumb drifts a few pixels, and the hover-only edit/copy/react buttons on messages no longer sit invisible but tappable on touch — the long-press menu is the touch path.

## [2026.09.78] - 2026-09-09

### Changed

- The end-of-ride summary shows how it went — your power second by second against your FTP line — and, after a group session, who rode with you and how each held target. The power curve only lists the windows the ride was long enough for and says which need a longer ride, instead of showing dashes.

### Fixed

- From tonight's first rides: the ramp test's gauge is scaled to the test's own top instead of your current FTP × 1.5, so the bar keeps moving through the hard steps rather than pinning early; the "Single-speed setup (Zwift Cog)" checkbox now says what it does — "Sprints stay in ERG — don't make me shift" — with a hint, and hides the sprint grade it makes irrelevant; the execution bars in the room's roster carry their name; and the FTP trend chart explains what it needs before it can draw a line worth reading.

### Security

- Sign-in follow-ups: passkey sign-in and the monitor's token are limited per address so one stranger cannot lock everyone out or guess forever; removing a passkey or disconnecting a provider signs the account out everywhere else, and Settings › Profile has a "Sign out everywhere else" button for the day an alarm mail arrives; and the address confirmation's "Send again" counts down the two-minute window instead of appearing to send and doing nothing.
- Sign-in hardening: the developer login only opens on a local address and never answers a cross-site request, an unknown API path answers a proper 404 instead of the app shell, every response tells browsers the app may not be framed and that a link's full address is not passed on to other sites, the confirm-address page is never cached or leaked through a referrer, and checking whether an address is already taken now costs the same budget as sending a mail.

## [2026.09.77] - 2026-09-09

### Fixed

- The desktop app can pair a trainer again. It was cancelling every attempt
  before the scan had heard anything — the first one because Bluetooth is still
  waking up, all the later ones because the list starts out empty — and telling
  you that you had cancelled it. It now waits for your trainer to answer, and
  says to wake the sensor when nothing does.
- In an elimination game, a rider whose connection drops and comes back with their buffered pedalling is no longer knocked out for the silence — the reconnect proves they kept riding, as the rules promised. A rider who leaves the room leaves the game too: Team Relay hands the front to someone still here, and neither a game podium nor a sprint podium is topped by someone who closed their tab.
- A sprint and a game are visible wherever they are audible: the Lounge shows the sprint countdown and the game panel while they run, and TV mode carries the game beside its sprint layer. A rider knocked out of an elimination game is told so in their own panel, their tile says "out", and the reconnect banner counts down the game's 30-second disconnect grace so a Wi-Fi blip is not a mystery.
- A finished game is announced on the room's timeline ("Ada won Watt Golf"), counted for its winner like a won sprint, and its podium stays up for half a minute before the room lets the game go — it used to sit on every tick until the coach pressed End. Sprint Roulette's battles now run at the sprint's fast tick, and its window's start rides the tick so the 3-2-1 can follow.
- Game podiums are fair on a tie: two riders on the same strokes, points, w/kg or lives used to get a winner picked at random by the server; now the earlier id wins, the same rule the sprint podium already used. Every game mode advances once a second even while a sprint's fast ticks run, so Team Relay's distance no longer quadruples when the coach arms a sprint mid-game; a game keeps its riders' names and FTPs across a session start; and the coach hears which of two things went wrong when a game cannot start.
- The session picker is a proper dialog for keyboard and screen-reader use: named, modal, and focus stays inside it until it closes.
- Game modes work on screen again: a game started without a workout session now shows its panel on the Training place instead of "Nothing is running yet", and the coach's controls carry an End game button so a game can always be stopped. Sprint Roulette sounds its klaxon. Game clocks and Watt Golf's count-in follow the server's clock, not the laptop's. On a phone, the sprint overlay shows the rider you follow, not your own zero. The Lounge's sprint, pause and end buttons are thumb-sized, the disabled sprint button says why, and starting a game gets a full-size button.
- Your LTHR follows your account like FTP and weight: set it after a ramp test in one browser and the desktop app and every other device show it too, with heart-rate zones coloured everywhere. An LTHR you had set before this stays and is carried up to the account on the next visit.

## [2026.09.76] - 2026-09-09

### Fixed

- "Export everything" now carries your medals, every field the ride page shows (normalised power, whether execution was scored, the room, the sharing flag), and a manifest written last that lists what went in — so an archive that was cut short is recognisable as one.
- "Keep my current FTP" is remembered: declining a suggested FTP no longer brings the card back on every visit, and the suggestion now appears on the Rides page above the FTP trend, where you are looking at the curve. The training-load chart names the right day west of Greenwich. A rider page that does not exist, or is not visible to you, says so with a way on instead of a Retry that could never work, and the ride page says when your 30- and 90-day bests could not be loaded.
- Rides beyond the first hundred are reachable again: the Rides page loads older rides on request instead of stopping quietly at two hundred, an exported .fit is named by its day and workout instead of an id, and the Strava sign-in failure now points at Settings › Profile, where the Strava connection actually lives.
- Room rides are dated when the session started. With riders in the room the saved ride was usually stamped at the session's end — the moment a rider's own numbers crossed the finish line, the clock the save read had gone back to zero — and the same slip hid the group-session voice XP. A session that ends with nobody in the room now leaves its "ended" line at the time it ended, not when the next person walks in.
- A ramp test is a ride: it is buffered against a crash like any workout and saved to your history when it ends, so its fifteen hard minutes count as training load and can be opened, exported and compared. Saving a ramp's FTP now reports success only once your account has it. And a room ride you left by closing the tab no longer comes back as an "unfinished ride" to recover on the solo screen — the room's buffer opens with the session and closes with it, named after the workout.
- In a room, the end-of-session summary is yours and this session's: riders who were not the coach used to see the warm-up's numbers folded into the main set's summary, and a rider who joined ten minutes in never got the "See your ride" link. The Sessions place now says when past sessions are still loading, could not be loaded (with Retry), or do not exist yet, instead of showing nothing. And when a session ends, the Training place says where its recap went.
- The solo ride's finish is tidier: "Ride complete" (a session is a group ride), the summary says "Saving…" while the ride goes to your account instead of reshuffling its buttons, a ride you ended by leaving the page reports its save as a toast instead of in silence, a ride with nothing recorded says so instead of showing zeros, execution shows a dash when the workout had nothing to score, and normalised power under 20 minutes is the plain average — the same number the ride page shows. A ride saved from the recovery card no longer stays as a second copy on the device, and a finished ride lets go of the trainer so the next pairing starts clean.

## [2026.09.75] - 2026-09-09

### Added

- The navigation sidebar's width is yours to set: drag its right edge, the
  way the room's people-and-chat panel already resizes from its left edge, and
  it stays where you put it on this device.

### Fixed

- Screen readers hear more of the app: banners and toasts announce themselves when they appear (errors interrupt, the rest waits), dropdowns say which value they hold and which row the arrows are on, the sidebar names the room you are in, every message thread is a log, and unlabelled inputs (room name, crew code, the chat composer, passkey and token names, the flag note) have names. The first Tab on any page offers "Skip to the page" past the sidebar. Cheers, the recording dot and the paused-session pulse hold still when the system asks for reduced motion, and the small edit/copy/react and reaction buttons grew to the 24 px floor.
- The two resizable seams — the room's panel and the navigation sidebar — can be moved from the keyboard: Tab to the divider, then the arrow keys move it a step at a time.
- Keyboard use in a room works as it should: with push-to-talk on, Space still clicks a button you tabbed to (a mouse-focused button leaves Space to the mic as before); the phone's closed navigation drawer no longer catches Tab or scrolls the page, opens with focus on its first row, and closes on Escape; the email gate, TV mode and the people sheet keep focus inside them and hand it back; a confirm dialog focuses Cancel first instead of the irreversible action; and Escape closes one layer at a time instead of every open one.
- When the room connection stays down past the 15 seconds the app spends retrying, the banner now says so and grows one big Reconnect button that dials at once — for the rider whose Wi-Fi just came back on another network. It no longer reloads the page, which would have dropped the trainer mid-ride. The automatic retry keeps running underneath either way.

## [2026.09.74] - 2026-09-09

### Fixed

- An uploaded track on the deck now shows its length and a working seek bar from the first second, for every rider in the room — one still loading the file, muted or sitting out included. The waveform seat draws a plain line until the track's own shape has been read, instead of a placeholder that looked like one (#1509).
- Two riders with the same display name no longer break TV mode or the execution meter mid-ride.
- The app loads faster on a slow link: the server compresses its own scripts, styles and pages instead of leaving that to a proxy, and the shell and the changelog are revalidated with a tag instead of re-downloaded on every visit.

## [2026.09.73] - 2026-09-09

### Fixed

- Home's *Around right now* no longer lists you as someone to join — a room where you stand alone reads as quiet, and the headline stops inviting you to join yourself.
- A Strava upload that timed out no longer retries every five minutes forever with nothing shown on the ride: each attempt is counted and its reason kept. A deploy that lands the moment a session ends now waits for the room's rides to save instead of losing them. Session reminders are sent with a budget per session, so one slow mail provider cannot leave the rest of a busy hour unreminded, and a stuck XP or voice-clock write can no longer stop XP for good.
- A finished session's recap card is retried like the ride save instead of being lost on a database blip, and a session leaves exactly one. Ride mail only ever goes to a confirmed address. Abandoned chat images are swept on the clock, the daily sweeps run in bounded batches with a budget each, and a server that cannot reach its database at boot fails within a minute instead of hanging silently — while the token backfill no longer holds up the listener.

## [2026.09.72] - 2026-09-09

### Fixed

- Controls you reach from the bike are 44 px tall now: mute, camera, share and leave voice, Join voice and Away in the sidebar, the room's cheer buttons, a game's End game, and the stage's source picker and zoom cluster. Your own heart rate wears its zone colour in a room as it does solo, a game's line and the front rider's name no longer glow like live data, and two rider-tile states that could never appear — including a hard-coded "synced to 24:07" chip — are gone.
- In a room, the session's controls and the way into a running ride are on the Lounge in every phase, not only before it starts. Every place now hears a block change, the spiral release, a game's cues (your turn on front, a life burning, the podium) and the session ending; the spiral release, a refused command and a voice connection that failed are persistent status on screen with the one button back, and the Training place says the session has ended instead of asking you to pair a trainer.
- Mid-ride on the Training place: a game shows your own watts beside its panel (Watt Golf still hides them on purpose), a block's cadence or heart-rate band shows in the header coloured by your live value, the sprint podium hands the instrument back eight seconds after the window instead of thirty, TV mode carries the room's status banners and the sprint over its numbers, cheers no longer drift across the video player, and the session summary waits for a minute of riding before it opens.

## [2026.09.71] - 2026-09-09

### Fixed

- The live execution meter shows a dash until something scorable has been ridden, instead of a 100 % the saved ride then contradicts; Lanterne Rouge's "but completed the session" now means the ride reached the workout's final segment.
- The "name your crew" set-up step now retires when the crew is actually renamed, not when its owner changes their own display name, and a crew deliberately named after its owner stops nagging. The sign-in page says up front that a new account confirms an email address, and the address gate tells an invited rider their crew door is waiting right behind it.
- A failed load no longer pretends: Home says when your rooms or rides could not be read instead of showing "open your first room" to a rider with ten rooms, a room's settings show a loading state instead of nothing, the app opens on its mark instead of a blank screen, a workout of yours that fails to load is said rather than swapped for Sweet Spot 2×20, your own page's Retry works again, "Banned" and "Calendar link reset" wait for the server's answer, the data export fails inside the app instead of replacing it with an error page, and a failed "Show more" in the directory keeps the rooms already listed.
- Failures are said where you are looking: a refused profile save is a red banner naming the field instead of a grey line that reads like "Saved.", a failed account purge or export says the server's reason beside its button, a room, its settings, its autoplay panel, the workout editor and What's new offer Retry instead of a sentence about reloading, the ride summary keeps "your ride is only on this device" even if an export fails, and a refused crew code sits above the code field rather than the room form.

## [2026.09.70] - 2026-09-09

### Added

- A library track in the queue shows its bpm, and while a session runs the
  tracks whose tempo fits the block's cadence — or double it — say "fits the
  block". Smart autoplay already weighed this; now you can see it.

### Fixed

- A crew ban now takes the person off every room roster in the crew, as the crew rules always said, and lifting it restores crew membership alone. A crew admin can no longer add someone to the crew by user id — joining by the code is the one way in. The crew door and a room's door tell a removed rider so instead of offering a Join that fails, the crew page says how many are in the crew rather than how many you can see, and promoting someone no longer resets the day they joined or their place in the succession line.
- Leaving a crew now asks first and names what goes — the rooms of it you are in, and that a private room needs a fresh invitation — instead of offering an undo that only rejoined the crew. A rider the crew removed is told so at the crew's door and at its rooms' doors, with no Join that would fail. The crew page shows how many are in the crew, the owner sees why Leave is disabled, "Open a room here" on a crew with no rooms yet opens it there, opening a crew's page puts the sidebar in that crew, and the crew settings page can retry a failed load and says when a name is missing.
- A crew whose last room was deleted no longer vanishes from the sidebar: its code, its people, its settings and the way to leave it stay reachable, and its owner's next room opens in it.
- The first hour reads better: Workouts stays lit under a ride or a ramp test and the crew row lights on the crew's own pages; a member in a room's Training place is no longer told to start a session they cannot start; Join voice says the room's audio is never recorded and the mic opens when you speak; Home's biggest button before the first room is Open a room, its empty-state copy knows when you already joined a crew, and the calendar subscription waits for a room to plan in; the sidebar's red "Leave the room" is now "Disconnect", which is what it does; the pre-ride FTP field accepts the same range as the profile; the day-one crew-name toast is gone, since Home's set-up card already carries it.
- "Just played" survives a restart. The room's last five used to live only
  in the server's memory and vanished with every deploy; now every play —
  YouTube videos too, not only your own tracks — is written down, and a room
  coming back up shows what it last heard until it plays something new.

## [2026.09.69] - 2026-09-09

### Added

- Pick several tracks in your library at once: a checkbox on every row, then
  queue them all in the room you are in or save them all to a playlist in
  one go.
- Your playlists are on the Music page now, beside your tracks: make one,
  open it to see and reorder what is in it, add to it by searching your
  library or pasting a link, and queue it when a room is open. Until now they
  were only reachable inside a room's jukebox.
- Anything in the queue, in "just played" or in your library can be saved
  to a playlist from its right-click menu — "Save to «Threshold Tuesdays»",
  one line per room playlist and per playlist of your own. Under up next,
  "Save as a playlist" keeps what the room is hearing tonight, the deck and
  everything behind it, as a new room playlist named for today.

### Fixed

- A room session whose last rider closed the tab before the timeline ran out is saved when it ends, dated when it ran — it used to wait for the next visitor and take their date, or never save at all. A reconnect's replay is refused from a screen that no longer holds the trainer, carries up to an hour instead of ten minutes, and a long replay or a large workout pick no longer closes the socket.
- A solo ride whose save timed out and was then saved from the recovery card no longer lands on your history twice. Leaving the ride page mid-ride saves what you rode instead of leaving it for the recovery card. The room ride buffer keeps one row a second however fast the trainer reports, so a replayed drop and a recovered .fit no longer count double, and joining rooms no longer pushes an unsaved solo ride out of the crash buffer.
- After a Wi-Fi drop in a room, the reconnect replays every sample from the last one the server confirmed — the seconds the browser thought it had sent while the connection was already dead used to be missing from the saved ride.
- A solo ride records one sample per second however often the trainer reports, so its duration, kJ, power curve and XP no longer scale with the trainer's notification rate. A friend's shared ride and the rides trend say "not scored" instead of "0 % on target" for a session whose workout prescribed nothing.
- The score a ride is saved with excludes the same stopped seconds the live meter does (under 5 rpm and under 20 W), so the number you watched all session is the number you keep. Medals need two riders who actually rode: one working power meter beside two dead ones could take Diesel, Hammer and Lanterne Rouge at once. A sprint podium ranks only riders with five seconds in the window, never a two-second burst. Streak weeks are counted in one timezone on both sides, so riding last week counts as last week wherever the server sits. Saving the same ride twice — a retry after a lost answer, on your own or in a room — no longer makes two rides, two helpings of XP or two medals.

## [2026.09.68] - 2026-09-09

### Added

- Right-click (or long-press) a track in your library for its menu: queue it
  in the room you are in, edit it, or delete it. The buttons are still there;
  the menu is the shortcut, like everywhere else in the app.
- A saved playlist can be reordered: right-click (or long-press) a track in
  it for Move up and Move down, the way the queue's rows already have them.
- A saved playlist can hold your own music now, beside YouTube links. The add
  field on a room or personal playlist is the same one the jukebox has —
  search your library or paste a link — and a library track in a playlist
  shows its title and artist as the Music page has them. Queue the playlist
  and its tracks play in the order you saved them; delete a track from your
  library and it leaves every playlist it was in.
- The jukebox's add box searches your library. Type a title or an artist and
  the matches appear under the field, each with a queue button; Enter queues
  the top one. A pasted YouTube link works exactly as before. Until now your
  own music could only be queued from the Music page, a screen away from the
  room that wanted the song.
- Settings › Notifications has a "Send a test notification" button, so you can
  see what one looks like — and let macOS ask its permission while you are
  watching — instead of waiting for a friend to message you.

### Changed

- Autoplay is set up on the room's Settings page now — on or off, ordered,
  shuffled or smart, and which playlist it walks — instead of inside the
  jukebox column. The jukebox still says what autoplay is set to, and a room
  playlist's menu still makes it the active one. The "fixed start" option,
  one pinned video played before the playlist, is gone: the first track of
  the active playlist is the start.
- Autoplay's Smart order follows the room's active playlist: it draws from
  that playlist's library tracks, weighted by what the room plays and skips,
  instead of ignoring the playlist and picking from every library in the
  room. With no active playlist it draws from the whole library as before.
  Ordered and Shuffled already play a playlist's library tracks alongside
  its videos.
- A track from your library on the deck shows its waveform in the jukebox
  and on the rail, the part already played lit, instead of a music icon in a
  box built for a video.
- The jukebox column is tidier: what is up next sits right under the add box,
  the saved playlists come after it, playlist rows are rows rather than boxes,
  and "Skip for me" and "Stop for me" are bike-sized buttons instead of two
  lines of small text.
- Your uploaded music is called your **library** everywhere now. The Music
  page and the jukebox used to call the same thing the pool, the shelf and the
  record shelf, and the glossary had no word for it at all.
- The sprint's klaxon, gun and fanfare now sound wherever you are in the room, not only on Training; auto-pause and the resume countdown say so out loud, the way a shared pause does. Re-pairing a dropped trainer from the mid-session strip is a full-size button. A medal card shows its big number only when it is the medal's own metric (Metronome's execution score), and the sprint button wears the structural accent, keeping the live hue for live watts.
- The workout editor is easier on a phone and at the desk: your steps come first, then the step you are editing, then the library; cadence and heart-rate bands fold away unless a step carries one; a problem with a step is said under that step (with "Show the step" from the banner when it is elsewhere); Undo and Redo have buttons; deleting a step keeps you on its neighbour; a refused save says so with a way to try again; saving confirms with a toast that rides the workout. Edit and Delete on your workouts, and the session picker's Close, are proper buttons.

### Fixed

- An account holds at most ten passkeys, like ten tokens; the desktop sign-in hand-off refuses when its queue is full instead of growing without bound; and one account can keep at most sixteen live connections to the server open at once, which is plenty for every device and tab and stops a single account from loading the room service.
- The three-room cap, the 2 GB track quota and the 100 MB clip quota now hold even when requests arrive at once: each is counted with your account locked, in the same transaction that writes, so a burst of parallel creates or uploads can no longer slip past it.
- Direct messages in the sidebar, the thread list and the DM header now show whether a friend is online, offline, in a room or riding — the same badge the friends panel shows. A friend with the app open used to show no badge at all unless they stood in a room you could see.
- A conversation left open behind another window no longer swallows its
  messages. A room chat or DM thread that is open while WattRoom sits behind
  another app now blips and notifies like any other, instead of being treated
  as read in front of you.

## [2026.09.67] - 2026-09-09

### Added

- Saved rides now explain how to try importing their FIT file into Garmin Connect,
  including recorded heart rate, retry guidance and the current validation limits.

### Fixed

- A Strava upload that fails now tells you which of three things happened — reconnect Strava, the file was refused, or Strava could not be reached — instead of the provider's raw error text. Removing or re-roling someone who is not in the room answers "not in this room" instead of pretending it worked; a banned rider is unbanned, not removed. A database hiccup while sending a message, leaving a crew, handing a room over or letting someone in is reported as a hiccup with a retry, never as "they are banned" or "you own a room here", and it can no longer wave the three-room cap through. Your display name is counted in characters, not bytes, and trimmed, so a Cyrillic or Japanese name of normal length is accepted and a name of spaces is not. The feedback flag's cool-down follows your account rather than your display name, and what you type in a flag can no longer format itself on the public issue tracker.
- In a room: the sprint podium is scored on the best five seconds, not the best five trainer packets, so riders on fast-notifying trainers no longer win on a shorter window; a coach's Start pressed while a session is already running no longer erases the running ride's record; the live execution meter leaves out stopped seconds the way auto-pause defines them (under 5 rpm and under 20 W), so it agrees with the saved ride; a workout picked for the room is held to the same rules as one saved in the editor, with the refusal naming the step; a track title or device label with non-Latin characters no longer ends in a broken character.
- Openers' three raises are 15-second sprints, the sprint moment the app defines, instead of a minute all-out each — an opener is meant to wake the legs, not spend them.
- The session summary counts a ride once per second however often the trainer reports, so the kJ on a medal card no longer doubles on a fast-notifying trainer, and the card shows the ride's real XP instead of "0 XP". Your medal is matched to you by id and to this session by the server's clock, so a session ending after midnight finds it. "Lost the room" no longer flashes on the way into a room; it appears only while reconnecting. The sprint countdown on screen runs on the server's clock, the same one the trainer's slope flip uses. A coach on a narrow window keeps the game controls beside the session's. The live leaderboard no longer drops a rider who coasts for a moment.

## [2026.09.66] - 2026-09-09

### Added

- Your own calendar link is on Home, under What's next: one subscription that carries every session planned in every room you are in, and follows you when you join or leave a room. It was built as the calendar the app offers first and then never offered — the Sessions place only had the room's link, so a rider in four rooms subscribed four times. The room's link stays for what it is, a club schedule to hand to people outside the room, and says so.

### Changed

- The Friends page says what a friend actually sees: that you are online, in a room, or riding — never what you are pushing.
- Handing a room over and banning someone from it no longer hide behind a right-click: an owner's Members row has a ⋯ button that opens the same menu. On the crew's page, every room row shows its owner and admins an "Open to the crew" / "Make private" button — the row an admin came to act on used to look disabled with its only action in the menu.
- Small things on the pages outside a room: the Friends page's dismiss, cancel and remove are proper buttons, the ramp test's "I'm done" is sized for a hand on the bars, and its errors read like everywhere else's.

### Removed

- The old addresses `/profile`, `/pair` and `/trophies` are gone: they have redirected to `/settings/profile`, `/settings/equipment` and `/u/me` since 2026.09.63, every link the app and its emails send has pointed at the new ones since 2026.09.64, and a bookmark from before that now lands on "no such page" rather than a silent hop.

### Fixed

- The ramp test no longer ends itself during the warm-up: five seconds of spinning up, or soft-pedalling under the warm-up's target, used to count as blowing up and land on "you stopped after 0:05". Leaving a running ramp test asks first, the way leaving a ride does. The Friends page, the ride comparison, the sign-in gate and a crew's invite link all say when something could not be loaded and offer a retry, instead of "loading…" forever, "could not be loaded" while still loading, "no sign-in providers are configured" for a server that could not be reached, or a dead invite for a network blip. Clearing the rides kept only on this device asks first. The public rooms directory shows more than its first fifty rooms.
- A workout saved through the API is held to the same rules as one built in the editor — step lengths, targets, watts, cadence and heart-rate bands, repeat counts — so nothing can be stored that your shelf then refuses to show; the refusal names the step. The editor, in turn, now says when a workout would run longer than a day (the server's limit) instead of letting Save be refused. If older saved workouts cannot be read by this version, the Workouts page says how many rather than hiding them.
- Workouts: the server now refuses a workout that would expand past the engine's limits (more than 50 repeats, nested deeper than four, more than 200 blocks) instead of trying to build it — the editor already enforced those numbers, the API did not. Your shelf says when it could not be loaded, with a retry, on the Workouts page and in a room's session picker, instead of claiming you have no workouts. Opening a saved workout that could not be found no longer lets Save overwrite it with a blank sheet, and loading a library copy saves beside the workout you opened, never over it. Undoing a delete says so if it fails; starting a planned session whose workout can no longer be read says so instead of doing nothing; a database hiccup while saving is a "try again", not "that workout does not exist".

## [2026.09.65] - 2026-09-09

### Added

- A planned session has a right-click menu (long-press on touch), like a rider's tile or a track: say you're in or out, copy the link to the room's Sessions place, and — for a coach — start it now, move it or cancel it, with the greyed entries saying why ("not due yet", "a session is running"). The buttons stay where they were; the menu is the shortcut.

### Changed

- Your profile picture is yours to change: Settings › Profile now takes an upload (PNG, JPEG, WebP or GIF, shrunk before it leaves your browser). The row of preset icons is gone — a rider who had picked one shows their sign-in photo again, or their initial.
- The Sessions place tells a member what sessions are and who plans them instead of asking them to plan one; there is one "Plan" button, not two; a long list of riders who are in ends in "+N more"; past sessions sit flush with the panels above them. A room's Members row removes with a proper button. A room's settings page confirms a delete through the same dialog as everything else and toasts a refused save where the control is, then re-reads the room so the form does not keep values the server declined. A crew with no rooms says what a room is and who opens one; the leave button knows you own a room here before the room list has landed; "Make admin" reads the same in the row and its menu; the settings page says what actually happens to a crew when its owner goes.
- Session times say "Today 19:30" and "Tomorrow 19:30" the way the planner's picker does, wherever a planned session is named — the Sessions place, the Lounge card, the sidebar, the chat line and the toasts; beyond that, the weekday as before. Home's "What's next" now carries the date too, so next week's session no longer reads like tomorrow's, and its row opens the room's Sessions place.

### Fixed

- Demoting a crew admin to member, or lifting a crew ban, no longer drops them out of the crew: membership is kept, as the crew page and its rooms expect. Inside a room, a refused action — a hand-over over the cap, a plan the server declined, an RSVP on a session that is gone — now says why in a toast instead of doing nothing. Planning, moving and RSVPing confirm with a toast; cancelling a planned session asks first (its RSVPs go with it and the old undo quietly created a new session and mailed everyone again) and is called "cancel" everywhere. "Start now" is offered only while nothing is running, so it can no longer wipe your own recording mid-ride, and a phone never sees the planning controls. A moved session is reminded again for its new time. A failed load of the planned sessions is an error, not an empty "plan the first session". The crew page keeps what it shows if a background refresh fails and offers a retry when the first load does; picking a crew icon keeps the name you were typing.
- The Members place counts a rider's medals for real: every medal the room ever awarded them, by rider. It used to match display names over the 24 most recent awards, so the number shrank as the room rode on and two riders with one name shared a count.

## [2026.09.64] - 2026-09-09

### Changed

- The "direct messages" heading in the sidebar now folds the list away and
  back, and remembers it on this device. A folded list still shows a dot when
  someone wrote. (#1359)
- Your own rider page says each number once: the level and its lifetime XP sit in the header, achievements sit beside your rides, and the medals list no longer repeats the shelf below it. A new account sees one empty state with the way to fill it, and a trophy case that failed to load says so with a retry. The row with your name in the sidebar opens your page and lights up while you are on it. The settings sections share one panel, and Equipment's buttons are sized for browsing, not for the bike.

### Fixed

- A room row in the sidebar that says "12 min in" now lands on Training, where the ride is, instead of the Lounge — unless you are already standing in that room.
- Connecting Strava, GitHub or Google from Settings shows its outcome again — connected, already taken, already linked, or failed — which the move to /settings had silently dropped. The room's Sound panel's link to Voice & audio now closes the panel and lands on the gate. Notifications say when a browser cannot show them or has blocked them instead of a blank section or a button that does nothing; a failed load of your coach tokens says so with a retry instead of reading as "no tokens"; your own rider page no longer draws the achievements twice, and a failed look-up of who you are shows an error instead of loading forever. Emails and alerts from the server point at the new settings address.

## [2026.09.63] - 2026-09-09

### Added

- Every end links forward: a finished ride's summary offers "See your ride" — the ride's own page — as soon as it is saved, in a room and solo; the room's summary shows after any session, not only long ones; the ramp result points at the workouts and plans its new FTP rescaled; Home's recent rides open the ride itself; the room's Sessions place lists past sessions; and a room's door you cannot open has a way back.
- Home shows one notice at a time — your new account, the desktop app, then what's new — and dismissing one reveals the next, instead of stacking up to four above your numbers. A rider who owns a crew gets a short getting-set-up card (pair your trainer, name your crew, invite someone) that crosses each step off as it is done and leaves when the last one is. "Open a room" opens the form instead of scrolling to it, and the empty Friends heading is gone.

### Changed

- The crew is now the first row of the sidebar, drawn as the header it is,
  and the WattRoom logo left the column: the tab and the title bar carry it,
  and your avatar already shows when you ride. Room names are set in the same
  type as the rest of the navigation, with the room you are in a step bolder,
  and "direct messages" shows that it goes somewhere. (#1327)
- The Lounge holds the room's action: a coach starts the session there with the same controls Training has, a rider joins a running one from there, and "Join the ride" from Home or a rider's page lands on Training, where the numbers are. Planning a session has one home, Sessions; the Lounge links there.
- Settings have an address: /settings, with a section per page — Profile, Equipment (your sensors and the ramp test), Voice & audio, Appearance, Notifications, Your data — so every part can be linked to, and the sidebar's gear says Settings and lights while you are in any of them. The trophy case moved onto your own rider page, /u/me. /profile, /pair and /trophies forward there for one release.
- A room's unread count is now the way to read its chat without walking in;
  the right-click entry that used to be the only door is gone. (#1328)

## [2026.09.62] - 2026-09-09

### Changed

- Your voice goes out clean: no noise suppression, Opus at full bandwidth, and no comfort noise between sentences. The gate still keeps the fan out of the room while you are not talking, and echo cancellation stays on for riders on speakers.

### Fixed

- A clip fired from the soundboard can be stopped: press the glowing pad, or its key, again and everyone in the room hears it end. Before, the only way out of a wrong pad was to wait it out.
- Every voice in the room is heard once again. From your first click after joining, each rider's voice was also playing a second time a few milliseconds behind itself — the phaser sound, and the doubling when hopping between rooms — and the per-rider fader only caught one of the two.

## [2026.09.61] - 2026-09-09

### Fixed

- The message box of a conversation that is not open yet says where things stand — you asked and they have not answered, they asked and it is your move, or you are not friends yet — instead of "add them" in every case.
- Every page names its browser tab now — "Home · WattRoom", the room's name for any of its places, the workout or ride you are looking at, the friend you are messaging — instead of the bare address on most of them.
- A ride the server refuses for good — under a minute — no longer comes back on the recovery card after every reload, and the words stop promising a save that would be refused again; Rides' "on this device only" now says both reasons a summary can end up there.

## [2026.09.60] - 2026-09-09

### Fixed

- Pasting a friend's eight-character code into "Join a crew with a code" now says it looks like a friend code and that friends are added on the Friends page, instead of "no crew has that code".
- A conversation with someone who is not your friend yet says so under the message box, with the box disabled, instead of refusing the line after you typed it.
- A conversation opened from a notification, a pasted link or a reload no longer says "Message them…" with a "T" for a face until the first line arrives: the page looks the rider up and shows their name and picture straight away.
- The download page, opened from a desktop app that updates itself, no longer reads as if you had to download the newer build by hand: it says the app is fetching it and that the restart is on Home.
- Pasting a crew's six-character invite code into the friend-code box now says it looks like a crew's code and that a crew is joined from Home, instead of "no rider has that code — double-check it with them".
- Home's "Join a crew with a code" no longer trims a pasted friend code to six characters and sends it: it says the eight characters look like a friend code and points at Friends.
- The Lounge's "Invite" button copies the crew's invite link in one click instead of sending you to the Members place to find it there.
- The room's calendar link on the Sessions place is a proper row now — one line saying every planned session lands in your calendar app, and a "Copy calendar link" button — instead of an eleven-pixel link floating under the list.

## [2026.09.59] - 2026-09-09

### Added

- The desktop app updates itself: the next release downloads in the background and installs when you restart, with a _Restart to update_ note on home once it is ready. Never during a ride. The 2026.09.4 build is the last one you install by hand.

## [2026.09.58] - 2026-09-09

### Added

- Opening a crew's invite link while signed out now shows whose crew you are joining on the sign-in screen — its name, picture and how many ride there — instead of a bare sign-in page; signing in still lands you on the crew's door.

### Fixed

- What's new and the release notice render **bold** lead-ins as bold instead of showing the asterisks; release notes and chat now share one inline-markup renderer.

## [2026.09.57] - 2026-09-09

### Changed

- The crew's invite has one home, the crew page, where every member sees it. Crew settings hold only what the crew is called and looks like, and the invite panel no longer squeezes its sentence into a thin column on a phone.

### Fixed

- Home's "nobody's around" line no longer tells a rider with rooms to open one: it says the rooms are quiet, and keeps the open-a-room nudge for someone who has none yet.
- Leaving a room no longer promises that "the room's code gets you back in" — rooms have had no codes since the invite became the crew's. It now says what is true: an open room you can walk back into, a private one the owner lets you back into.
- A room's settings header said "you joined 2026-09-08"; it now reads "you joined Sept 2026", the way a crew's people and a room's members already say "since".

## [2026.09.56] - 2026-09-09

### Added

- A room's Members place says how to get someone new in — invite them to the crew — with the crew's invite link one click away, where the room's own code used to be. (#1236)

### Fixed

- A chat line no longer appears twice, or keeps its old words after the author fixed it, for a rider who opened the room in the second the line was sent: the join-time backlog and the live tick each carried a copy and only one of them knew the line's id (#1231).

## [2026.09.55] - 2026-09-09

### Changed

- A room's settings page no longer carries a second copy of the member list. Coaches, bans and handing the room on live on the Members place, on each person's menu, and the settings page points there. (#1265)

### Fixed

- Following your own crew's invite link no longer offers you a "Join" that does nothing: the door says you are in and opens the crew. (#1236)
- Right-clicking a crew room you have not walked into yet offers "Walk in" instead of places and a chat you could not read. (#1236)

## [2026.09.54] - 2026-09-09

### Added

- Right-click the crew at the top of the sidebar for its page, its settings, a copy of its invite link, and leaving it — the same things its page offers, one click closer. (#1257)

### Changed

- Home tells a rider without a crew that their first room makes one, named after them, before they open it — and the note that follows links straight to the crew's settings, where the rename lives. The "no code?" line says that joining a listed room joins its crew. (#1151, #1236)

## [2026.09.53] - 2026-09-08

### Added

- A crew has a settings page: its name, a picture you upload (shown in the sidebar, on the crew's page and at its door), the fallback icon, and the invite code and link in one place. The crew's page keeps the roster and points admins at the settings. (#1237)

### Fixed

- Editing a chat line right after sending it now reaches everyone in the room. If the fix arrived before the other riders' copies of the line had been saved, it was dropped and they kept reading the old words until a reload. (#1231)
- The last places that still talked about a room's own code follow the crew: the TV's idle screen shows the crew's code, the settings page and the Members place say what actually lets someone in, and undoing "leave room" walks you back in through the crew instead of failing. (#1236)

## [2026.09.52] - 2026-09-08

### Changed

- Inviting people happens at the crew now, not per room. A crew has a six-character code and a share link; whoever joins with it can walk into the crew's open rooms, and a room the owner made private still admits only its members and whoever was let in. Room codes and room links are gone from the app — settings and the Members place point at the crew's invite instead — and "Join with a code" on Home takes a crew code. Rooms listed in the directory stay a public door; joining one joins its crew. (#1236)

## [2026.09.51] - 2026-09-08

### Added

- A crew's owner and admins can open any of the crew's rooms to the crew, or make it private again, from the crew page — including rooms they have never entered. The room's contents stay its members'; only who may walk in changes. (#1226)
- A crew can have an icon: its owner or an admin clicks the crew's mark on the crew page and picks one from the same set rooms use. The sidebar switcher and the crew strip draw it. (#1209)
- The desktop app is now offered where you will see it: once on the home page with the installer for your computer, as a quiet row at the bottom of the sidebar, and under the landing page's sign-in. Not on a phone, and never inside the app itself.
- The desktop app floats your watts, target and time left in a small window over whatever else is on screen while a ride runs and WattRoom is not in front — and room events now reach you as system notifications there, once you flip the notification switch.
- A crew's page has a "Leave the crew" button for members: it leaves every room of the crew you are in, in one move, with an undo. It says up front when you own a room there and have to hand it on first. (#1228)
- Notifications finally reach you: a message, someone arriving, a session starting or a poke, whenever the window is hidden or behind another app. The desktop app has them on from the start; in a browser, turn them on from your profile. A click lands in the conversation, and on a Mac the desktop app lets you reply right from the notification.
- The owner of a private room can let one crew-mate in without opening the room to the whole crew: the Members place lists crew-mates outside the room with a "Let in" button, and who has been let in but not walked in yet. They see the room in their sidebar and join themselves — being let in is not joining. (#1224)
- A room's owner can hand it to one of its members — right-click them on the Members place. You stay on as a coach. Until now a room could never change hands, and it vanished for everyone the day its owner deleted their account. (#1227)

### Changed

- The crew switcher at the top of the sidebar is a plain row like Home and Friends below it, and opening it lists your crews in place instead of dropping a card. With one crew the row simply opens the crew's page. (#1238)

### Fixed

- Joining voice can no longer sit at "joining voice…" for the rest of a ride. If the connection neither opens nor fails within twenty seconds, voice reports that it did not connect in time and offers "Try voice again". (#1203)

## [2026.09.50] - 2026-09-08

### Added

- A crew's owner can hand it to someone in it — right-click a person on the crew page. You stay on as an admin. Until now the only ways a crew changed hands were deleting your account or leaving every one of its rooms. (#1208)
- A room's owner now chooses who can find it in one place: its members only, the whole crew, or everyone on WattRoom. Rooms from before crews arrived were private and stayed that way with no way to open them; the settings page's "Who can find this room" now has the crew as its middle step, and a room made for the crew can be shut again. (#1204)
- A crew's owner and admins can open rooms in it — not only the person who made it. The sidebar's + opens the room in the crew you are looking at when you may, the crew page has "Open a room here", and a rider who runs more than one crew picks which. Members still open rooms in their own crew. (#1201)

### Changed

- Opening a room your crew left open no longer greets you with "You have been invited to ride here" — it says the room is open to everyone in the crew, you included, and the button reads "Walk in". The invitation wording stays for share links. (#1216)

### Fixed

- A room you made private no longer hands its link to crew-mates who are not in it. The sidebar and the crew page showed "private — you are not in this room" but still carried the room's address underneath, and the address is the door: anyone who found it could walk in. Locked rooms now travel without it. (#1205)
- Someone who owns a room in a crew can no longer be banned from that crew: a room never leaves its crew, and banning its owner left a room nobody could moderate and an owner locked out of their own room. Any crew whose owner carried a stale ban is repaired on upgrade. (#1212)

## [2026.09.49] - 2026-09-08

### Fixed

- **The + beside your rooms does something now.** It opens "Open a room" and "Or join with a code" right there, in the crew you are looking at, instead of pointing at a spot on Home the page could not scroll to. Home's own "Open a room" button and the old /rooms link land on the forms too.
- fixed: the speaking ring and voice ducking now react to a teammate's voice — they never actually worked for any remote rider before this

## [2026.09.48] - 2026-09-08

### Changed

- The desktop app draws its own title bar in the app's colours — no more white strip over a dark room — and opens on a first screen made for a desk: the live-room scene beside one sign-in button.

### Fixed

- The desktop app signs you in through your browser: one button opens wattroom.ch there, you use your passkey, GitHub or Strava as usual, and the app picks the session up on its own. Signing in inside the app's own window never worked — passkeys hung and GitHub or Strava stranded you in the browser.

## [2026.09.47] - 2026-09-08

### Added

- Autoplay's Smart mode now leans toward what your room actually enjoys: finish a track and its artist — or, more loosely, its genre — comes round more often. Skipping builds nothing, and the track you just heard does not come straight back. Each room learns only from its own rides.
- Smart autoplay now matches the music to the work: while a session is running it favours tracks whose tempo fits the cadence the current block is asking for, at that cadence or at double it. Tracks with no BPM are never buried for it, and a room with nothing running picks exactly as before.
- **Your crew has a door now.** Every room is made inside your crew and open to it; your room list says what you may do in each of the crew's rooms — open, private and you are in it, private and you are not, or yours to administer without reading; a crew can be renamed; a crew admin can ban from the whole crew, which severs every room at once, and lifting a crew ban never lifts a room ban or the other way round. Deleting your account now hands your crew on instead of failing.
- **Your crew has a page.** From the crew header in the sidebar: its rooms with what you may do in each, its people with their crew roles, and — for the owner and admins — make or unmake an admin, ban from the crew, and lift a crew ban with a line saying it restores nothing a room's owner decided. The room's own Unban says the same in the other direction.
- **The day the crew arrives, it says so once.** A brief notice names your crew — named after you until you rename it — and points at its page, where the name is the heading and a click edits it.
- **The crews you are not looking at still report in.** When another crew has something on — riders on watts, people in voice, lines you have not read — one line under the crew header says so, and tapping it switches. A quiet crew says nothing at all.
- **The sidebar shows one crew at a time.** A header above your rooms names the crew you are looking at and switches to another; the room you are connected to stays in the sidebar under "you are in", whichever crew is on screen. The crew you own carries a small shield.
- **A room row says what you may do there before you open it.** Private rooms you are in carry an eye, private rooms you are not in a lock, and rooms you administer without being in them a sliders mark — and the last two are not links that fail.
- Groundwork for crews, the layer above rooms: a group can be in one place
  while doing different things, each in its own room. Nothing changes for
  riders yet — this release only lays the tables down, and every existing
  room keeps exactly the visibility it had.
- A desktop app is on its way. wattroom.ch/download picks the installer for the computer you are on once one is published, and the app itself says so on the home page when a newer version is out — never mid-ride.
- Rooms can list themselves. An owner can now make a room findable by name in a new directory at **Find a room**, linked from the join card — and every room stays invite-only until its owner says otherwise. Being findable is not being readable: people who have not joined see a room's name and icon, and nothing about who rides there or what they did.
- You now have your own settings for each room, on its settings page: whether planned sessions there reach you by email, and whether you appear on that room's weekly board. They are yours — nobody else sees them and the owner cannot change them. Both start on, so nothing changes until you say so, and leaving a room forgets them.
- In the desktop app, sharing your screen now shares what your computer is playing too, so the room hears the same thing you do. It arrives on its own fader and ducks under voices like the jukebox does, and the sharing notice says when the room can hear you as well as see you. Requires macOS 14.2 or Windows; a screen shared from the browser is silent as before.
- Autoplay has a third mode, **Smart**: instead of looping a playlist it picks from your music library, quietest on the tracks the room just played or keeps skipping. Each room learns on its own — what one room skips changes nothing anywhere else.
- Tag anything in the music pool with whatever words suit it — genre, mood, the part of a ride it belongs to. A track arrives wearing whatever genre its file claimed, the tags stay editable like every other field, and the Music page grows a row of shelves you can click to narrow the library down to one of them.

### Changed

- "Are you sure?" questions — ending a session, leaving a live ride, removing a member, disconnecting Strava, deleting a track from the pool — now open WattRoom's own dialog instead of the browser's plain grey prompt, with the action named on the button.
- Who can see your profile, trophies and shared rides is now decided in one
  place rather than by four separate queries that each had to remember the
  rules. Nothing changes about who that is today; a ban — of either kind —
  now reliably ends it everywhere at once.
- Room settings is worth opening when you don't own the room. It used to say only that you cannot change anything; now it shows the room's join code and invite link with copy buttons, who owns it, how many ride there, and what the room is set to — sound pack, weekly board, reactions. Leaving is still there, still last.

### Fixed

- **Away works.** Pressing it used to flip your status and then quietly undo itself a moment later — your mic stayed live, the room kept hearing you, and your speakers came back on. It now sticks: the mic and camera close and stay closed, a screen you were sharing stops, and coming back restores the mic and camera you had. A share is not resumed for you; the button is there when you want it.
- Self-hosters can turn the server's log up: `WATTROOM_LOG_LEVEL=debug` now actually prints debug lines, which it never did — an internal filter dropped every one of them before they reached the log. Unset still means info, and a rider's feedback report keeps the same lines it always did.
- A ride the workout gave nothing to score no longer reports a perfect
  execution. It used to read 100 %, pay the full execution XP bonus, and take
  the Metronome medal — and a rider whose power meter dropped out took
  Diesel and Lanterne Rouge with it, off people who had actually ridden.
  Those medals now go to riders who reported power, and history shows a dash
  where there was nothing to score.
- Two things WattRoom promised to delete now actually get deleted. Session
  recaps past their 90 days were only swept when a session ended, so a room
  that went quiet kept them indefinitely; expired sign-in sessions were never
  removed at all. Neither could be read by anyone, but both were kept longer
  than intended.
- Deleting a pool track while a room is playing it no longer freezes the room's
  jukebox on it. The deck now reports the dead track as over and moves on to the
  next thing in the queue, with a toast saying which track could not be played,
  exactly as it already does for a YouTube video that refuses to play.
- A track from the pool now shows its length and a moving seek bar in the
  jukebox, and no longer draws an empty black tile on the stage — a pool track
  is heard, not seen, so the stage stays with the riders.
- "Just played" can put a pool track on again. The replay arrow used to send
  the row as a YouTube video with no id, which the jukebox refused with "that
  video link is not playable here".
- **A Strava outage no longer loses your ride's upload.** It used to give up about fifty minutes after the first failure, and answer Strava asking us to slow down by asking ~45 more times a second later. Uploads now back off over hours, a rate limit pauses every delivery instead of costing an attempt, and a ride that still could not be sent has a **Try sending it again** button — the old message blamed a disconnection that had usually not happened.

### Security

- A ban now reaches everywhere it should. A rider banned from a room could
  still stream the tracks its members had uploaded, have their own music
  drawn into the room's autoplay, and receive its planned-session emails —
  the last with no way to stop it from outside the room. All three now stop
  at the ban, and the room's own members are unaffected.
- **A ban now reaches the trophy case.** Being banned from a room kept the seat occupied, which is deliberate — rejoining by link or code lands you back on the ban. But the trophy-case check read that seat as a shared room, so a banned rider could still open the case of everyone left in the room, and be opened by them. The rider page above it already said no. Both now agree. Friendship is a separate door and still opens: a banned ex-room-mate who is also an accepted friend keeps the access friendship gave them.
- Groundwork for crews: a ban can now be set for a whole crew, and every door
  that already refused a room ban refuses it too — joining by link or by code,
  the room itself, the live socket, the jukebox and a rider's own room
  settings. Nothing changes for existing rooms, which have no crew ban to
  honour.
- **A crew ban now empties the sidebar too.** Being banned from a crew closed every door into its rooms — joining, opening, settings — except one: the room list your own sidebar reads still handed you the room. Nothing behind it would open, but it should not have been listed, and now it is not.
- **Your music reaches the crew — and stops at a crew ban.** A track plays for anyone who may enter a room its uploader may enter, so a room open to your crew shares its members' music with everyone in the crew; browsing a shelf stays the uploader's alone. A rider banned from the crew could still fetch a crew-mate's audio through a membership row the ban leaves in place; they cannot now, and their shelf leaves the room's autoplay with them.
- **The music library is yours, not the whole server's.** Until now every signed-in person on an instance could browse, play and queue every track anyone had ever uploaded — fine when one instance meant one crew, wrong once it does not. Your shelf is now your own, and a room's autoplay reaches only what its own members brought. Nothing was deleted: a song two people uploaded is two entries over one stored file, and a track you uploaded is still yours.
- Disconnecting Strava now revokes the grant through Strava's `oauth/revoke` endpoint, which carries your token in the request body rather than in the URL. A token in a URL is a token in somebody's proxy log; it never should have been there. A revoke that Strava refuses is now reported instead of passed over in silence.

## [2026.09.46] - 2026-09-08

### Added

- Every track in the music library now has a button that drops it straight into the jukebox of the room you are in, without leaving the shelf. With no room open the button is not there, and the page says to open one.

### Fixed

- A correction someone made while your connection dropped now reaches you. Edits are announced once and never repeated, so if your socket flapped at that moment you kept reading the old words — and reconnecting could not fix it, only a full page reload could.

## [2026.09.45] - 2026-09-08

### Added

- Music is a place now: browse the crew's shared library, search it by title, artist or album, and drop MP3s straight onto the page to add them. Tags come out of the files and every field stays editable, so a badly-tagged track gets fixed rather than re-uploaded.
- A track from the music pool can go in the room's queue beside YouTube links and plays for everyone in sync, like anything else on the deck. It shows as a card rather than a video — there is nothing to watch — and the queue interleaves the two sources in one list.

## [2026.09.44] - 2026-09-08

### Fixed

- Cameras no longer stream at full quality into thumbnail-sized tiles, and your own upload stops sending picture sizes nobody asked for. On a home connection with several riders in the room, that was the difference between a room that holds and one that stutters — and it cost your own upload too. Video also stops flowing into a tab you have switched away from.

## [2026.09.43] - 2026-09-08

### Added

- The music pool has its server side: upload MP3s to a library the whole instance shares, with 2 GB per rider. Titles, artists and albums come from the file's own tags and stay editable, uploading a song the crew already has takes no extra space, and only whoever uploaded a track can change or remove it.
- A room can now turn on a weekly board: everyone's kJ for the current week, listed under the crew's tiles with each rider's category beside it. It is off until the room's owner switches it on, it resets every Monday, and nothing carries over between weeks — being in a room does not put you on a board.

### Fixed

- A browser that blocks audio no longer leaves you silently cut off from the room. It used to be unrecoverable: once the voices run through WattRoom's own mixer, a blocked tab hears nobody and no click anywhere brought it back. Now the first click anywhere in the app restores it, and if that has not happened yet the sidebar says "You cannot hear the room" with a button that fixes it.
- Taking back a skipped track or playlist now says so in the room's chat — "Kim put Sandstorm back". The undo worked, but the log recorded only the skip, which left it saying the opposite of what happened.
- A planned session now says so in the room's chat as it comes due — "Sweet Spot 3×12 starts at Tue 19:00", ten minutes ahead. The line was built when planning first reached the timeline and never actually appeared.

## [2026.09.42] - 2026-09-08

### Added

- A room's lounge now says what the crew did together: hours ridden as a crew, sessions this month against last month, and a strip of the last twelve sessions showing which ones you were in. Every figure is either the whole room's or your own — no rider's numbers are shown to anyone else.

## [2026.09.41] - 2026-09-08

### Added

- A finished session now leaves a card in the room's chat: who was here, when each rider arrived and how long they stayed, with a filled dot for everyone who rode. It is the first thing in a room's timeline that is still there after a reload. Presence and time only — no watts, no kJ, no heart rate — and recaps are kept for 90 days.

### Fixed

- Switching from push-to-talk back to the noise gate while still holding the key now stops transmitting immediately, instead of staying open until your mic next reported a level.

### Security

- The Strava refresh token is no longer stored in the clear. With `WATTROOM_TOKEN_KEY` set (32 random bytes, base64), it is sealed with AES-256-GCM and existing rows are sealed once at startup — so a database dump that leaves the host without the app's environment no longer carries a usable credential. Servers without the key keep working exactly as before and say so at boot; a key that is set but unusable stops the server rather than quietly storing in the clear.
- **Upgrading with a key set is one-way for Strava.** Sealing a token clears the readable copy, which is the point — so rolling back to an image older than this release leaves Strava auto-upload needing a reconnect for any rider whose token was sealed in the meantime. Rolling back to this release or newer is unaffected. See [ADR-0035](docs/decisions/0035-stored-credentials-are-sealed-with-a-key-from-the-environment.md).

## [2026.09.40] - 2026-09-08

### Added

- Shape a workout on its graph instead of in the side panel: drag a block's top edge to set its target (a ramp's two ends move separately), its right edge to set its duration, or the block itself to reorder it. The number follows your hand, arrow keys do the same thing without a mouse, and one drag is one ⌘Z. The graph stays read-only everywhere you are riding rather than building.

### Fixed

- **Friends** is a row in the sidebar with an icon, beside Home, Workouts and Rides, and the count of people waiting on your answer sits on it. It used to be a small word tucked into the corner of the messages heading. The two lists of faces below it now say what they are: **direct messages** holds your threads, and **with you** names the room you are standing in.
- Pages outside a room fit a phone. The charts on Rides and your profile were drawn at a fixed 600px and pushed the whole page sideways on a 375px screen, dragging the header off with them; every page also spent 32px a side on margin at every width. Charts now fit their column and narrow screens get their space back.
- Your friends see you as **riding** only while you are actually pedalling. Pairing a trainer and walking away used to leave you marked as riding for as long as the tab stayed open, and the same rider could read as riding on the friends list and online in the room they were standing in.

## [2026.09.39] - 2026-09-07

### Added

- The workout editor has undo and redo: ⌘Z / Ctrl+Z steps back through every edit — added and deleted steps, drags, duplicates, typed numbers, a workout loaded from the library — and ⇧⌘Z goes forward again. Undoing a delete brings the step back selected, and a run of typing in one field is a single step back rather than forty.
- A finished ride now shows itself against your own best ride of the same workout — average watts, execution and energy, with the difference beside each. The first time you ride something it says so instead of comparing the ride to itself. Underneath, your best 20-minute power names the window it belongs to, and says when the 90-day best is one you set recently.
- Your trophy case and your own profile now show what you have actually done here: hours in voice, sessions you were in voice for, sessions you coached, sprint wins, and tracks the room played to the end. The server had been counting all of it to award badges and then throwing the numbers away. Your level also says where it came from — riding, in voice, sessions, trophies. These are yours alone for now: four of them are the same numbers your unearned badges are measured by, which stay private.
- Sit out the room's music without stopping it for anyone else: **Skip for me** drops you out until the next track starts, **Stop for me** until you press Rejoin. Your player unloads, so nothing streams while you are out, and rejoining lands you back on the room's playhead. Stepping away now does the same.

### Changed

- Steps inside a repeat are now as editable as any other: drag them to reorder, add a ramp or a sprint or another repeat inside the set, and click a repeat's block on the graph to select that exact step instead of the whole block. Every step also gained a right-click menu and a Duplicate — building `4 × (3 min hard / 1 min ramp / 2 min easy)` no longer means writing every rep out by hand.

### Fixed

- A waiting friend request now shows as a count beside "friends" in the sidebar, the way an unread room or DM does. It used to announce itself once and then leave no trace, so if you were riding or the tab was closed you found out the next time you happened to open the page.
- The friends page puts requests waiting on you at the top, in their own section, and the ones you are waiting on quietly at the bottom. They were one list, mixed together, below your friends.
- Long-pressing an item that sits inside another item with its own right-click menu now opens the item you pressed, not its container.
- The Sensors page can pair your trainer. It used to send you into a room to do it — on the one screen named for setting up equipment. Pairing now looks and reads the same everywhere: the Sensors page, the solo ride and ramp screens, and the room all draw one card, which says what is connected, what it is reporting, and what to do when it isn't.

## [2026.09.38] - 2026-09-07

### Added

- The room's timeline now says who came and went — joined, left, went away, is back — the way ADR-0022 always described. Thirty seconds after someone slips out, "wait, is Marco still here?" has an answer other than counting avatars.
- A phone whose connection flaps produces no line at all: a rider has to be gone for fifteen seconds before the room is told, and coming back inside that says nothing in either direction. Several people arriving at once are one line that grows, not six lines pushing the conversation off the screen.

### Fixed

- The music comes back after someone stops talking. It could get stuck at a quarter volume until the next time somebody spoke, because anything else changing on screen during the pause cancelled the ramp bringing it back up.
- Music and cue sounds now dip and return at the same moment. They ran on two separate clocks with the same numbers, so one moved a little after the other.
- The workout editor and the workout list now draw every preview against your own FTP. They were both scaled to a fixed 265 W, so the watts and zone colours you shaped a workout by belonged to somebody else.
- A rider who leaves or mutes mid-sentence stops being shown as speaking. Their tile stayed ringed and their name bold until the room ended, and in a room people come and go from, the highlights piled up.
- The speaking ring now follows the voice rather than the server's opinion of it. It is measured from the audio already playing in your browser, so it lights up as someone starts talking instead of a beat later.

## [2026.09.37] - 2026-09-07

### Added

- Pads answer a right-click. Preview, trim, change the key, rename, take it off the board or delete it — the one thing you actually touch mid-ride was the only object in the soundboard with no menu.
- Clips can be renamed. A name was the uploaded file's stem, set once, and a bad one could only be fixed by uploading the file again.
- Dragging a pad onto an occupied one swaps the two clips, and so does the pad picker in your clips. Moving a clip used to knock whatever was there off the board, silently.

### Changed

- The soundboard is one panel with three faces instead of a stack of popups. Your clips and the trim editor now open in the board itself, so opening them no longer dims the board you opened them from.
- You can hear a clip without firing it at the room. There is a play button on every clip in your library and on the trim editor, alt-click does the same on a pad, and all of them play to you alone — nobody else in the room hears a thing.
- The trim editor previews the edit as you make it, looping, with a playhead on the waveform and the fades and gain you are setting applied live.

## [2026.09.36] - 2026-09-07

### Fixed

- The jukebox video no longer stays parked over the sidebar after the surface holding it has scrolled or slid off screen — it drops back to its corner instead of floating over the member list.
- Soundboard pads now fire with the board hidden. Hiding the panel — which is what you do once you have learnt the keys and want the screen back for the ride — used to switch every pad key off.
- `Alt`+`B` shows and hides the soundboard on a Mac. It never did: macOS turns `Option`+`B` into `∫`, and WattRoom was listening for the letter, so the one shortcut the clips window told you about did nothing on every Mac.
- The soundboard chord can be changed, from a row in your clips window. `Esc` cancels, Reset puts `Alt`+`B` back, and a chord the browser keeps for itself is refused with a line saying which one takes it and where — `Ctrl`+`1` switches tabs on Windows and Linux, so it says so.

## [2026.09.35] - 2026-09-07

### Changed

- The soundboard now opens from a labelled Soundboard button under the room's reactions instead of a speaker icon in the voice strip, so `Join voice` gets its width back and the two audio icons no longer look alike. It is there whether or not voice is running; `B` still toggles the board.

### Fixed

- Sharing a room link posts the room's name again. Rooms made since icons
  stopped being emoji were pasting the icon's internal name into the preview,
  so an invite to Sunday Sufferfest arrived in the chat as "flame Sunday
  Sufferfest".
- The what's-new notice on home no longer runs its Changed/Fixed labels into the text beside them — the label column now sizes itself to the longest label, so every line starts in the same place.

## [2026.09.34] - 2026-09-07

### Fixed

- Returning to WattRoom now gets you the current version. The page that names the app's files carried no caching instructions at all, so a browser was free to keep an old copy — and once those files started being cached for a year, that old copy stuck, hiding every new release until a hard reload.

## [2026.09.33] - 2026-09-07

### Changed

- A soundboard is no longer capped at nine clips. Add as many as your storage allows — the board grows a row at a time and scrolls, and the empty slot at the end is always the next one to fill.
- Soundboard keys are yours to set: click the key beside a clip and press whichever one you want, or Escape to take it away. Showing the board moved from `B` to `Alt+B`, so it no longer fires while you have a button or a link focused, and a pad can no longer go off behind an open dialog.

### Fixed

- The soundboard opens from the sound row in the sidebar now, beside the mic and the mixer, instead of a floating button that sat on top of the chat composer.
- Opening a room chat or private conversation puts the cursor in the message box, ready to type without an extra click.
- Your execution score now means the same thing on screen and in the saved ride. It weighs a hard interval more than an easy one, ignores warmup and cooldown, and — the part that was a genuine question — scores you against your own ±% trim rather than the untrimmed target, so riding a dialled-down day well is a good score.

## [2026.09.32] - 2026-09-06

### Added

- Links in chat now get a preview. Until now only YouTube and Spotify showed a
  card, because those were the two sites a browser was allowed to ask; the
  server fetches the rest, so an article, a Steam page or a repo arrives with
  its title and picture instead of as a bare URL. Preview images are fetched
  through WattRoom, so opening a chat never hands your address to the sites
  other people link.
- Trim a soundboard clip: cut it down to the part you want, fade either end, and push or pull its level. Nothing is re-encoded, so the edit is undoable forever and you can change your mind later. A file longer than a minute is fine now — upload it and choose which minute.
- A soundboard of your own: upload MP3s, put them on nine pads, and fire them into the room with keys `1`–`9`. The panel floats where you drag it and folds away with `B`. It has its own volume in the mixer — turning the cues down for a quiet ride never silences it, and turning it down never costs you the countdown.

### Changed

- The room's voice and video code is no longer one 1400-line file. Device
  choice, the outgoing audio bus, the mic-gate settings and the stage now
  live in modules of their own, each under test for the first time —
  including the rules about forgetting an unplugged microphone and about the
  gate rising while music plays, which previously had no coverage at all. No
  behaviour changes.
- Icon buttons and quiet text actions now share one definition, so they disable, size and round the same way everywhere. The one visible change is that round icon buttons hold their size in a tight row instead of squashing, and greyed-out ones look greyed out.
- A soundboard pad now draws its clip's real waveform once the audio has loaded, so you recognise a sound by its shape rather than by reading the label.

### Fixed

- Device pickers keep to their own column: a long microphone name no longer
  draws over the picker beside it, and the open list stays inside the dialog,
  flipping above the picker when there is no room below. The room's Sound
  panel now picks your camera too, next to the microphone.
- "Export everything" now actually does. Alongside your profile and rides it carries the messages you wrote, your DM threads, friends, rooms, playlists, workouts, planned sessions and your XP and trophies — machine-readable JSON in one zip. It stops where other people begin: someone else's chat line stays theirs, and nobody else's account details or ride data ride along.
- Right-clicking a rider now offers the same things wherever you do it. Their
  tile and their row in the people column had drifted apart: only the row
  carried their volume, and only the tile let an owner ban them — so stopping
  someone depended on which of the two you happened to right-click. Both now
  offer everything the room can do with that person, and the menu itself sits
  its rows evenly inside its own edges.
- A busy room no longer makes every open WattRoom tab hammer the server. The
  app refreshes its sidebar whenever anything changes anywhere, and a fast
  chat exchange used to mean one refresh per message, on every signed-in
  rider's machine — including riders who are not in that room. Bursts now
  collapse into a single refresh, while the first message still updates the
  badge immediately.
- A saved ride's duration now counts seconds instead of packets. A trainer that reports in bursts, or a tab that wakes up and flushes what it buffered, could add minutes of riding that never happened — to the ride, to the month's totals and to the XP that follows them.
- Room pages no longer slow down as the ride history grows. The monthly kJ
  total and the room's streak both scanned every ride ever recorded, because
  the column they filter on was never indexed; on a 200 000-ride database they
  now take 0.4 ms and 0.2 ms instead of 29 ms and 16 ms. Deleting a ride, and
  deleting an account, get the same treatment.
- The sidebar no longer gets slower the more rooms you are in, or the busier
  your rooms are. Loading it ran five separate database queries per room, and
  every message anyone posted made every signed-in rider load it again — so a
  single chat line could cost the server hundreds of queries. It is one query
  now, whatever the room count.
- One rider on bad wifi no longer slows the room down for everyone. Each rider's screen now has its own outbound queue, so a connection that stops keeping up misses ticks by itself instead of costing every other rider up to a second of theirs — most visible during a sprint, where the room ticks four times a second.
- The app no longer re-downloads itself on every cold load. Its hashed
  JavaScript and CSS were served with no cache headers at all — not even a
  validator to ask "has this changed" with — so every fresh visit pulled the
  whole shell again. They are now cached for a year, which is safe because a
  new build writes new filenames. The reference `deploy/Caddyfile` also gains
  `encode zstd gzip`; self-hosted instances were serving everything
  uncompressed.

## [2026.09.31] - 2026-09-06

### Added

- Stepping out and coming back now make a sound, the way arriving and leaving already did — the same two cues, a fifth lower, so a room quietly emptying to one is something you hear from the bike instead of something you notice on the screen. Your own "Away" stays silent, because the same press mutes your speakers; the cue you hear is the one that tells you the room's sound is back.
- You can now choose whether your own voice ducks the room. Music and cues have
  always dipped only for other riders; the mix panel now has a switch for
  riders who want them to dip while they speak too. Off by default — nothing
  changes unless you ask for it.
- You can edit a message you sent, in a room or in a DM. Right-click it (or
  long-press on a phone) and pick Edit — the line updates for everyone who is
  there, and shows "edited" so nobody is quietly rewritten. Only the sender
  can, and only the text; an attached image stays put.
- A friend request now announces itself wherever you are in the app — a blip, a toast, and an OS notification if the tab is in the background — and so does someone accepting the request you sent. A request that gets dismissed now says so too, instead of leaving you watching a row that would never move. Both sides also see the friends list update the moment it changes, instead of on the next refresh.
- A GIF button in the composer: search GIPHY and send without leaving the room, in room chat and in direct messages. Servers set `WATTROOM_GIPHY_KEY` to enable it; without a key the button does not appear.
- A ride sent to Strava now says whether it arrived. Delivery is remembered rather than living in a background task, so an outage or a server restart no longer abandons it silently — the ride is retried on its own, and the ride's page shows where it went, links the Strava activity once it lands, and says plainly when it could not be sent.

### Changed

- Away now takes the room off your speakers as well as your mic and camera. Voices, the jukebox and the cue sounds all go quiet on the screen you stepped away from — until now the room kept playing at full volume to an empty chair, which is a problem for whoever else is in the house. Your levels are untouched: coming back restores the mix you had, not a default, and the sound panel says it is muted rather than showing every fader at zero.
- The cue level is now in your own menu — right-click yourself at the foot of the sidebar, from any screen — and letting go of the fader plays a cue at the level you set. It stays in the Sound panel too.
- Pick your microphone by right-clicking the mic, and where the voice comes out by right-clicking yourself — both lists are in the menus now, alongside the Sound panel's own.
- How far music and cues dip while someone is speaking is now in your own menu too — right-click yourself at the foot of the sidebar while you are in a room. It stays in the Sound panel.
- Right-clicking your microphone now switches between voice activation and push-to-talk, and offers the way to the gate meter — instead of three clicks into the Sound panel. The threshold itself stays there, where you can see your own level against it.
- A rider's volume is now in their right-click menu, wherever they appear — the people column, their tile on stage, the Members list — instead of a speaker icon on two rows. The music level moved into the jukebox, next to the queue and the transport.

### Fixed

- Exporting all your data no longer loads every ride's samples into memory at once. It reads them one ride at a time while streaming the zip, so the export costs the same whether you have ridden for a month or for years.
- A solo ride whose save to your account fails is no longer lost. It stays on the device with every sample, and the ride screen offers it back with a "Save to your account" button next to the .fit download — previously only a summary survived, and the recovery card never mentioned it.
- Auto-pause and the spiral guard now protect you in a group ride, not only when riding alone. Stop pedalling, or grind to a halt at low cadence, and your trainer lets go while the room's session carries on — with a line on screen saying so, and a countdown when you pick back up. A sprint moment no longer lands on a rider who has stopped.
- Removed a stale copy of the microphone settings in the room's voice client. It never took effect and disagreed with the real one, so nothing changes in how you sound — there is now one place those settings live.
- Two riders sharing a display name no longer answer for each other: the unread badge on a room stays yours while your namesake is standing in it, and a DM header no longer says your friend is riding somewhere when it is someone else with their name.
- The ramp test now ends when you stop pedalling, which is how a ramp test is meant to end. Auto-pause used to release the trainer before the test had counted the five seconds it needs, leaving you paused mid-ramp with no FTP at the end of it.
- A sprint moment now ends on time even if your connection drops during it. The sprint's hill (or, on a single-speed setup, its 2×FTP hold) used to stay on the trainer for as long as the drop lasted, because the window was measured off the last message from the room.
- Stopping now reaches the trainer straight away. A trainer that acknowledges slowly used to leave every out-of-date ERG target queued in front of the release, so the resistance held for seconds after Stop, auto-pause or the spiral guard; superseded targets are dropped instead, and targets left over from a dropped connection no longer stall the reconnect.
- The "with you" strip in the sidebar now shows real profile pictures and avatar presets, instead of falling back to a coloured initial for everyone.

### Security

- Flagging a problem mid-ride no longer puts your name or your room's address into a public issue. The report still carries everything needed to fix the bug, and the private record kept for triage is unchanged.

## [2026.09.30] - 2026-09-06

### Added

- WattRoom now emails you when a way into your account changes: a passkey added or removed, a sign-in provider connected or disconnected, and the recovery address replaced — that last one goes to the address losing the account, so a change you did not make cannot happen quietly. Deleting your account sends a receipt. These need a confirmed address and have no off switch; they are the alarm.
- Game modes now tell you what to do, not just what happened. Team Relay says out loud when the front comes to you, Floor is Lava announces the called zone changing and your own lives burning, Watt Golf counts the hole in while the meter is hidden, and the ramp modes mark each new round. Until now only being knocked out and the podium made a sound.
- A planned session now emails the room an hour before it starts, so the ride you meant to do is not the one you remember at nine. It rides the same switch as the other session emails — nothing new to turn on — and each session is reminded exactly once, however many times the server restarts in between. A session whose start slipped past while the server was down is skipped rather than announced late.
- The voice channel now says who arrived. Someone joining or leaving the call plays the room's arrival cue a fifth up — until now a rider joined silently and you found out when they spoke, or you didn't.

### Changed

- WattRoom's emails now look like WattRoom. A planned session, a session that moved and the address confirmation all arrive in the same dark shell with the equalizer mark, the workout and its start time in the live magenta, and a real button instead of a bare link. The plain-text version still goes out beside it, so a client that will not render HTML — or a rider who told it not to — loses nothing.
- A tile with the camera off now shows the rider's own avatar and level ring
  instead of the WattRoom mark, so you can tell who is in the seat at a glance.

### Fixed

- A room whose clock crashed repeatedly used to strand everyone inside it: the server stopped restarting the loop but left the sockets open, so the timer sat frozen with nothing on screen to say why. Such a room is now closed, and reconnecting puts you straight into a working one.
- A rider switching their camera off gets their mark back on their tile, instead of leaving an empty seat behind.
- Sprint moments no longer speed up disconnect penalties in Floor is Lava, Backyard Ramp or Collective Ramp.
- A brief network failure no longer signs you out and drops you from the room you are in — only the server actually saying so does. If the room does end under you, it now says so out loud, with the way back in.
- Session emails now give the time in your timezone instead of the server's. Two riders in the same room, in different countries, each get the hour their own clock shows. Nothing to set: your browser reports where you are, and it corrects itself when you move.
- Cancelling a planned session now emails the room, the way planning one and moving one already did — riders who were told to turn up at seven no longer find out by opening an empty room. It rides the same switch as the others, so nothing new to turn on, and a plan whose start time has already passed is skipped: being told a ride you already missed is off is not news.

### Security

- Two ceilings that only an abuser should ever meet: an account can now ask for at most ten address-confirmation emails an hour, and passkey sign-ins refuse to start once too many are already in flight rather than letting one flood slow down everybody else's. Both answer with a plain "try again in a moment" instead of failing quietly.

## [2026.09.29] - 2026-09-06

### Added

- The room now says out loud when something breaks. A trainer, the room connection, voice or the microphone dropping plays a falling two-note cue, and a rising one when it comes back — the banner alone only ever reached riders who were reading the screen. Error toasts, a coach pausing or resuming the session, and someone reacting to a chat line are audible for the first time too.

### Changed

- The pages a mail link opens — confirm your address, unsubscribe — now look like WattRoom: the app's colours, the wordmark and a proper button instead of an unstyled form in the browser's default serif. A link that has expired or was already used explains itself on the same page rather than showing raw JSON.

## [2026.09.28] - 2026-09-06

### Added

- The sign-in screen now marks the provider you used last time, and a sign-in that creates a brand-new account says so — so clicking the wrong button no longer leaves you quietly looking at an empty second account with none of your rides.
- Banning a disruptive rider is now available from the Members page and
  rider tiles in the Lounge, not just Settings — right where you meet them.
- You can now disconnect a sign-in provider from your account in your profile — connecting the wrong Strava account no longer means deleting everything and starting over. Disconnecting Strava also hands the authorization back to Strava, and stops ride upload. WattRoom will not let you remove your last way in.
- DMs can now react to messages, the same as room chat.
- Sign in with a passkey — your phone, your password manager, or a security key. Nothing to type: the browser shows which WattRoom account the passkey belongs to and signs you in. Add one in your profile; the sign-in providers you already use keep working beside it.
- Saved rides can now be downloaded as FIT files from ride history.
- When someone else starts sharing a screen while music is playing, the room
  now hears about it: a line lands in the timeline, the sharer's tile shows a
  screen glyph while the share is live, and the room-event cue plays. Before,
  the share only appeared as one more chip in the stage picker.
- Your account can now hold a confirmed email address, so you can get back in if you ever lose the way you sign in. Add one in your profile and follow the link we send; it is never shown to anyone and nothing else uses it.

### Changed

- Every face now says where its person is. One badge — riding, in a room, away, offline — on the avatar itself, so the people column, the friends list, the messages list, a DM and the chat log all read the same. Chat lines show the real avatar with its level ring instead of a coloured initial, the Away button moved off the Lounge header to sit with your mic and camera at the bottom of the sidebar, and a rider's tile can poke them like the people column always could.
- DMs now have the same message tools as room chat: right-click Copy, the
  "N new" unread divider, and time-based grouping. (Reactions stay room-only
  for now — there's no DM reaction backend yet.)
- Move the room, history, profile and rider profile fetches into route loads so navigation can start them before each page mounts.
- The sidebar says where you are with one wash at three strengths — the room you're in, the row you're pointing at, the row you're on — instead of a left stripe, a pulsing green dot and a rule down the room's pages. Those pages no longer run edge-to-edge when highlighted, hovering one now fills it rather than only recolouring the label, and the fill survives the pain cave, where it used to be nearly invisible.

### Fixed

- In the collective ramp, a rider who dropped out no longer makes the room's average go up: past the disconnect grace they count as stopped, the same as in the individual ramp, and a room where everyone has gone quiet ends instead of counting rounds forever.
- Collective Ramp now averages each rider's FTP fraction equally, keeping mixed-FTP groups fair.
- The microphone and speaker pickers in the Sound panel and on your profile's
  Voice & audio page now list your actual devices before you join a room, and
  fill in the moment "test my mic" is granted permission — no more joining with
  the wrong microphone just to be able to pick the right one.
- Opening a direct message from a fresh tab no longer rebuilds the thread when the other rider's name arrives, so the "new since last time" divider stays where it belongs.
- Coming back to a backgrounded tab no longer yanks the jukebox playhead by
  your machine's clock skew and then back again: the returning tab re-measures
  the room's position on server time, from the clock estimate it learned while
  on screen, instead of falling back to its own wall clock for the first second.
- Saving your profile no longer re-sends the confirmation mail or kills the link already in your inbox: the address only travels when you changed it. A confirmation that failed to send no longer pretends it went out, and the tab that asked for the link now notices when you confirm it elsewhere. Confirming an address while a profile save was in flight can no longer be overwritten by the old one.
- Arriving at Rides from a recent ride on Home or from the progression chart rings and scrolls to that ride again.
- Riders now see an actionable message when a YouTube track or playlist cannot be added to a full or invalid jukebox queue.
- Removing a passkey and disconnecting a provider at the same moment could both pass the "not your last way in" check and leave an account with nothing to sign in with. The two removals now take turns on the account row, so the second one is refused.
- Floor is Lava now gives disconnected riders the documented grace period before judging their missing power.
- Right-clicking a rider's tile in the lounge now reaches Focus, "Watch their screen" and, for the owner, "Ban from the room" — the tile's own menu had been swallowing them.
- A microphone that dies mid-ride now says so. Unplug a USB headset, let a
  Bluetooth one switch profiles or have another app grab the device and the
  room used to hear silence for the rest of the session while your mic icon
  stayed green. Now the mic closes, your tile reads muted, a persistent
  "Your microphone stopped" banner sits on the dashboard with one big
  Reconnect, and a chosen mic that disappears falls back to the default.
- A passkey named with 40 characters ending in an accented letter was refused after the browser had already stored it; names are now cut by character. Signing in with a passkey from a room link lands you in that room instead of the rooms list.
- Members no longer see Rename, Delete, "Set as active", remove-a-track or the autoplay switches on room playlists, which the server keeps for the coach and the owner; the controls are hidden or disabled with a one-line hint instead of failing on click.
- Points Race now awards points for the final sprint before publishing the race podium.
- Ramp tests now use readings from paired power and heart-rate sensors.
- A rider's page fetched itself over and over for as long as it was open. It loads once, and again only when presence changes.
- A crash inside background work (a room's game mode, jukebox, session save,
  chat pruning, a mail send, or a server-wide housekeeping job) no longer takes
  the whole server down with every live room in it. The failure is logged with a
  stack trace, the work is restarted, and every other ride carries on untouched.
- A game mode or jukebox tick that panicked left its room's lock held forever: the room stopped ticking for good, and the rooms list, friends and rider pages hung for everyone until a restart. The lock is released on the way out and the relaunched loop carries on.
- A jukebox refusal is no longer wiped by the track ending under it; your own sidebar avatar shows riding like everyone else's; a database hiccup while removing a DM reaction is reported as an error rather than "no such message".
- Two riders on exactly the same sprint w/kg were placed at random each tick, so a points race could hand the 5 and the 3 either way. Ties now resolve the same way every time.
- "Use this tab instead" now always wins. The takeover was stamped with your
  computer's clock while a tab's join was stamped with the server's, so on a
  machine whose clock ran behind the other tab could refuse to stand down and
  you heard yourself twice in the room. Both stamps now sit on the server's
  clock, the way the jukebox playhead already does.
- A voice join that fails now tells you why and what to do. A browser that is
  blocking the microphone, a missing microphone or camera, an expired sign-in
  and a room you are no longer a member of each get their own message in the
  Lounge next to "Try voice again" — no more bare "voice failed".
- Voice: a mic test or a mid-call mic switch that the browser refuses now says why instead of doing nothing. A microphone another app is holding no longer forgets your chosen mic for good. The "microphone stopped" banner no longer lingers after handing the mic to another tab or stepping away, and Reconnect there no longer opens a second mic. Leaving and rejoining voice keeps the unplugged-mic and tab-return handling alive.

### Security

- New room links now carry a short random suffix (`/r/thursday-crew-7f3a`), so
  a room's name is no longer enough to guess its URL. Existing rooms and their
  links are unaffected, and renaming a room never changes its slug.
- Joining a room from a shared link no longer lets you delete or rename its
  saved playlists, remove one of their tracks, or change autoplay — those are
  owner/coach only now. Members can still queue, vote, skip, and create and
  manage their own playlists.

## [2026.09.27] - 2026-09-05

### Added

- Step away without leaving: one button in the Lounge mutes your microphone, stops your camera and marks you away on every screen in the room. Pressing it again brings back exactly what was live before.
- DMs now have a file-picker button for images, not just paste.
- Poke one rider from their room menu when chat is too easy to miss; their own cue volume and notification settings remain in control.

### Changed

- Clarified how playlists, themes, jukebox playback and frequent releases work.
- Clarified that phones can use room lounge and chat surfaces while trainer controls stay desktop-only.

### Removed

- The free custom-hue theme picker is gone; pick from the ten curated themes
  instead. Anyone previously on a custom hue is moved to the closest preset
  automatically.

### Fixed

- Autoplay keeps the music going: when the last track of the active room
  playlist ends, the deck refills from the playlist again instead of falling
  silent until somebody rejoins. Turn autoplay off in the room's playlists to
  stop after one pass.
- A chat line typed while the room is reconnecting no longer vanishes once
  sixteen are already waiting to be sent. The text comes back into the box
  with a note to try again in a moment, instead of disappearing without a word.
- Rider tiles, chat messages and friend rows now have a right-click/long-press menu, not just hover-only buttons — reachable on a phone or from three metres away.
- The `/dev/sound` debug page now moves the cue volume through the mixer
  instead of a level nothing else could reach, so its slider matches what you
  hear and survives navigating away and back.
- Voice ducking now dips the music to the specced 25 % of its own volume while someone is talking, instead of 30 %.
- Cue sounds now glide under a talking rider over the same 150 ms attack /
  600 ms hold / 400 ms release the music already used, and to the same 25 %
  the mixer knob names — a countdown or cheer that is sounding when someone
  speaks no longer takes an audible click in either direction. One module owns
  every ducking number, so the mixer, the cue bus and the jukebox can never
  disagree about how deep or how fast.
- The friends list no longer runs two extra database queries per online
  friend — loading it now costs a small, constant number of queries no matter
  how many friends are online.
- Removing a track from the jukebox queue, or skipping a whole playlist, now
  offers an undo toast for a few seconds instead of dropping it for good.
- The LiveKit voice, camera and screenshare client now loads only when a rider joins AV, keeping login and other non-AV routes lighter.
- fixed: opening the people list on a phone or tablet no longer hides the playing jukebox video behind the panel — it now drops to its usual floating corner instead.
- Connecting a second sign-in provider now attaches it to the account you are already in, instead of quietly creating a second account with its own, separate ride history. Your profile gained a Connections section to do it from, and connecting Strava there is what turns on automatic ride upload.
- Removing a track from the queue is now a bike-sized button, the same 40 px
  the transport uses, instead of a 24 px cross you had to aim for at arm's
  length. The tiny move up/down arrows are gone from the row — they never fit
  beside a readable title on a phone — and live in the track's right-click or
  long-press menu; votes remain the one-tap way to float a track up. "Queue
  this again" in the just-played list grew to the same size.
- The README no longer claims Wahoo legacy (pre-FTMS) trainer support — that
  driver was never built and stays backlogged (#4); the Hardware & browsers
  section now says so instead of implying a Kickr v2 will pair.
- A voice drop no longer un-mutes you. When LiveKit loses the connection and
  the room rejoins on its own two seconds later, you come back the way you
  left: muted if you were muted, open if you were talking. Before, the rejoin
  always opened the microphone — silently, mid-phone-call, while you were not
  looking at the screen.
- A room link typed with different capitalisation now lands you in the same
  live room as everyone else. Before, `/rooms/MyRoom` and `/rooms/myroom`
  opened two separate rooms on the server — riders could not see each other,
  a kick or a room close only reached one of them, and the spare copy was
  never cleaned up.
- Scrubbing a paused jukebox deck now moves the video, not just the time readout — the picture used to hold the old frame until you pressed play.
- Expired sign-in sessions are now swept from the database daily instead of
  accumulating forever.
- Removing a friend, unscheduling a session or banning a rider now says so and offers Undo — a mis-tap used to fire silently with no way back. Removing a member from a room has no inverse call, so it asks first instead; the friends list also shows "Loading friends…" instead of a blank panel while it fetches.

### Security

- A ban now holds at every door. A banned rider could delete their own
  membership row by "leaving" the room and rejoin as a fresh member, and could
  still read the chat backlog, post lines and upload images over HTTP while
  banned. Leaving is refused for banned riders, the row can no longer be deleted
  through that path, and every chat endpoint now refuses banned members the
  same way the room socket, playlists and RSVPs already did.
- Every mutating API endpoint now enforces the Origin check the docs already
  promised, not just three. Cross-site requests were already blocked in
  practice by the session cookie's SameSite=Lax setting; this closes the gap
  between that and what the auth package's own comment claimed.
- A ⚑ flag report never carries your heart rate. The two-minute recording
  that goes out with a report kept watts, cadence and heart rate; heart rate
  is health data and now stays out of it on your side and is stripped again
  on the server before anything is filed. The same recording also captures
  rejected promises now, so a broken page outside a ride leaves a trace.
- A banned rider's voice and camera access now expires within 30 minutes
  instead of staying valid for up to six hours. Ejecting a rider from the
  LiveKit call removes them from that session, but it never revoked the
  access token already in their browser; the token's own lifetime is what
  actually bounded a stale token's reach, and it was six hours.

## [2026.09.26] - 2026-09-04

### Added

- A room's Members place now shows what its crew has done: each rider's badges
  beside the medals they won in that room, and the list can be ordered by
  joined, level or badges. Comparison stays inside the room — there is no
  ranking of riders anywhere else, and nobody sees progress toward a badge
  someone has not earned yet.
- A rider's page now shows the badges they have earned, so a level finally has
  its receipts: who coaches, who DJs, who turns up before seven. Room-mates and
  friends see the badges themselves — never how far along someone is on the
  ones they have not earned, and never a completion score.

### Fixed

- A rider's face in a room's people column now opens their page on a click.
  It took a right-click or a long-press before — a menu was the only way in,
  on the one surface you sit on while riding. The sidebar's video tiles still
  go back to the Lounge on a click, and offer the rider on a right-click.
- A rider's profile page now counts all the XP they have earned. It summed
  rides only, so everything the ledger pays for — lounge time, voice sessions
  and achievements — was missing there, and the profile showed a lower level
  than the sidebar, the room and your messages showed for the same person.
- The level bar has a visible track again. It sat on a card of its own colour,
  so the unfilled part vanished and a quarter-full bar did not read as a
  quarter; it now shares the ring's track, and the two agree at a glance.
- The faces in a room wear their level ring — the people column and the video
  strip, which showed a bare avatar while every other surface showed the ring.
- The workout picker is usable on a phone. Its two panes stacked side by side
  whatever the screen, which left the description and the interval graph a
  53-pixel column reading one word per line; below tablet width they now sit
  one above the other at full width.
- A room's empty chat no longer prints its "nothing said here yet" line
  underneath the floating navigation and people buttons.
- The drawer's controls are thumb-sized. Leaving a room was a 12-pixel target,
  opening one 13; those and every navigation row are now at least 44 pixels on
  a phone, unchanged on a desk.

### Security

- Fixed: a rider's trophy case handed your progress toward every unearned badge
  to anyone who could open your page — "3 of 5 rides before 07:00" and the
  like. Progress is now yours alone, on your own trophy case; the earned badges
  are what other people see.

## [2026.09.25] - 2026-09-04

### Added

- The "what's new" notice on Home now tells you what actually changed instead
  of counting entries, and a release can hang a one-tap action off it. The
  first one offers the Monokai theme — it names the half your light/dark
  setting will actually render, and one tap applies it. If several releases
  landed since you were last here, the notice announces the newest and says
  how many you missed, with the link to the rest.

## [2026.09.24] - 2026-09-04

### Added

- The jukebox panel now has saved playlists: a room can keep several,
  editable by any member, with one marked active; you can also build your own
  personal playlists and queue them into any room you're in. A room can turn
  on autoplay — ordered or shuffled, with an optional pinned "always play
  this first" track — so the active room playlist starts itself when someone
  joins an idle deck.

### Fixed

- Deleting a room now clears everything live about it. The slug a delete frees
  can be taken by the next room of the same name, and that room used to open
  carrying the deleted room's jukebox queue, chat and session — visible to
  members who were never in the old room. Deleted rooms also stop holding
  memory and a timer for the life of the server.
- Jukebox videos no longer play with closed captions burned in when your
  browser has YouTube's "always show captions" preference on. The player has
  no on-screen controls to turn them off, so WattRoom now forces captions off
  itself.
- The three-room ownership cap now reaches the browser from the server, so the
  hint under a disabled "Open room" always names the number the server will
  actually enforce. It had been written out by hand in four places, and a
  future change to the cap would have left the app saying the old one.

## [2026.09.23] - 2026-09-03

### Added

- A fifth theme: Monokai, alongside Outrun, Tron Ice, Miami Nights and Laser
  Yellow on the profile page. Editor-gray cave with cyan-violet chrome and
  magenta on the numbers at night; a warm paper desk with the same chrome and
  data colours by day.

## [2026.09.22] - 2026-09-03

### Added

- Paste a YouTube playlist into the jukebox and the whole thing queues as one
  entry, playing straight through once. Paste a link to a video that sits
  inside a playlist and the room asks which you meant, naming how many tracks
  the playlist holds. Skip and the new back button move within a playlist; a
  separate button drops the rest of it and moves the room on, and every member
  can press it. A playlist takes one slot in the queue rather than fifty, so
  one paste no longer buries everyone else's tracks or the votes on them.
  Previously a playlist link was either ignored in favour of the single video
  or refused as "not a YouTube link".
- Starting a workout on your own now shows the same paired-devices overview as
  a room's Training place. `/ride` and the ramp test draw a card each for your
  trainer, heart rate, power meter and cadence, with the device's name and its
  live reading — so you pair everything, watch the watts arrive, and only then
  press Start. Pairing has moved off the start button: it used to connect and
  start the ride in one click, which left no moment at which you could see
  whether your trainer was actually reporting anything.

### Fixed

- A sensor now belongs to one screen at a time. With your trainer paired on
  your phone, the desktop says "Trainer paired on your phone" instead of
  offering to pair a second one — and your ride record no longer counts two
  streams of watts when you had two tabs open, which quietly inflated the
  execution score. Whichever screen paired keeps it; Forget there to move it.

## [2026.09.21] - 2026-09-03

### Added

- Training now shows a Zwift-style "paired devices" overview before a session
  starts: one card each for your trainer, heart rate strap, power meter and
  cadence sensor, with an icon and live connection state, so you can see
  what's actually paired instead of guessing from a single "Pair trainer"
  button.

### Changed

- The Lounge no longer shows "Pair trainer" or session controls (Start,
  Sprint, Pause, End) — that's Training's job now. The Lounge stays the
  room's social home; get set up and run the session from Training instead.
- Your phone now gets the real room instead of the old read-only watch page:
  the same places as every other screen, reached through the same drawer, with
  the crew's live watts, the reactions and the chat one thumb away. Training
  follows a rider — tap anyone in the crew strip — since a phone has no trainer
  of its own. Pairing, ERG and session control stay off a phone, where they
  could only fail; add `?full=1` to the room's link to get them back on a
  narrow screen that can actually use them. `/r/<room>/watch` now opens the
  room.

## [2026.09.20] - 2026-09-03

### Added

- The list of who is in a room, under its name in the sidebar, is now a way in
  rather than a caption: clicking it opens that room's Members place — so the
  "+2" finally shows you the two it was hiding — and right-clicking it opens
  each rider it named straight on their own page.

### Changed

- The last emoji in the app are drawn icons now: medals on a room's members
  page, the sprint and game podiums, a Floor-is-Lava rider's remaining lives,
  the flag-a-problem button on the ride screen, and a mark of its own for each
  of the seven game modes. They keep their shape and weight on every device
  and follow your theme, instead of whatever your platform's emoji font
  decided — and a screen reader now reads the ones that used to be a bare
  glyph.

### Fixed

- The flag-a-problem button on the ride screen no longer wears the same
  magenta as your live watts, so the numbers keep the colour that makes them
  findable at arm's length.
- Refreshing the page no longer drops you out of voice. Reload while you are in
  a room's call and you come straight back into it, muted if you were muted —
  the mic is never opened for you, and the camera stays off. Only a reload does
  this: opening the room fresh, coming back after a break, or hanging up first
  all leave you out, and a rejoin never takes the mic off another tab of yours.
- Sharing your screen is now impossible to miss: a persistent red status
  strip sits above every page while your screen is live, naming the room it
  is going to and offering one big Stop, the sidebar's share button turns red
  while it is on, and the stage labels your own share "Your screen".
- Your mic no longer stops opening when a track starts. The gate still lifts
  a little while the jukebox plays, but it can never rise past the top of the
  meter, and it only lifts for riders who actually hear the music — turn your
  music down to zero and you keep the gate you set.

## [2026.09.19] - 2026-09-03

### Fixed

- The sidebar now lifts the room you are standing in as one grouped section,
  making your current room clear before its individual places.
- The sidebar now offers a **Join voice** button when you are not in voice; the mic, camera and screen-share controls appear once you are in, instead of sitting there greyed out. The people column lists everyone again — in voice, in the room, and the members who are offline — with their real faces, and the jukebox deck no longer clips its own play button when the video is on the stage.

## [2026.09.18] - 2026-09-02

### Added

- Planned sessions take an RSVP. Any member of a room can say they are in for
  one, take it back, and see who else has committed — the Sessions place lists
  them in the order they said yes. There is no maybe: you are in or you are
  not.

### Changed

- The room's right column gives its height to whatever you are actually using. The jukebox folds its picture away while the video is playing on the stage — it was a 200 px placeholder for something already on your screen — and the people list folds to a row of faces you can open, which it does by itself mid-ride where the execution bars matter. Whichever one you leave open takes the space the other gives back.
- A message now reaches you the same way wherever it comes from: a room you are standing in, a room you are not, or a DM. With the tab in front of you it arrives as a toast you can click to open the thread; behind another window it is still the browser notification. Chat in a room you have not joined used to announce nothing at all.
- Unread marks read the same everywhere — the sidebar's DM dot no longer takes the live-data accent, and a room's Chat place carries a count of what was said while you were in another place.
- Unread counts and the sidebar update the moment somebody speaks, instead of waiting up to a minute for the next refresh.
- Voice, camera, screen share, sound and leave now live in one place: the you-panel at the bottom of the sidebar, on a row of their own. The duplicate set in the people column and the lounge header's Share screen button are gone.

### Fixed

The Members place opens again in rooms where a rider has collected more than one medal in a day. It used to leave you standing in the previous place with the address bar already moved, and a shared link to it never finished loading.
- Your own rider page has a way in. Clicking yourself at the bottom of the
  sidebar opens `/u/<you>` — the level, medals and shared rides other riders
  see — the way clicking anyone else's avatar already did. The gear beside it
  still goes to settings, and your page now links to the trophy case.
- A session someone else plans now appears in the room's Sessions place and on
  everyone's Home the moment it is planned, instead of on the next reload.
  Moving or cancelling one, a role change, and a member joining or leaving
  land the same way — the room you are standing in no longer only updates for
  the person who changed it.
- The Sensors page shows your trainer. Pairing happens in a room, and the page you open to check your equipment used to list every strap and sensor except the one device the ride depends on — it now names your trainer, says when it has dropped or has gone quiet, and lets you re-pair or forget it from there. The bias buttons also say why they are dead when nothing is paired, instead of just not responding.

## [2026.09.17] - 2026-09-02

### Added

The execution meter is live during a session. Training now shows how cleanly everyone is riding their own workout, ranked and updating as you go, instead of only telling you afterwards.
- A room's chat is now a place of its own — Chat, in the sidebar under the room you are in, beside Lounge and Training. It is the same live conversation, with the whole width for reading back a session's worth of talk, room-sized reactions, and the pictures people paste; on a screen too narrow for the people column it is the chat without summoning anything.

### Changed

- The people column has handed the chat over to that place and kept what only it can do: who is here, who is in voice, the deck, and the room's reactions. Where the log used to be there is now one line — who spoke while you were elsewhere and how much you missed — that opens the chat. Three surfaces had been splitting that column's height and none of them had enough; the roster and the queue get it back.
- The room's video has one home instead of a window you had to park: it plays
  in the people column, drops into the nav rail on a window too narrow for that
  column and on every page outside the room, and rises to the stage or TV mode
  when the room is watching together — so the transport is always beside it.
  The floating pop-out is gone. In the Lounge a third layout, **Sidebar**,
  keeps the video in the people column and gives the whole room back to the
  crew; the picture in the other two is centred and no longer carries a corner
  grip — drag the divider between it and the crew instead.

### Fixed

- Opening a room on a phone showed an empty screen: the redirect that hands a phone the spectator view was also hiding the view it lands on, so the one room screen a phone is meant to get rendered nothing. It is back — and it now carries a Say something button into the room's Chat place, which a phone can stand in and type in, since talking needs none of the Bluetooth a phone browser lacks.
- Voices are back to their normal loudness, and the music dips again when somebody talks. The previous release turned off the browser's automatic gain control, which quietly took both with it.

## [2026.09.16] - 2026-09-02

### Changed

- The Strava sign-in button on the login screen is now Strava's own "Connect with Strava" button, as their brand guidelines require. Nothing about signing in changes — the button just looks the way Strava says it must, which is a precondition for raising how many riders can connect their Strava account.

### Fixed

Your ride record keeps every watt after a re-pair or a mid-session page reload — the trainer's numbers used to reach the room's tiles but vanish from the saved ride. Signing out now releases the trainer too.

## [2026.09.15] - 2026-09-02

### Added

- Add friend is now one right-click away from anyone you ride with — a tile in the lounge, a row in the people column, a name on the members page. Their page keeps its button; you no longer have to go there. The people column's menu also gained View profile, which it was missing.
- The mix and the voice gate are reachable from inside a room again: a **Sound** button beside Join voice opens the music, cue and duck faders, your gate on its meter, the riders you have turned up or down, and the mic and speaker pickers — without leaving the ride for the profile page.
- Open any past ride to see how it went — the graph with your trace, time in
  zone, the numbers and any medals — and delete one you don't want to keep.

### Fixed

- A trainer that misses one command keeps working — before, a single timeout or a Bluetooth blip could silently end ERG control for the rest of the ride, and the trainer just held its last resistance.
- Clicking a picture in a room's chat or a DM opens it big in WattRoom itself, instead of handing it to a new browser tab that took the room with it. Click it again for full size, Escape or the backdrop to come back — and the new tab is still there on right-click.
The rider tiles are legible in the light theme instead of washed out, and the small tiles in the sidebar say who is speaking, riding or muted exactly the way the big ones do.
- A right-click menu on a rider stays open. It was closing itself about a second after it opened — the room rebuilds the people it shows on every update from the server, and the menu was going away with the row it was drawn on.
Pair a trainer from Training, not just the Lounge. Riders who opened Training with nothing paired saw an instrument stuck at 0 W and had to go back a place to fix it.
Ending a session now asks first. The coach's End control ran on the first tap, and a stray thumb on a 44 px target stopped the ride for everyone in the room with no way back.
The "Open Rides" button now appears on your own profile when you haven't shared a ride yet. It was written but never rendered, so the empty state explained how to share a ride without giving you the way there.
- Zooming into a screenshare stays zoomed. The stage snapped back to 1× about
  half a second after every zoom — once per room tick — which made reading a
  chart or a settings dialog on someone else's screen impossible. The zoom now
  belongs to the picture: it returns to fit when you pick another source, or
  when the sharer stops and shares again.
- Your trainer stays paired while you browse. Opening your workouts, your
  profile or anything else outside the room quietly disconnected it, even
  though you were still standing in the room — and pairing again made the
  server treat the rest of your ride as duplicates, so the session summary and
  the execution meter stopped counting a ride you were still doing. The
  trainer now belongs to the room you are in, and is released when you leave
  it or start a solo ride.
- A paired trainer that stops delivering now says so. "Unpair trainer" used to
  be the only thing the room could show, so a trainer that dropped, that
  reconnected in a loop, or that never sent a single watt looked exactly like
  one that was working. The room now carries the same persistent banner it
  already had for a lost connection or a dropped call, with a button to pair
  again.
- Voice activation no longer cuts you off mid-sentence, and the mic meter no longer dances in a silent room. The level is now measured continuously on the audio thread instead of sampled nine times a second, the gate opens fast and closes slowly (and fades instead of cutting), and automatic gain control is off — it was raising your room's noise the moment you stopped talking.
- The room now shows who is in voice before you are. Walking into a room where three people were already talking used to read "in voice, 0", listing all of them under "in the room" instead, until you pressed Join voice yourself.

## [2026.09.14] - 2026-09-02

### Fixed

- Volume faders move smoothly. Music, cues, the duck under a voice and another
  rider's level jumped in 5 % notches — a step you cannot hear near full
  volume, and a 6 dB leap down where you set a track under someone talking.
  They now move a percent at a time, and the mixer reads out where it sits.
- Joining voice or switching your camera on and off no longer makes the room's video stutter, the floating player carries only the video instead of a face beside it, and turning your camera off hands the camera back to your machine so other apps can use it again.

## [2026.09.13] - 2026-09-02

### Fixed

- A right-click menu stays open until you use it: it no longer shuts itself about a second after opening, when the room's chat scrolled to its newest line.
- Someone whose camera is on the stage is no longer drawn a second time in the tile grid, and focusing a rider is a Stage-layout thing now — in side-by-side and the grid, everyone stays one size.

## [2026.09.12] - 2026-09-02

### Fixed

- Fixed the fault behind several odd behaviours in a room with a video playing: the player's position was fed back into the app's update cycle every frame, which could stop the room updating at all — navigating a place then changed the address without changing the page. Popping the player out also works now when the video is on the stage, where the button used to do nothing.
- On a laptop-sized window, the chat and people sheet now opens over the video on the stage instead of under it — the jukebox transport, the chat and the room's people are reachable again while something is playing.

## [2026.09.11] - 2026-09-02

### Fixed

- The jukebox panel no longer shows a blank box while the video plays on the stage: the slot the player docks into carries the track's own artwork.

## [2026.09.10] - 2026-09-02

### Fixed

- Fixed a bug from the last release: with a video on the stage, moving between a room's places changed the address but left the page where it was. The jukebox panel keeps a picture-sized box while the stage has the video — that comes back once the underlying fault is fixed — but it no longer grows with the panel and takes the chat's room.

## [2026.09.9] - 2026-09-02

### Added

Right-click now works where you would expect it: a friend in the sidebar, a member, a ride, a workout, the jukebox deck — not just a room row. Objects with nothing to offer hand the right-click back to your browser instead of swallowing it.

### Fixed

- When a browser mutes the room's music until you press play, it says so in a quiet line under the player instead of a wide magenta bar that looked like an error.
- The jukebox panel no longer keeps an empty video box when the picture is on the stage or in the popped-out window — it says where the video is and gives the room back to the chat. When the panel does hold the player, the picture keeps a sane height instead of growing with the panel.
- Messages no longer shows a second list beside the sidebar: the page is the conversation, and the sidebar you already have is the list. Right-click one of your rooms to read its chat without going in.
- The start / plan a session window uses the height of your screen again instead of stopping short above the music player.

## [2026.09.8] - 2026-09-02

### Added

- Right-click a person in the people column to message them, or a chat line to react, copy it, or queue the YouTube link in it.
- Right-click (or long-press) a room in the sidebar, a rider's tile, the stage or a track in the queue for its actions: the places of a room and leaving it, focus and message, fit / pop out / fullscreen, vote / move / remove.
- Watching together has three one-tap layouts on the Lounge — Stage, Split, Crew — so the picture or the cams get the room, remembered per device. Dragging the frame's edge still works for fine-tuning.
- Messages is a place now: every room's chat and your DMs in one list, unread
  first, and you can read and write in a room without joining it — whoever is
  in the room sees your line as if you had typed it there, and a "N new" line
  marks where you left off.
- Each rider in voice has their own volume now — from their row in the people
  column or on Members — and Join voice lives in one place, the people column.
- While you are in a room but not on its Lounge — Training, Home, a message — the sidebar shows who is with you above your own panel: cameras when they are on, who is talking, who is riding, the last to speak first.
- The sidebar names who is in each of your rooms under the room, not just how many, so you can see where your friends are before you go in.
- Every member and friend has a page now: level, energy, medals from rooms
  you share, and the rides they chose to share. Add a friend from it. Rides
  stay private until you flip one to "shared" in Rides.
- A trophy case at `/trophies`, one tap from the level tile on Home: your
  medals, ten achievements with how far along each is, where every XP came
  from, and the energy your legs have put into the trainer. XP now also
  arrives off the bike — 1 XP per five minutes in a lounge's voice channel
  (24 a day at most), 5 XP for a group session you were on the call for, and
  100–500 XP once per achievement. Riding still pays best by a wide margin.

### Changed

- A room's calendar-link reset moved under Advanced on Sessions, with a line explaining what it is for: the link carries a private key, and resetting it is for when that key leaked.
- The jukebox video plays inside the people column by default, where the deck is, instead of floating over the page; a pop-out button turns it into the draggable window when you want that, and the window has a button to put it back.
- Room icons and reactions are drawn icons now, picked from a set in Room
  settings, instead of emoji — they render the same on every device and in
  every theme. A room that already had an emoji icon or reaction keeps
  showing it as the matching drawn icon.

### Removed

- The Lounge's Leave button is gone again: the sidebar's leave icon on the room row disconnects you, and leaving a room's membership stays in its Settings.

### Fixed

- Home's "Plan a session" asks which room when you can plan in more than one, with the room you are in listed first, instead of quietly opening the first one.
- The jukebox no longer crowds the chat out of the people column: the deck is capped at under half the column, the queue shows three lines with a "+n more", and "just played" is folded until you open it.
- The start / plan a session window is wider, so the workout list and the preview stop fighting for room.
- TV mode with a video playing: the player sits in the TV's top-right corner instead of floating over the numbers.
- Joining voice, muting, turning your camera on, sharing your screen and leaving voice now sit at the top of the people column in every room, labelled — not two grey icons at the bottom of the sidebar.

## [2026.09.7] - 2026-09-02

### Added

- Your theme and light/dark choice now follow your account: pick Tron Ice on the laptop and the TV shows Tron Ice too. The light/dark/auto switch is back, on your profile next to the palette — it had gone missing with the old room rail.

### Changed

- Every page uses the full width of the window instead of a narrow column on the left: Home gets a right rail for opening rooms and what's next, workouts sit in a grid, and the ride charts sit side by side on a wide screen.
- The landing's claymation riders draw their tyres, bars and hubs in the room's own dark instead of Outrun's violet, so they sit right on Tron Ice and Miami Nights too — and a test now keeps every other colour on the theme's tokens, so a palette you pick reaches all of it.

### Fixed

- Delete and other destructive buttons are the same red in every theme instead
  of borrowing zone 6's colour, which had turned them pastel pink. Error text,
  failed-state banners and "eliminated" markers moved with them.
- Opening a direct message no longer throws an update-depth error in the console on every visit.
- The jukebox player no longer sits on top of every dialog and menu: floating, it stays under them. On the stage it now follows the stage the same frame something appears above it, and while something else is fullscreen it pauses for you instead of playing on unseen.
- You can leave a room again: a member finds "Leave room" in the room's Settings (with an undo), and the Lounge has a Leave button that disconnects you next to the TV button.
- The room you are in stays opened in the sidebar while you read a message or visit Home, so Training is one click away again instead of two.
- A theme other than Outrun no longer flashes Outrun on every page load: the last applied theme is painted before the app bundle runs.
Training zones are vivid again at the hard end. Zone 6 and 7 had faded to pale pink, so the hardest efforts were the palest thing on screen; the ramp now keeps its saturation, and every theme's zones are checked for colour-blind legibility as well as contrast.

## [2026.09.6] - 2026-09-01

### Changed

- The whole app now sits in one frame. A single sidebar holds your places, your rooms, and — for the room you are standing in — the places inside it: Lounge, Training, Sessions, Members and Settings, each with its own link. The top bar and the phone tab bar are gone, and so are five destinations: Rooms, Sessions, Progression, Ramp test and Sensors have moved into the pages they belonged to. Rides now carries the charts that were on Progression; Home carries what is planned across every room, and the forms for opening and joining one.
- Training is rebuilt around one question — am I on target. Your watts travel over a track marking the tolerance band, the interval graph runs along the bottom, and the whole crew is on screen with camera, watts, w/kg, rpm and bpm. When someone shares a screen the player takes over and your numbers move beneath it; when a sprint is armed or a game is running, that takes the screen and gives it back. The solo ride and the ramp test use the same instrument.
- Direct messages and friends are places now, not a box in the corner — a conversation shows who you are talking to, whether they are riding, and a way to join them.
- A room you are not looking at finally says so: an unread count on the rail, and the room name in bold, cleared when you open it.
- "Riding now" stops being a pink dot that read like something was broken. It is the WattRoom mark's own equalizer bars, moving.
- TV mode shows the same instrument as the training view, sized for the sofa: your watts travel over the tolerance band, so "am I on target" reads from three metres the way it reads from the saddle. One design at two distances instead of two designs.

### Fixed

- A solo ride or ramp test in light mode now darkens the whole frame, sidebar included — the ride is the cave whether or not anyone else is in it. Leaving either page mid-ride now really ends the session, so the trainer no longer keeps holding a target for a screen that is gone.
- Training: the crew strip is a row of fixed-size thumbnails again, so one other rider no longer fills the column and squeezes your instrument; sprint standings are sized for the 3 m surface.

## [2026.09.5] - 2026-09-01

### Changed

- Changelog entries are one file per pull request now, collated at release —
  so parallel work stops colliding on a single file, and an entry can no longer
  be lost in a rebase conflict.

## [2026.09.4] - 2026-09-01

### Added

- The landing page carries two live numbers: how many riders are online right
  now (it hides itself when nobody is), and the repo's real star count next to
  the GitHub link.
- `wattroom_room_riding` on `/metrics`: how many riders have sent a power
  sample in the last 10 seconds, as opposed to how many are sitting in a room.
  Anyone automating deploys can use it to avoid restarting mid-interval — a
  room between sessions no longer looks like a ride in progress.

### Fixed

- What's new no longer goes blank. Any release note that used the same code
  span twice in one line — `deploy/` did, in 2026.09.3 — took the whole page
  down with it.

## [2026.09.3] - 2026-09-01

### Added

- The room's chat now carries what the room did with its plan: a session
  planned, moved or cancelled, one starting and one finishing, and a reminder
  ten minutes before a planned session is due.

### Changed

- The room is two tabs instead of one long scroll: Room holds the shared
  screen and the rider tiles, Training holds the clock, the interval, your
  target and the graph — and a session starting takes you straight to it.
- A finished session now opens its summary over the room instead of drawing it
  below the fold, where riders watching the shared screen never saw it.
- Planning a session from the Sessions page opens the room's own picker, so
  you see the graph, the zones and the cadence bands before you commit a room
  to a workout.
- Appearance themes now recolour the whole app — surfaces, text, accents, and
  power zones — with matching dark and daylight variants instead of changing
  only two accent colours.
- The end-to-end smoke fixture is one minute of riding instead of two, which
  halves the slowest job in CI. It is a test fixture — never listed, resolvable
  by id only — so no workout anyone can pick changed length.

### Removed

- `deploy/` no longer ships an auto-updater: `wattroom-update.sh` and its
  systemd unit and timer are gone. Deploying is the operator's job — for
  wattroom.ch it lives in `janlauber/homelab` — and `deploy/` is the
  self-hosting reference and the home of the alert rules, nothing more. Pin a
  release tag in your own compose file and roll it forward however you already
  roll anything else forward.

### Fixed

- The page no longer scrolls by the height of the top nav: the room fills
  exactly what is left of the screen instead of one nav-bar too much.
- Stopping a screen share from the browser's own bar now ends it in the room.
  The button had gone on offering to stop a share that was already over, and
  the stage sat on its last frame while the room saw nothing.
- A dropped connection no longer leaves the mic button reading "on" with no
  mic behind it — which stuck permanently when the rejoin also failed.

### Security

- Corrected the 2026.09.1 note about the `/metrics` exposure: it claimed
  nothing was exposed in practice, which was wrong. wattroom.ch was already
  live, so the endpoint was public for as long as the site had been running.

## [2026.09.2] - 2026-09-01

*Reconstructed 2026-09-01: this release originally listed only the first entry
below. Six other changes shipped in it, three of them rider-visible, because
the per-PR changelog rule landed mid-flight and nothing enforced it.*

### Added

- What's new: the app shows the changelog of the version it is running, and
  says so once when a new version has landed — on the home screen, never
  during a ride.
- The room's video plays *on* the stage instead of floating over it. The
  player seats into the stage layout, and floats again — at the size and
  position you gave it — when you leave the room or scroll the stage away.

### Fixed

- Live numbers are readable on rider tiles and in TV mode. Name, watts and the
  bpm/rpm/w·kg row now sit on an edge scrim rather than on whatever the camera
  is pointing at, and TV mode no longer greys out the number while
  highlighting the unit.
- Picking a rider for the stage no longer blanks their tile. A camera track is
  deliberately mounted twice — tile and stage — and each mount was tearing the
  other one down, so both went black for as long as the pick stood.

## [2026.09.1] - 2026-09-01

*The first tagged release. WattRoom was built and deployed for months before
releases existed, so this section describes what the alpha comprises rather
than itemising the changes that got it there — those are the issue board and
the git history.*

### Added

- Solo workout player: FTMS trainer control, heart-rate/cadence/power sensor
  pairing over Web Bluetooth, a workout format with an editor and a curated
  library, interval graph with FTP scaling, a built-in ramp test, and `.fit`
  export that Strava classifies as a Virtual Ride.
- Rooms: social sign-in and profiles, persistent rooms with roles, the 1 Hz
  live dashboard, an IndexedDB crash buffer that survives a reconnect, and a
  phone spectator view behind the share link.
- Presence: LiveKit voice and camera, three room layouts plus TV mode, and a
  synced YouTube jukebox that ducks under voice — with a playlist, votes and
  play history.
- Stats and the game layer: the one-transaction ride completion pipeline, FTP
  auto-detection, a live execution meter, medals, room streaks and challenges,
  and sprint moments.
- Seven game modes with their own heroes, room-level sound packs, cheers and
  quick reactions.
- Friends and presence, direct messages, and room chat with image support.
- Personal read tokens and an MCP endpoint for your own data (ADR-0017).
- Production deploy: a single-VM compose stack behind Caddy, nightly `pg_dump`,
  tagged releases, and a systemd timer that converges the VM onto the pinned
  release and rolls itself back if the new one fails its health gate
  (ADR-0019).

### Changed

- `/api/healthz` performs a real database ping instead of always answering
  `ok`, and `/api/version` reports the release tag it was built as — both so a
  deploy can be gated on them rather than on hope.

### Security

- `/metrics` is no longer proxied to the public internet. Until this release
  wattroom.ch served rider counts and Go runtime internals to anyone who asked
  for them.

  *Corrected 2026-09-01.* This entry first claimed the exposure was caught
  before wattroom.ch was ever deployed and that nothing was exposed in
  practice. That was wrong — the site was already live, so the endpoint was
  reachable for as long as it had been running. The fix itself is unchanged;
  only the claim about impact was false.

[Unreleased]: https://github.com/natrontech/wattroom/compare/2027.01.13...HEAD
[2027.01.13]: https://github.com/natrontech/wattroom/compare/2027.01.12...2027.01.13
[2027.01.12]: https://github.com/natrontech/wattroom/compare/2027.01.11...2027.01.12
[2027.01.11]: https://github.com/natrontech/wattroom/compare/2027.01.10...2027.01.11
[2027.01.10]: https://github.com/natrontech/wattroom/compare/2027.01.9...2027.01.10
[2027.01.9]: https://github.com/natrontech/wattroom/compare/2027.01.8...2027.01.9
[2027.01.8]: https://github.com/natrontech/wattroom/compare/2027.01.7...2027.01.8
[2027.01.7]: https://github.com/natrontech/wattroom/compare/2027.01.6...2027.01.7
[2027.01.6]: https://github.com/natrontech/wattroom/compare/2027.01.5...2027.01.6
[2027.01.5]: https://github.com/natrontech/wattroom/compare/2027.01.4...2027.01.5
[2027.01.4]: https://github.com/natrontech/wattroom/compare/2027.01.3...2027.01.4
[2027.01.3]: https://github.com/natrontech/wattroom/compare/2027.01.2...2027.01.3
[2027.01.2]: https://github.com/natrontech/wattroom/compare/2027.01.1...2027.01.2
[2027.01.1]: https://github.com/natrontech/wattroom/compare/2026.12.18...2027.01.1
[2026.12.18]: https://github.com/natrontech/wattroom/compare/2026.12.17...2026.12.18
[2026.12.17]: https://github.com/natrontech/wattroom/compare/2026.12.16...2026.12.17
[2026.12.16]: https://github.com/natrontech/wattroom/compare/2026.12.15...2026.12.16
[2026.12.15]: https://github.com/natrontech/wattroom/compare/2026.12.14...2026.12.15
[2026.12.14]: https://github.com/natrontech/wattroom/compare/2026.12.13...2026.12.14
[2026.12.13]: https://github.com/natrontech/wattroom/compare/2026.12.11...2026.12.13
[2026.12.12]: https://github.com/natrontech/wattroom/compare/2026.12.11...2026.12.12
[2026.12.11]: https://github.com/natrontech/wattroom/compare/2026.12.10...2026.12.11
[2026.12.10]: https://github.com/natrontech/wattroom/compare/2026.12.9...2026.12.10
[2026.12.9]: https://github.com/natrontech/wattroom/compare/2026.12.8...2026.12.9
[2026.12.8]: https://github.com/natrontech/wattroom/compare/2026.12.7...2026.12.8
[2026.12.7]: https://github.com/natrontech/wattroom/compare/2026.12.6...2026.12.7
[2026.12.6]: https://github.com/natrontech/wattroom/compare/2026.12.5...2026.12.6
[2026.12.5]: https://github.com/natrontech/wattroom/compare/2026.12.4...2026.12.5
[2026.12.4]: https://github.com/natrontech/wattroom/compare/2026.12.3...2026.12.4
[2026.12.3]: https://github.com/natrontech/wattroom/compare/2026.12.2...2026.12.3
[2026.12.2]: https://github.com/natrontech/wattroom/compare/2026.12.1...2026.12.2
[2026.12.1]: https://github.com/natrontech/wattroom/compare/2026.11.41...2026.12.1
[2026.11.41]: https://github.com/natrontech/wattroom/compare/2026.11.40...2026.11.41
[2026.11.40]: https://github.com/natrontech/wattroom/compare/2026.11.39...2026.11.40
[2026.11.39]: https://github.com/natrontech/wattroom/compare/2026.11.38...2026.11.39
[2026.11.38]: https://github.com/natrontech/wattroom/compare/2026.11.37...2026.11.38
[2026.11.37]: https://github.com/natrontech/wattroom/compare/2026.11.36...2026.11.37
[2026.11.36]: https://github.com/natrontech/wattroom/compare/2026.11.35...2026.11.36
[2026.11.35]: https://github.com/natrontech/wattroom/compare/2026.11.34...2026.11.35
[2026.11.34]: https://github.com/natrontech/wattroom/compare/2026.11.33...2026.11.34
[2026.11.33]: https://github.com/natrontech/wattroom/compare/2026.11.32...2026.11.33
[2026.11.32]: https://github.com/natrontech/wattroom/compare/2026.11.31...2026.11.32
[2026.11.31]: https://github.com/natrontech/wattroom/compare/2026.11.30...2026.11.31
[2026.11.30]: https://github.com/natrontech/wattroom/compare/2026.11.29...2026.11.30
[2026.11.29]: https://github.com/natrontech/wattroom/compare/2026.11.28...2026.11.29
[2026.11.28]: https://github.com/natrontech/wattroom/compare/2026.11.27...2026.11.28
[2026.11.27]: https://github.com/natrontech/wattroom/compare/2026.11.26...2026.11.27
[2026.11.26]: https://github.com/natrontech/wattroom/compare/2026.11.25...2026.11.26
[2026.11.25]: https://github.com/natrontech/wattroom/compare/2026.11.24...2026.11.25
[2026.11.24]: https://github.com/natrontech/wattroom/compare/2026.11.23...2026.11.24
[2026.11.23]: https://github.com/natrontech/wattroom/compare/2026.11.22...2026.11.23
[2026.11.22]: https://github.com/natrontech/wattroom/compare/2026.11.21...2026.11.22
[2026.11.21]: https://github.com/natrontech/wattroom/compare/2026.11.20...2026.11.21
[2026.11.20]: https://github.com/natrontech/wattroom/compare/2026.11.19...2026.11.20
[2026.11.19]: https://github.com/natrontech/wattroom/compare/2026.11.18...2026.11.19
[2026.11.18]: https://github.com/natrontech/wattroom/compare/2026.11.17...2026.11.18
[2026.11.17]: https://github.com/natrontech/wattroom/compare/2026.11.16...2026.11.17
[2026.11.16]: https://github.com/natrontech/wattroom/compare/2026.11.15...2026.11.16
[2026.11.15]: https://github.com/natrontech/wattroom/compare/2026.11.14...2026.11.15
[2026.11.14]: https://github.com/natrontech/wattroom/compare/2026.11.13...2026.11.14
[2026.11.13]: https://github.com/natrontech/wattroom/compare/2026.11.12...2026.11.13
[2026.11.12]: https://github.com/natrontech/wattroom/compare/2026.11.11...2026.11.12
[2026.11.11]: https://github.com/natrontech/wattroom/compare/2026.11.10...2026.11.11
[2026.11.10]: https://github.com/natrontech/wattroom/compare/2026.11.9...2026.11.10
[2026.11.9]: https://github.com/natrontech/wattroom/compare/2026.11.8...2026.11.9
[2026.11.8]: https://github.com/natrontech/wattroom/compare/2026.11.7...2026.11.8
[2026.11.7]: https://github.com/natrontech/wattroom/compare/2026.11.6...2026.11.7
[2026.11.6]: https://github.com/natrontech/wattroom/compare/2026.11.5...2026.11.6
[2026.11.5]: https://github.com/natrontech/wattroom/compare/2026.11.4...2026.11.5
[2026.11.4]: https://github.com/natrontech/wattroom/compare/2026.11.3...2026.11.4
[2026.11.3]: https://github.com/natrontech/wattroom/compare/2026.11.2...2026.11.3
[2026.11.2]: https://github.com/natrontech/wattroom/compare/2026.11.1...2026.11.2
[2026.11.1]: https://github.com/natrontech/wattroom/compare/2026.10.7...2026.11.1
[2026.10.7]: https://github.com/natrontech/wattroom/compare/2026.10.6...2026.10.7
[2026.10.6]: https://github.com/natrontech/wattroom/compare/2026.10.5...2026.10.6
[2026.10.5]: https://github.com/natrontech/wattroom/compare/2026.10.4...2026.10.5
[2026.10.4]: https://github.com/natrontech/wattroom/compare/2026.10.3...2026.10.4
[2026.10.3]: https://github.com/natrontech/wattroom/compare/2026.10.2...2026.10.3
[2026.10.2]: https://github.com/natrontech/wattroom/compare/2026.10.1...2026.10.2
[2026.10.1]: https://github.com/natrontech/wattroom/compare/2026.09.147...2026.10.1
[2026.09.147]: https://github.com/natrontech/wattroom/compare/2026.09.146...2026.09.147
[2026.09.146]: https://github.com/natrontech/wattroom/compare/2026.09.145...2026.09.146
[2026.09.145]: https://github.com/natrontech/wattroom/compare/2026.09.144...2026.09.145
[2026.09.144]: https://github.com/natrontech/wattroom/compare/2026.09.143...2026.09.144
[2026.09.143]: https://github.com/natrontech/wattroom/compare/2026.09.142...2026.09.143
[2026.09.142]: https://github.com/natrontech/wattroom/compare/2026.09.141...2026.09.142
[2026.09.141]: https://github.com/natrontech/wattroom/compare/2026.09.140...2026.09.141
[2026.09.140]: https://github.com/natrontech/wattroom/compare/2026.09.139...2026.09.140
[2026.09.139]: https://github.com/natrontech/wattroom/compare/2026.09.138...2026.09.139
[2026.09.138]: https://github.com/natrontech/wattroom/compare/2026.09.137...2026.09.138
[2026.09.137]: https://github.com/natrontech/wattroom/compare/2026.09.136...2026.09.137
[2026.09.136]: https://github.com/natrontech/wattroom/compare/2026.09.135...2026.09.136
[2026.09.135]: https://github.com/natrontech/wattroom/compare/2026.09.134...2026.09.135
[2026.09.134]: https://github.com/natrontech/wattroom/compare/2026.09.133...2026.09.134
[2026.09.133]: https://github.com/natrontech/wattroom/compare/2026.09.132...2026.09.133
[2026.09.132]: https://github.com/natrontech/wattroom/compare/2026.09.131...2026.09.132
[2026.09.131]: https://github.com/natrontech/wattroom/compare/2026.09.130...2026.09.131
[2026.09.130]: https://github.com/natrontech/wattroom/compare/2026.09.129...2026.09.130
[2026.09.129]: https://github.com/natrontech/wattroom/compare/2026.09.128...2026.09.129
[2026.09.128]: https://github.com/natrontech/wattroom/compare/2026.09.127...2026.09.128
[2026.09.127]: https://github.com/natrontech/wattroom/compare/2026.09.126...2026.09.127
[2026.09.126]: https://github.com/natrontech/wattroom/compare/2026.09.125...2026.09.126
[2026.09.125]: https://github.com/natrontech/wattroom/compare/2026.09.124...2026.09.125
[2026.09.124]: https://github.com/natrontech/wattroom/compare/2026.09.123...2026.09.124
[2026.09.123]: https://github.com/natrontech/wattroom/compare/2026.09.122...2026.09.123
[2026.09.122]: https://github.com/natrontech/wattroom/compare/2026.09.121...2026.09.122
[2026.09.121]: https://github.com/natrontech/wattroom/compare/2026.09.120...2026.09.121
[2026.09.120]: https://github.com/natrontech/wattroom/compare/2026.09.119...2026.09.120
[2026.09.119]: https://github.com/natrontech/wattroom/compare/2026.09.118...2026.09.119
[2026.09.118]: https://github.com/natrontech/wattroom/compare/2026.09.117...2026.09.118
[2026.09.117]: https://github.com/natrontech/wattroom/compare/2026.09.116...2026.09.117
[2026.09.116]: https://github.com/natrontech/wattroom/compare/2026.09.115...2026.09.116
[2026.09.115]: https://github.com/natrontech/wattroom/compare/2026.09.114...2026.09.115
[2026.09.114]: https://github.com/natrontech/wattroom/compare/2026.09.113...2026.09.114
[2026.09.113]: https://github.com/natrontech/wattroom/compare/2026.09.112...2026.09.113
[2026.09.112]: https://github.com/natrontech/wattroom/compare/2026.09.111...2026.09.112
[2026.09.111]: https://github.com/natrontech/wattroom/compare/2026.09.110...2026.09.111
[2026.09.110]: https://github.com/natrontech/wattroom/compare/2026.09.109...2026.09.110
[2026.09.109]: https://github.com/natrontech/wattroom/compare/2026.09.108...2026.09.109
[2026.09.108]: https://github.com/natrontech/wattroom/compare/2026.09.107...2026.09.108
[2026.09.107]: https://github.com/natrontech/wattroom/compare/2026.09.106...2026.09.107
[2026.09.106]: https://github.com/natrontech/wattroom/compare/2026.09.105...2026.09.106
[2026.09.105]: https://github.com/natrontech/wattroom/compare/2026.09.104...2026.09.105
[2026.09.104]: https://github.com/natrontech/wattroom/compare/2026.09.103...2026.09.104
[2026.09.103]: https://github.com/natrontech/wattroom/compare/2026.09.102...2026.09.103
[2026.09.102]: https://github.com/natrontech/wattroom/compare/2026.09.101...2026.09.102
[2026.09.101]: https://github.com/natrontech/wattroom/compare/2026.09.100...2026.09.101
[2026.09.100]: https://github.com/natrontech/wattroom/compare/2026.09.99...2026.09.100
[2026.09.99]: https://github.com/natrontech/wattroom/compare/2026.09.98...2026.09.99
[2026.09.98]: https://github.com/natrontech/wattroom/compare/2026.09.97...2026.09.98
[2026.09.97]: https://github.com/natrontech/wattroom/compare/2026.09.96...2026.09.97
[2026.09.96]: https://github.com/natrontech/wattroom/compare/2026.09.95...2026.09.96
[2026.09.95]: https://github.com/natrontech/wattroom/compare/2026.09.94...2026.09.95
[2026.09.94]: https://github.com/natrontech/wattroom/compare/2026.09.93...2026.09.94
[2026.09.93]: https://github.com/natrontech/wattroom/compare/2026.09.92...2026.09.93
[2026.09.92]: https://github.com/natrontech/wattroom/compare/2026.09.91...2026.09.92
[2026.09.91]: https://github.com/natrontech/wattroom/compare/2026.09.90...2026.09.91
[2026.09.90]: https://github.com/natrontech/wattroom/compare/2026.09.89...2026.09.90
[2026.09.89]: https://github.com/natrontech/wattroom/compare/2026.09.88...2026.09.89
[2026.09.88]: https://github.com/natrontech/wattroom/compare/2026.09.87...2026.09.88
[2026.09.87]: https://github.com/natrontech/wattroom/compare/2026.09.86...2026.09.87
[2026.09.86]: https://github.com/natrontech/wattroom/compare/2026.09.85...2026.09.86
[2026.09.85]: https://github.com/natrontech/wattroom/compare/2026.09.84...2026.09.85
[2026.09.84]: https://github.com/natrontech/wattroom/compare/2026.09.83...2026.09.84
[2026.09.83]: https://github.com/natrontech/wattroom/compare/2026.09.82...2026.09.83
[2026.09.82]: https://github.com/natrontech/wattroom/compare/2026.09.81...2026.09.82
[2026.09.81]: https://github.com/natrontech/wattroom/compare/2026.09.80...2026.09.81
[2026.09.80]: https://github.com/natrontech/wattroom/compare/2026.09.79...2026.09.80
[2026.09.79]: https://github.com/natrontech/wattroom/compare/2026.09.78...2026.09.79
[2026.09.78]: https://github.com/natrontech/wattroom/compare/2026.09.77...2026.09.78
[2026.09.77]: https://github.com/natrontech/wattroom/compare/2026.09.76...2026.09.77
[2026.09.76]: https://github.com/natrontech/wattroom/compare/2026.09.75...2026.09.76
[2026.09.75]: https://github.com/natrontech/wattroom/compare/2026.09.74...2026.09.75
[2026.09.74]: https://github.com/natrontech/wattroom/compare/2026.09.73...2026.09.74
[2026.09.73]: https://github.com/natrontech/wattroom/compare/2026.09.72...2026.09.73
[2026.09.72]: https://github.com/natrontech/wattroom/compare/2026.09.71...2026.09.72
[2026.09.71]: https://github.com/natrontech/wattroom/compare/2026.09.70...2026.09.71
[2026.09.70]: https://github.com/natrontech/wattroom/compare/2026.09.69...2026.09.70
[2026.09.69]: https://github.com/natrontech/wattroom/compare/2026.09.68...2026.09.69
[2026.09.68]: https://github.com/natrontech/wattroom/compare/2026.09.67...2026.09.68
[2026.09.67]: https://github.com/natrontech/wattroom/compare/2026.09.66...2026.09.67
[2026.09.66]: https://github.com/natrontech/wattroom/compare/2026.09.65...2026.09.66
[2026.09.65]: https://github.com/natrontech/wattroom/compare/2026.09.64...2026.09.65
[2026.09.64]: https://github.com/natrontech/wattroom/compare/2026.09.63...2026.09.64
[2026.09.63]: https://github.com/natrontech/wattroom/compare/2026.09.62...2026.09.63
[2026.09.62]: https://github.com/natrontech/wattroom/compare/2026.09.61...2026.09.62
[2026.09.61]: https://github.com/natrontech/wattroom/compare/2026.09.60...2026.09.61
[2026.09.60]: https://github.com/natrontech/wattroom/compare/2026.09.59...2026.09.60
[2026.09.59]: https://github.com/natrontech/wattroom/compare/2026.09.58...2026.09.59
[2026.09.58]: https://github.com/natrontech/wattroom/compare/2026.09.57...2026.09.58
[2026.09.57]: https://github.com/natrontech/wattroom/compare/2026.09.56...2026.09.57
[2026.09.56]: https://github.com/natrontech/wattroom/compare/2026.09.55...2026.09.56
[2026.09.55]: https://github.com/natrontech/wattroom/compare/2026.09.54...2026.09.55
[2026.09.54]: https://github.com/natrontech/wattroom/compare/2026.09.53...2026.09.54
[2026.09.53]: https://github.com/natrontech/wattroom/compare/2026.09.52...2026.09.53
[2026.09.52]: https://github.com/natrontech/wattroom/compare/2026.09.51...2026.09.52
[2026.09.51]: https://github.com/natrontech/wattroom/compare/desktop-v2026.09.4...2026.09.51
[2026.09.50]: https://github.com/natrontech/wattroom/compare/2026.09.49...2026.09.50
[2026.09.49]: https://github.com/natrontech/wattroom/compare/2026.09.48...2026.09.49
[2026.09.48]: https://github.com/natrontech/wattroom/compare/desktop-v2026.09.3...2026.09.48
[2026.09.47]: https://github.com/natrontech/wattroom/compare/desktop-v2026.09.2...2026.09.47
[2026.09.46]: https://github.com/natrontech/wattroom/compare/2026.09.45...2026.09.46
[2026.09.45]: https://github.com/natrontech/wattroom/compare/2026.09.44...2026.09.45
[2026.09.44]: https://github.com/natrontech/wattroom/compare/2026.09.43...2026.09.44
[2026.09.43]: https://github.com/natrontech/wattroom/compare/2026.09.42...2026.09.43
[2026.09.42]: https://github.com/natrontech/wattroom/compare/2026.09.41...2026.09.42
[2026.09.41]: https://github.com/natrontech/wattroom/compare/2026.09.40...2026.09.41
[2026.09.40]: https://github.com/natrontech/wattroom/compare/2026.09.39...2026.09.40
[2026.09.39]: https://github.com/natrontech/wattroom/compare/2026.09.38...2026.09.39
[2026.09.38]: https://github.com/natrontech/wattroom/compare/2026.09.37...2026.09.38
[2026.09.37]: https://github.com/natrontech/wattroom/compare/2026.09.36...2026.09.37
[2026.09.36]: https://github.com/natrontech/wattroom/compare/2026.09.35...2026.09.36
[2026.09.35]: https://github.com/natrontech/wattroom/compare/2026.09.34...2026.09.35
[2026.09.34]: https://github.com/natrontech/wattroom/compare/2026.09.33...2026.09.34
[2026.09.33]: https://github.com/natrontech/wattroom/compare/2026.09.32...2026.09.33
[2026.09.32]: https://github.com/natrontech/wattroom/compare/2026.09.31...2026.09.32
[2026.09.31]: https://github.com/natrontech/wattroom/compare/2026.09.30...2026.09.31
[2026.09.30]: https://github.com/natrontech/wattroom/compare/2026.09.29...2026.09.30
[2026.09.29]: https://github.com/natrontech/wattroom/compare/2026.09.28...2026.09.29
[2026.09.28]: https://github.com/natrontech/wattroom/compare/2026.09.27...2026.09.28
[2026.09.27]: https://github.com/natrontech/wattroom/compare/2026.09.26...2026.09.27
[2026.09.26]: https://github.com/natrontech/wattroom/compare/2026.09.25...2026.09.26
[2026.09.25]: https://github.com/natrontech/wattroom/compare/2026.09.24...2026.09.25
[2026.09.24]: https://github.com/natrontech/wattroom/compare/2026.09.23...2026.09.24
[2026.09.23]: https://github.com/natrontech/wattroom/compare/2026.09.22...2026.09.23
[2026.09.22]: https://github.com/natrontech/wattroom/compare/2026.09.21...2026.09.22
[2026.09.21]: https://github.com/natrontech/wattroom/compare/2026.09.20...2026.09.21
[2026.09.20]: https://github.com/natrontech/wattroom/compare/2026.09.19...2026.09.20
[2026.09.19]: https://github.com/natrontech/wattroom/compare/2026.09.18...2026.09.19
[2026.09.18]: https://github.com/natrontech/wattroom/compare/2026.09.17...2026.09.18
[2026.09.17]: https://github.com/natrontech/wattroom/compare/2026.09.16...2026.09.17
[2026.09.16]: https://github.com/natrontech/wattroom/compare/2026.09.15...2026.09.16
[2026.09.15]: https://github.com/natrontech/wattroom/compare/2026.09.14...2026.09.15
[2026.09.14]: https://github.com/natrontech/wattroom/compare/2026.09.13...2026.09.14
[2026.09.13]: https://github.com/natrontech/wattroom/compare/2026.09.12...2026.09.13
[2026.09.12]: https://github.com/natrontech/wattroom/compare/2026.09.11...2026.09.12
[2026.09.11]: https://github.com/natrontech/wattroom/compare/2026.09.10...2026.09.11
[2026.09.10]: https://github.com/natrontech/wattroom/compare/2026.09.9...2026.09.10
[2026.09.9]: https://github.com/natrontech/wattroom/compare/2026.09.8...2026.09.9
[2026.09.8]: https://github.com/natrontech/wattroom/compare/2026.09.7...2026.09.8
[2026.09.7]: https://github.com/natrontech/wattroom/compare/2026.09.6...2026.09.7
[2026.09.6]: https://github.com/natrontech/wattroom/compare/2026.09.5...2026.09.6
[2026.09.5]: https://github.com/natrontech/wattroom/compare/2026.09.4...2026.09.5
[2026.09.4]: https://github.com/natrontech/wattroom/compare/2026.09.3...2026.09.4
[2026.09.3]: https://github.com/natrontech/wattroom/compare/2026.09.2...2026.09.3
[2026.09.2]: https://github.com/natrontech/wattroom/compare/2026.09.1...2026.09.2
[2026.09.1]: https://github.com/natrontech/wattroom/releases/tag/2026.09.1
