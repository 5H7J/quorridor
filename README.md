# ⬛ Quoridor Multiplayer

A real-time 1v1 browser strategy game built with Node.js, Express, and Socket.io.

## How to Run

### Prerequisites
- [Node.js](https://nodejs.org/) v16 or higher

### Install & Start

```bash
npm install
node server.js
```

Then open **two browser tabs** (or two different browsers) at:

```
http://localhost:3000
```

Click **Find a Game** in both tabs — they'll be matched together automatically.

---

## Game Rules

| Rule | Detail |
|------|--------|
| Board | 10×10 grid |
| Player 1 | Starts top-left (0,0), goal: reach row 9 |
| Player 2 | Starts bottom-right (9,9), goal: reach row 0 |
| Each turn | Move pawn **OR** place a wall |
| Walls | Block movement between 2 adjacent cells; last **3 turns** then disappear |
| Jump | If opponent is adjacent, you can jump over them (or diagonally if blocked) |
| Win | First to reach the opponent's starting row wins |
| Wall rule | Cannot place a wall that fully blocks all paths for either player (BFS validated server-side) |

---

## Controls

| Action | How |
|--------|-----|
| Switch to Move mode | Click **Move Pawn** button or press `M` |
| Switch to Wall mode | Click **Place Wall** button or press `W` |
| Move pawn | Click a highlighted (blue) cell, or use **Arrow Keys** |
| Place wall | In wall mode, hover over the gap between cells and click |
| Toggle wall orientation | Click **Horizontal / Vertical** or press `H` / `V` |

---

## Project Structure

```
quoridor-multiplayer/
├── server.js           # Express + Socket.io server
├── package.json
├── game/
│   └── GameEngine.js   # Authoritative game logic (BFS, wall validation, moves)
└── public/
    ├── index.html
    ├── css/
    │   └── style.css
    └── js/
        └── game.js     # Canvas rendering + Socket.io client
```

---

## Socket Events

| Event | Direction | Description |
|-------|-----------|-------------|
| `joinGame` | client → server | Request to join a game |
| `waiting` | server → client | Placed in queue, waiting for opponent |
| `startGame` | server → client | Game found, includes playerIndex + initial state |
| `playerMove` | client → server | `{ direction: 'up'|'down'|'left'|'right' }` |
| `placeWall` | client → server | `{ row, col, orientation: 'H'|'V' }` |
| `updateGameState` | server → both | Full game state after every action |
| `gameOver` | server → both | `{ winner: 0|1 }` |
| `moveError` | server → client | Invalid move message |
| `wallError` | server → client | Invalid wall placement message |
| `opponentDisconnected` | server → client | Opponent left the game |
| `disconnect` | built-in | Cleanup on socket close |
