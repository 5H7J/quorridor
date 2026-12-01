# Quoridor

A real-time 1v1 Quoridor game that runs in the browser. Nine rows, ten walls, no shortcuts.

![Quoridor landing page](docs/screenshots/landing.png)

## Features

- **Online multiplayer** — get matched with another player over Socket.IO. No account needed.
- **Play vs AI** — three difficulties (easy, normal, hard) with a local minimax engine.
- **Full Quoridor rules** — ten walls each, permanent walls, jump/diagonal jump moves, and a BFS check so nobody can ever be fully trapped.
- **Player handles** — pick a name once; it is remembered and shown to your opponent.
- **Designed for the browser** — responsive layout, keyboard controls, and a single warm/flat design system.

![Quoridor live match](docs/screenshots/game.png)

## Run locally

```bash
npm install
npm start
```

Then open [http://localhost:3000](http://localhost:3000). To use a different port:

```bash
# PowerShell
$env:PORT=3001; node server.js

# bash
PORT=3001 node server.js
```

## How to play

- Click your pawn, then click one of the highlighted squares to move.
- Click the gap between two squares to drop a wall. Press `R` (or `H` / `V`) to flip the wall orientation.
- Arrow keys move your pawn instantly.
- Reach the far row before your opponent. Walls are permanent and can never fully block a player.
- You can jump over the opponent when they are adjacent — if there is room to land.

## Project layout

| Path | Purpose |
| --- | --- |
| `server.js` | Express static server, Socket.IO matchmaking and game rooms |
| `game/GameEngine.js` | Server-side rules and room state |
| `public/index.html` | Landing, match setup and game screen |
| `public/css/style.css` | Shared design system (warm near-black, thin borders, orange accent) |
| `public/js/game.js` | Canvas board, input, AI mode and online client |
| `public/js/quoridor-core.js` | Shared rules + AI (used by the client and tests) |
| `public/fonts/` | Self-hosted Outfit variable font |
| `public/assets/mark.svg` | Logo mark |
| `test/core.test.js` | Rules and AI tests |

## Tests

```bash
npm test
```

## Tech

Vanilla HTML/CSS/JavaScript, Canvas for the board, Node.js + Express + Socket.IO, and the Outfit typeface. No build step.
