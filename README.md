# Elo Leaderboard site

A static site: plain HTML, CSS and JavaScript modules, with no build step. GitHub Pages
serves this folder exactly as it is, so publishing is: Export in CODStats, then push
with GitHub Desktop.

The ratings are **Model TR** (TrueSkill + 25% kill share, with the score margin counted
on maps from 20 Sep 2026). The app works them out on Export; the site only shows them.

## Never rename or move these

The CODStats app depends on them:

- `index.html` and `script.js`: Export checks both exist before it writes anything.
- `current_stats.json`, `previous_stats.json`, `daily_stats/`, `history/`, `knockout/`:
  written by Export, committed by the app, and read back by the app's sync and its
  built-in site preview.
- `js/config.js`, `js/data.js`, `js/ratings.js`, `js/knockoutMvp.js`: the Three.js game
  imports them by name.

## Start-up and shared code

| File | What it does |
| --- | --- |
| `index.html` | The markup for every tab. Asks for `current_stats.json`, `history/index.json` and `history/summary.json` straight away, and lists the `js/` files as `modulepreload` so they download together: add a line there when you add a file (not for the Knockout, which `js/main.js` fetches after the first page is up) |
| `script.js` | Three lines that load `js/main.js` |
| `js/main.js` | Start-up: wires every tab, loads the stats behind the loading screen, then fetches the Knockout files |
| `js/loadingScreen.js`, `loadingScreen.css` | The loading screen: the last series, shown until ENTER. It starts from the copy this browser saved last time, and waits until every picture is ready. |
| `js/introParticles.js` | The gold dust on the loading screen: it pours in from the corner while the pictures download, then forms the cards, maps and score (WebGL; without it the screen just fades in) |
| `js/lastSeries.js` | Works out the last series from `history/` for the loading screen |
| `js/warmUp.js` | While the dust forms and after ENTER, downloads the other pages' pictures in the background (Match Day, the 3D cards, the Knockout), a few at a time and at low priority, so each page opens complete. Skipped with Data Saver on or on a very slow connection; never the videos |
| `cards/loading/` | The finished cards on the loading screen, without the rating numbers, one normal and one gold (last month's number one) per player. A player without one shows their normal small card |
| `js/tabs.js` | The four menu groups (Ranks, Match Day, Players, Knockout) and the switch under the title. Remembers the open page in the address bar (`…/#cards`), so Back goes to the page before |
| `js/layout.js` | The side menu (a bar along the bottom on phones) and the phone layout: every page's content zoomed back up to a readable size |
| `js/config.js` | Player names, inactive players, card and map files, game modes. **Edit this when someone joins** |
| `js/data.js` | Reads `current_stats.json`, `history/` and `data/rebuilt-days.json`. No page code |
| `js/ratings.js` | Card ratings, Match Day win chances (Model TR's own formula) and chemistry. No page code |
| `js/ui.js` | Small shared helpers: number formatting, colours, the pop-up box |

## Ranks

| File | What it does |
| --- | --- |
| `js/leaderboard.js` | Podium and tiles, daily arrows, the mode ratings and ± shown when you click an Elo |
| `js/locker.js` | The hand of cards at the top of Ranks (the Locker room) and on the Cards page |
| `js/cardNumbers.js` | The rating numbers on every small card (leaderboard, Cards hand, pickers, line-ups) |
| `js/cardHand.js` | How a hand of cards moves: drag, flick, settle on a card. A drag on the middle card tips that card |
| `js/cards3d.js` | The 3D look of the cards on the Cards page and in Head-to-Head: depth behind the frame, foil, tilt, the wings' glow (WebGL). Fetched when one of those pages opens; without it the flat cards show |
| `js/monthly.js` | Monthly rankings from May 2026. Also used for Captain's Cup seeding |
| `js/monthWinner.js` | Last month's number one, who wears the wings |
| `js/history.js` | History: days by week, every map, each player's Model TR calculation |
| `js/duoNetwork.js` | The duo network pop-up (the icon beside the Ranks title): data, sliders, side panel |
| `js/duoNetwork3d.js` | The 3D globe of the duo network, built when DUOS is pointed at or tapped |
| `js/duoPaths.js` | Works out where the globe's lines run, so that none of them pass through each other |
| `js/duoIce.js` | The ice: the graphics-card code that makes a colour creep along a line, or a line grow, with a ragged frosted edge |
| `js/duoStudio.js` | The black spheres, their rims and the metal tubes the lines join through, and the photo studio they reflect |
| `vendor/three-duo.min.js` | three.js cut down to the parts the globe uses. Not hand-written: don't edit |

## Players

| File | What it does |
| --- | --- |
| `js/playerCard.js` | The card pop-up: float, flip, intro video, mode circles |
| `js/cardTape.js` | The player's numbers beside the card pop-up |
| `js/modeModal.js` | The mode wheel that opens from a card's mode circle |
| `js/streaks.js` | Win streaks per mode (the fire on a card) |
| `js/headToHead.js` | Head-to-Head: the two cards with their record against each other between them, where each one wins, and a leaning bar per stat, one mode at a time |
| `js/headToHeadPicker.js` | Picking the two players from their cards ("fight night") |

## Match Day

| File | What it does |
| --- | --- |
| `js/matchSetup.js` | The Match Day page: tap players, auto or manual teams, Bo5 / Bo7 / Bo9 |
| `js/lineup.js` | The line-up pop-up: card deal, chemistry lines, each team's numbers; scales to fit the window |
| `js/lineupGame.js` | The cutscene before the line-up: the filmed intro, then 3D cards dealt onto the filmed table and the camera's climb into the line-up. Loaded and warmed up in the background from the first player picked, so the film starts straight away; the 3D rests while the film plays |
| `lineup_intro.mp4`, `lineup_intro_av1.mp4` | The cutscene's filmed intro (H.264 for every device; the smaller AV1 copy where the device decodes it in hardware) |
| `lineup_plate.webp`, `lineup_plate_clean.webp` | The intro's last frame in HD, and the same with the deck painted out, laid over the 3D table |
| `vendor/three-lineup.min.js` | three.js r187 cut down to the parts the cutscene uses. Not hand-written: don't edit |
| `js/maps.js` | Rolls the map set (no repeats in a Bo5; none within a mode in a Bo7 or Bo9) |

## Knockout (Captain's Cup)

| File | What it does |
| --- | --- |
| `js/knockout.js` | The Knockout tab: matches still to play, brackets, Seeds table (styles in `knockout.css`) |
| `js/knockoutRules.js` | Cup rules and bracket maths (tiers, seeding, 1.5x / 2x, +20). No page code |
| `js/knockoutData.js` | Reads `knockout/` |
| `js/knockoutPanels.js` | Switches between Bracket, Results, Seeds, Cards and Rules |
| `js/knockoutCardsView.js`, `js/knockoutCards.js` | The KO cards and their Cup-only stats |
| `js/knockoutRulesView.js` | The Rules section, written from the numbers in `knockoutRules.js` |
| `js/knockoutHistoryView.js` | The Results section: every Cup series of the month, with match ratings and the MVP |
| `js/knockoutMvp.js` | The carry and match rating behind the series MVP. No page code |

## Styles

They load in this order (see `index.html`); later files win.

| File | What it does |
| --- | --- |
| `style.css` | Base styles: page, cards, pop-ups, History, Monthly, Head-to-Head, Knockout. A contents note sits at the top |
| `matchSetup.css` | The Match Day page |
| `layout.css` | Side menu, bottom bar and the gold theme |
| `locker.css` | Ranks and Players page headers, card hands, the Black Ops One font |
| `sharedLook.css` | Gives Monthly, History, Head-to-Head and Match Day the leaderboard's look |
| `duoNetwork.css` | The duo network pop-up only |

## Data written by Export

Never edit these by hand: the next Export rewrites them.

- `current_stats.json`: every player's Elo, mode ratings, ± and lifetime stats.
- `history/index.json`: the list of days, `{ "days": [ { date, file, mapCount } ] }`.
- `history/YYYY-MM-DD.json`: each map of that day with every player's Elo change and the
  full Model TR calculation. Only opened when you click a day in History.
- `history/summary.json`: the same history without the calculations (about 30 times
  smaller). Most pages read this. If it is missing or older than `index.json`, the site
  reads the day files instead, so it can never show wrong numbers, only load slower.
  Rebuild it by hand with `python tools/build_history_summary.py`.
- `knockout/YYYY-MM.json` and `knockout/index.json`: Captain's Cup results. See
  `knockout/README.md`.
- `daily_stats/`, `previous_stats.json`: kept for the app; the site does not read them.

## Fixed data

- `data/rebuilt-days.json`: the 462 maps from 29 May to 19 Sep 2026, rebuilt from the stats
  snapshots, with Model TR Elo (no score margin) and each day's opening leaderboard. The
  site history starts on 20 Sep, so Monthly (May to September) and the Head-to-Head map wins
  against each other add these. It sits outside `history/`, so Export never touches it.

## Pictures, videos and tools

- `cards/web/`: the card pictures and intro videos the site loads (`N_mini.webp`,
  `N_thumb.webp`, `N_card.webp`, `N_intro.mp4`). `python tools/optimize_media.py` makes them.
- `cards/3d/`: the layers of each 3D card (`N_scene.webp` the background, `N_figure.webp`
  the player cut out, `N_depth.png` how far back each part is, `N_light.webp` which way it
  faces) and the empty frame. A player without them keeps their flat picture.
- `cards/`: the full-size originals (`N_back.png`, `N_back.webp`, `N_intro.mp4`) and the
  streak fire. Visitors never download the originals.
- `maps/`, `headers/`, `fonts/`, `knockout/hooded-warrior.webp`: map pictures, page header
  art, the font and the Knockout art.
- `wings.webp`, `card_wings.webp`, `wings_thumb.webp`, `gun.webp`, `target.svg`: the wings,
  the line-up pistol and the firing-range target. `wings.png` and `gun.png` are the
  originals the tools work from.
- `tools/optimize_media.py`: after adding or changing a card or intro, run it (needs
  Pillow and ffmpeg), then add the player to `js/config.js`.
- `tools/make_card_wings.py`: makes `card_wings.webp` from the card template's wings.

## Change log

- **28 Dec 2026, speed pass.** Nothing looks different; it all arrives sooner. The history is asked
  for at the very start, with the stats, so the loading screen knows the last series about a second
  sooner on a first visit. The gold dust starts forming about a third of a second sooner (it reads the
  screen in three frames instead of twenty-two). While the dust forms, the network is idle, so
  `js/warmUp.js` uses that time, and the first page after ENTER, to download the other pages' pictures:
  Match Day, Players, Head-to-Head and Knockout then open with everything already there. The Knockout
  month file is downloaded once instead of twice. The pictures in `cards/3d/`, `cards/loading/` and
  the crowns had about 5.7 KB of content-credential data (C2PA) each, 530 KB in all, which browsers never
  use: it is removed, and the pixels are exactly the same (the originals in `cards/` keep it). A
  picture made again with that data in it still works, only a little bigger.

- **27 Nov 2026, formatting pass.** Every tab and pop-up checked at six window sizes
  (phone, small phone, tablet, short laptop, laptop, 1920 wide). Phones now use the
  phone layout on every page (Ranks and Knockout text was about a third of normal size),
  with bigger buttons and menus, a phone-sized mode wheel, the line-up filling the
  screen and two Knock-out Cards per row. Tablet: the leaderboard, History tables and
  Head-to-Head fit without sideways scrolling, and Knockout brackets fold into two
  columns. Wide screens: pages stop at 1440px and sit in the middle. Mode circles that
  open the wheel show a pointer. Head-to-Head groups its rows (Record, Gunfights,
  Objective), shows Lifetime in two columns and rounds every average the same way.
- **27 Nov 2026.** Model TR goes live. Head-to-Head scores the maps the two
  played against each other (rebuilt maps included), Monthly goes back to May, and History shows the Model TR calculation in plain words.
  Tidy: `comparisons.js` → `headToHead.js`, `fightNight.js` → `headToHeadPicker.js`,
  `teams.js` → `lineup.js`, `duo-surround.css` → `duoNetwork.css`, `seamless.css` →
  `sharedLook.css`; about 130 lines of CSS for removed pages and the editor folders
  (`.idea/`, `SpinCard.iml`) removed. Every tab screenshotted before and after.
- **13 Nov 2026.** Removed the old card carousel, its click sound, about 235 unused CSS
  rules and unused pictures (all still in git history). `history/summary.json` is
  downloaded once per visit instead of twice, and the font is WOFF2.
