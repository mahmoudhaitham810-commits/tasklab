# 7EdTech Lab

A virtual study house you can open in the browser and share with friends. Everyone walks around a 3D house as their own character (a cute animal, or a person with their photo as the face), sits at a desk to study together, runs a shared Pomodoro timer, keeps a task list the others can see, and watches YouTube together on the living room TV during breaks.

It runs entirely in the browser. There is no backend, no database and no accounts: the site is a folder of static files on GitHub Pages, and the browsers in a room talk to each other directly over WebRTC.

**Live:** https://mahmoudhaitham810-commits.github.io/tasklab/

![Four friends as animals studying together in the study room, with the shared timer on the wall screen](docs/screenshots/study.png)

## Features

- **Animal characters.** Pick a bear, fox, raccoon, cat, bunny, panda, koala or frog, in your colour, with glasses, a beanie or headphones. Everyone sees the same little face next to your name in every list. You can also be a realistic person with your photo (or live webcam) as the face, or a blocky character.
- **A cozy study room** with warm desk and floor lamps, fairy lights, a night city outside the window and a rug. Four solo desks, a table for three and a table for two, so friends can sit together. When you sit at a desk the camera moves in front of you and looks back, so you see your own face and the room behind you, with your friends at their desks.
- **One screen for the room.** The screen on the study room wall shows the 7EdTech logo and the shared timer, or someone's screen or camera when they present. A strip under it always keeps the timer visible.
- **A big 3D house** with the study room, living room, kitchen with a dining table, break room, two bedrooms and a bathroom. Walls, ceilings and lights in every room.
- **Moving around.** Walk, run and jump. Sit at desks, sofas and the dining table, or lie down on a bed.
- **Study poses.** Each desk seat has its own pose: typing on a laptop, writing in a notebook, or reading a book.
- **Shared Pomodoro.** Anyone can start it and it starts for everybody. Focus switches to break and back on its own, with an alarm.
- **Dhikr reminders.** Every 5 minutes, for one minute, a gentle reminder shows on your screen, on the study room screen and above everyone's head, with a soft bell. It alternates: salawat on the Prophet ﷺ, then five minutes later a dhikr (subhanallah, alhamdulillah, Allahu akbar and others), then salawat again. Text only, no recitation.
- **Prayer times.** The day's five prayer times are calculated on the device for your city (or your GPS location), so they follow the date and the seasons by themselves and need no internet service. A minute before each one a warning says the screen is about to show the adhan (useful if you are presenting). Then the adhan plays (you can mute it). The YouTube video and any screen share you are watching stop for you from the adhan until the prayer break ends, or until you close the break card to present or play something, the dua after the adhan follows, and then a 10 minute prayer break with a countdown. If the shared Pomodoro is running it switches to that break for the room and comes back to focus after it. The times are listed in the timer panel, and everything can be turned off in Settings.
- **Task lists.** Everyone writes their own tasks and sees everyone else's progress. Finishing a task notifies the room.
- **Weekly leaderboard.** Every finished task is worth 10 points. A board on the study wall (and the top of the tasks panel) shows the week's top 3, and it resets every Saturday. To stop farming, a task scores only once, only if it was on your list for at least 2 minutes, and at most 12 tasks a day count.
- **Voice and video.** Optional mic and camera. By default you only hear people in the same room.
- **Watch party.** Play a YouTube video and it plays in sync for everyone. Sit on the sofa and it goes big.
- **Screen sharing.** Press *Share screen* and your screen shows up on the study room screen, like in a Zoom meeting. You stand next to the screen and can switch to any other tab or app while it keeps sharing. Everyone else gets a live preview card; pressing *Watch* swivels their study chair to face the wall and opens the video, which can go full screen. Instead of the screen you can show a camera (the laptop's, or a phone's front or back camera), handy for a page of notes or a whiteboard; that is also how phones present, since phone browsers can't share their screen. Your mic works as usual, and the presenter and the people watching always hear each other, even from another room.
- **Game-style interface.** The title screen shows your character and your apartments like save slots. Panels are solid with outlined edges and chunky buttons, with one outline icon set throughout. The interface is in Arabic.
- **Break room games:** tic-tac-toe and a reaction-speed game.
- **Chat**, emoji reactions and join notifications.
- **Invite links.** Create an apartment, share the link, and friends can join at any time. Your apartments are listed in a sidebar so you can switch between them. When you create one you can pick friends from a searchable list (it ignores أ/ا, ة/ه, ى/ي, tashkeel and letter case) and they get a summon as soon as you're in.
- **Up to 8 people per apartment.** Everyone is connected to everyone, so the limit keeps voice and video smooth. A 9th person is sent back to the lobby with a message.
- **Friends.** Every device gets a short friend ID like `7ED-K4P9QZ`. Add someone by their ID once, and from then on you can see when they're online, which apartment they're in, and summon them to yours with one click (or knock to join theirs). No accounts and no database.
- **Works on phones** in landscape, like a game: the installed app opens sideways, the website goes full screen and turns sideways when you enter an apartment (Android), and where the screen can't be turned (iPhone, auto-rotate off) the game is drawn sideways anyway, so you just hold the phone sideways. On-screen joystick and jump button. Phones get light graphics automatically.
- **Installable app.** The *Install app* button adds 7EdTech Lab to the home screen or desktop with its own icon. On Android and desktop Chrome/Edge it opens the browser's install prompt; on iPhone and iPad, which have no prompt, it shows the Add to Home Screen steps.

| | |
|---|---|
| ![Title screen: pick your animal and accessory, and your saved apartments](docs/screenshots/lobby.png) | ![Everyone's task lists and progress](docs/screenshots/tasks.png) |
| ![Someone presenting on the study room screen, with the Watch card](docs/screenshots/screen-share.png) | ![Friends list with online status](docs/screenshots/friends.png) |
| ![Walking through the house](docs/screenshots/house.png) | ![Kitchen and dining table](docs/screenshots/kitchen.png) |
| ![Whole house from above](docs/screenshots/overview.png) | |

On a phone: the title screen, sitting at a desk with the joystick, and the Add to Home Screen steps on iPhone.

![7EdTech Lab on a phone](docs/screenshots/mobile.png)

## Controls

| Action | Keyboard / mouse | Phone |
|---|---|---|
| Move | `W A S D` or arrow keys (relative to the camera) | joystick |
| Run / jump | `Shift` / `Space` | push the joystick to the edge / jump button |
| Turn the camera | drag with the mouse, or `Q` / `R` | drag on the screen |
| Zoom | mouse wheel | `+` / `-` buttons |
| Sit, sleep, open things | `E` when next to it, or click it | tap it |
| Stand up | `X` | Stand button |
| Mic / camera / fullscreen | `M` / `C` / `F` | bottom bar |
| Share your screen / watch a share | *Share screen* button, or `E` at the study room wall screen | watching only |
| Top-down view | `V` | map button |
| Chat | `Enter` | bottom bar |

## How it works

```
 Browser A  <---- WebRTC (data, voice, video), encrypted ---->  Browser B
     |                                                             |
     +----------->  public Nostr relays (introductions only)  <---+
```

- **Signaling.** [Trystero](https://github.com/dmotz/trystero) uses free public Nostr relays so browsers can find each other. Those messages are encrypted with the room password from the invite link, and nothing else goes through the relays.
- **Peer to peer.** Once connected, positions, profiles, tasks, the timer, chat, voice and video all go directly between browsers.
- **State.** Each user owns a few slots that only they can write (profile, position, tasks, weekly points). The room shares a few slots anyone can write (apartment name, timer, current video, games). Chat messages are fire-and-forget.
- **Dhikr and prayer times.** `js/deen.js` works everything out from the clock, so nothing is sent over the network: the dhikr shows during the first minute of every 5 minute slot (even slots salawat, odd slots a dhikr), so everyone sees the same one at the same time. Prayer times come from [adhan-js](https://github.com/batoulapps/adhan-js) with the Egyptian General Authority of Survey method in Egypt (Muslim World League elsewhere), recalculated for the current day. Each prayer is a fixed timeline after its time (warning 1 min before, adhan 90 s, dua 60 s, break 10 min), so a reload or a late join lands on the right step. While it runs, the study room screen shows it instead of the share and goes back after.
- **Timer.** Instead of broadcasting the remaining time every second, the timer stores when it ends (`endsAt`) and each browser counts down locally. When it hits zero, every client writes the same next phase, so it does not matter who does it first.
- **2D logic, 3D rendering.** Collisions, pathfinding (BFS on a 20 px grid) and seats work on a flat 2D floor plan in `map.js`. `scene3d.js` only draws it with Three.js, mapping (x, y) to (x, z) at 60 px per meter.
- **Characters.** The animals are built in code from simple shapes (`js/animal3d.js`), so they cost no downloads; their small portraits in the lists are rendered from the same 3D model. The realistic character is the rigged "Xbot" model from the Three.js examples. Idle, walk and run are blended with an `AnimationMixer`; sitting, lying, typing, writing and reading are done by rotating bones in code.
- **Camera.** Third-person, behind and slightly above the head. A ray against the walls and the ceiling pulls it in so it never clips through them.
- **Friends without a server.** While the app is open, each person listens in a small "inbox" room named after their friend ID. A friend request is dropped into the other person's inbox, but only after the owner announces themselves there. Accepting it moves both people into a private room whose name and password are a random key only the two of them know. Being in that room at the same time *is* the online status, and summons, answers and "knocks" are messages in it. A request or summon sent while the other person is offline is delivered when they next open the app, as long as yours is still open. Friends are stored in `localStorage`, and a backup code moves them to another device.
- **Room size limit without a server.** Nothing can stop a browser from joining, so each newcomer checks for itself. Every person publishes a small `door` state: whether they are in yet, when they were let in, and who they are connected to (two people in a room are not always connected directly, so this passes the count along). A newcomer waits a few seconds to find everyone, then goes back to the lobby if 8 are already inside. If two people were let in at the same time and the room went over, whoever was let in last leaves. Add `?test&max=3` to try it with fewer tabs.
- **Screen sharing.** `getDisplayMedia` captures the screen (or `getUserMedia` a camera) and the stream is sent over the same WebRTC links as the mic. Who is presenting lives in a shared `share` slot. The full video only goes to people who press *Watch* (they send a small "want" message, and "drop" when they close it); everyone else gets a 320x180 JPEG preview every 3 seconds. So a group of friends that isn't watching costs almost nothing. The wall screen in 3D uses the live video as a texture when you are watching, and the preview picture otherwise.
- **Admin dashboard.** The app itself has no server, so on its own nothing knows how many people use it. `js/analytics.js` writes a few small records to a free Firebase Realtime Database: who opened the app (anonymous sign-in, so no account is needed), who is online right now and where (Firebase removes the record itself when the tab closes), every apartment and who made it, and daily counters. Room passwords, chat, tasks, voice and video never go there. `admin/` is an installable web app (PWA) that shows it all live. Only the Google account whose uid is written in the database rules can read anything.

## Admin dashboard

![Admin dashboard](docs/screenshots/admin.png)

`admin/` (open `/admin/` on the site) uses the same look as the app and shows total users, users online now, total apartments, apartments active now, a 14-day chart, a live activity feed, and searchable user and apartment lists with details. It can be installed from the browser menu ("Install app" / "Add to Home screen"), and it works on a phone too.

<img src="docs/screenshots/admin-mobile.png" alt="Admin dashboard on a phone" width="300">

Setup, once:

1. Create a free Firebase project (Spark plan). In **Authentication**, enable the **Anonymous** and **Google** providers, and add your Pages domain under Authorized domains.
2. Create a **Realtime Database** in locked mode.
3. Register a web app and paste its `firebaseConfig` values into `FIREBASE` in `js/config.js`. These values are not secrets.
4. Open `/admin/`, sign in with Google, and paste the rules it shows (`admin/rules.json` with your uid filled in) into the database's Rules tab.

With `databaseURL` left empty, tracking is off and the app works exactly as before. Add `?notrack` to a URL to skip tracking for that visit.

## Project structure

```
index.html        markup: lobby, in-room HUD, panels, dialogs
css/style.css     all styles (colours in :root)
js/main.js        entry point: lobby, joining, input, seats, main loop
js/config.js      floor plan: rooms, walls, doors, furniture, seats
js/map.js         collisions, pathfinding, rooms and seats lookup
js/scene3d.js     Three.js scene: furniture, characters, camera, live screens
js/animal3d.js    animal characters, built from simple shapes
js/study3d.js     the study room furniture, lamps and lights
js/net.js         Trystero room, shared state, invite links
js/icons.js       UI icon set (Lucide outlines) and the SVG sprite
js/friends.js     friend IDs, requests, online status, summon
js/media.js       microphone and camera
js/screenshare.js screen sharing on the study room wall
js/timer.js       shared Pomodoro
js/deen.js        dhikr reminders, prayer times, adhan and the prayer break
js/tasks.js       task lists
js/score.js       points for finished tasks and the weekly leaderboard
js/leaderboard3d.js  draws the leaderboard on the study wall
js/music.js       YouTube watch party
js/games.js       tic-tac-toe and reaction game
js/chat.js        chat and emoji
js/notify.js      toasts, sounds (generated with WebAudio), notifications
js/store.js       localStorage
js/analytics.js   visit, presence and apartment tracking for the admin dashboard
js/install.js     Install app buttons and the iPhone steps
manifest.webmanifest, sw.js, icons/   what makes the site installable
admin/            7EdTech Admin dashboard (PWA) and the database rules
js/vendor/        Trystero 0.27.0, Three.js r187, GLTFLoader, Firebase 13.5 (app, auth, database), adhan-js 4.4.6
assets/           character model and logo
```

No build step and no `npm install`. The libraries are bundled into `js/vendor/`.

## Running it locally

ES modules don't load from `file://`, so serve the folder:

```bash
python -m http.server 8080
```

Then open http://localhost:8080. To test the admin dashboard without a real Firebase project, run the Firebase emulators (`firebase emulators:start --only auth,database --project demo-7edtech`) and add `?emu=127.0.0.1` to both URLs. To try two players on one machine, open the second tab with `?test` at the end of the URL so it gets its own identity. Friend IDs live in `localStorage`, so to try the friends feature use two different browsers or a private window.

## Deploying

Any static host works. On GitHub Pages: Settings → Pages → Deploy from a branch → `main` / root. HTTPS is required for the mic, camera and notifications, and Pages provides it.

## Limitations

- Every peer connects to every other peer, so it is comfortable up to about 8 people per apartment.
- Sharing the screen itself needs a desktop browser (Chrome, Edge or Firefox); phones share a camera instead. The presenter uploads one copy of the video per viewer, so on a slow upload connection it gets blurry with many viewers. Sharing sound works for a browser tab, and for the whole screen on Windows.
- There is no TURN server, so a few strict networks (some university or office Wi-Fi) can't connect directly.
- Shared state (timer, video, games) lives only in the open browsers and resets when everyone leaves. Your own tasks are saved on your device.
- Anyone with the invite link can join, so share it only with people you want in.
- Friend IDs are not secret and there are no accounts, so a request only shows the name the sender chose. Accept people you know.
- Clearing the browser's site data removes your friend ID and list unless you saved a backup code.
- The free Firebase plan allows 100 people online at the same time and 1 GB of stored data, far more than a group of friends needs.
- The adhan audio streams from Wikimedia Commons, so it needs the internet (the text still shows offline). Prayer times use the city picked in Settings (Cairo by default); a browser tab left in the background for a long time can start the adhan a little late.
- In-app YouTube search needs a free YouTube Data API key in Settings. Without one, you paste video links.

## Credits

- [Three.js](https://threejs.org) (MIT) for rendering.
- [Trystero](https://github.com/dmotz/trystero) (MIT) for peer-to-peer networking.
- [adhan-js](https://github.com/batoulapps/adhan-js) (MIT) for prayer times.
- The adhan recording is [The Adhan - Muslim Call to Prayer - Aaqib Azeez.mp3](https://commons.wikimedia.org/wiki/File:The_Adhan_-_Muslim_Call_to_Prayer_-_Aaqib_Azeez.mp3) from Wikimedia Commons, released under CC0 (public domain).
- [Lucide](https://lucide.dev) (ISC) for the UI icons, inlined as an SVG sprite in `js/icons.js`.
- The character model is the "Xbot" from the Three.js examples, originally from Adobe Mixamo. Check Mixamo's terms before any commercial use.

Built by Mahmoud Haitham as part of [7EdTech](https://miss-marwa.pages.dev/).
