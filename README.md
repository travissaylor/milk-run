# Milk Run

**[Play Milk Run](https://travissaylor.github.io/milk-run/)**

Milk Run is a cozy railway game for the browser, made for phones first. You start with two villages, one small engine, and a can of milk that has to arrive fresh. Places grow because of what you bring them, and every new line changes the puzzle.

<p>
  <img src="docs/valley.jpg" width="24%" alt="A busy valley in summer, with three stations, a river, and trains on double track">
  <img src="docs/track.jpg" width="24%" alt="A planned line over the river, with its price, its length, and its steep parts marked">
  <img src="docs/train.jpg" width="24%" alt="The panel for a new train, with three engines and the wagons to choose from">
  <img src="docs/winter.jpg" width="24%" alt="The same valley on a winter night, with lit windows and snow on the track">
</p>

![The valley with the phone held sideways](docs/wide.jpg)

The game is free. It has no ads, accounts, or purchases, and nothing in it waits for real time to pass.

## How to play

1. Tap **Track**, then drag a finger from one place to another. The game shows the price, the length, and the steep parts.
2. Tap **Build**, then **Run a train here**. Pick an engine and wagons, and tap **Buy this train**.
3. Tap a place to see what it makes, what it buys, and what it needs to grow.
4. Follow the three goals at the top of the screen. The first is for now, the second is for later, and the third is the big one you save for.

A few things help once the railway gets busy:

- **More trains are rarely the answer.** When trains wait, try a second track, a spare platform, a flatter route, or a line with fewer stops.
- **Overview** colors the track red where trains wait the most. It also lists what needs you.
- Milk, fruit, and bread lose value on the way. A faster engine or a shorter trip earns more.
- Everything works while the game is paused, including building.
- You can undo a building mistake for its full price.

The first valley has five stages and takes five to six hours. After that, the line goes through the mountain into new lands, without end. Each land has its own goods and its own trouble, and all of them join the railway you already have.

### On a laptop

Drag to move the view, and use the wheel to zoom. Point at a train, a place, or a piece of track to see what it is doing.

| Key | What it does |
| --- | --- |
| Space | Pause or go on |
| 1, 2, 3 | Set the speed |
| T, L, J, O, B | Open Track, Lines, Jobs, Overview, or the Book |
| Z | Undo |
| Arrow keys, + and - | Move and zoom the view |
| Esc | Close what is open |

## Add it to your home screen

On the home screen, the game fills the whole display. It works without a connection after the first visit.

- **iPhone or iPad:** Open the game in Safari. Tap **Share**, then **Add to Home Screen**.
- **Android:** Open the game in Chrome. Open the menu, then tap **Add to Home screen**.

On an iPhone, the home screen game and Safari keep separate saves. To move a railway from one to the other, open the settings, tap **Export**, and then tap **Import** in the other one. The railway that was there before is kept, and **Bring it back** in the settings returns it.

## Run it locally

You need Node.js. The project is built and tested with version 26.

```sh
npm install
npm run dev
```

Then open <http://127.0.0.1:5230/milk-run/>.

| Command | What it does |
| --- | --- |
| `npm run build` | Checks the types and builds the site into `dist` |
| `npm test` | Tests the rules, thousands of random track networks, saves, and simulated players |
| `npm run play` | Plays the built game in Chromium, WebKit, and Firefox with real touches and a mouse. Run `npx playwright install chromium webkit firefox` once before it |
| `npm run bots -- sensible 6 1` | Lets a computer player play for six hours with seed 1. The other players are `careless`, `expert`, and `repeater` |

The rules live in `src/sim` and know nothing about the screen. `src/render` draws the world, and `src/ui` holds the panels. The design is in [BRIEF.md](BRIEF.md), and [CREDITS.md](CREDITS.md) lists where everything comes from.
