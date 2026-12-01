/* quoridor-core.js — shared Quoridor rules + AI (9x9)
 *
 * Works in the browser (window.Quoridor) and in Node (module.exports).
 * Used by the standalone game's "Play vs AI" mode and by the portfolio demo.
 *
 * Rules: each player has 10 walls. Walls are permanent and may never fully
 * trap either player. Player 0 starts at the top (goal = bottom row), player 1
 * starts at the bottom (goal = top row).
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.Quoridor = factory();
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  const N = 9;
  const WALLS_PER_PLAYER = 10;
  const GOAL_ROW = [N - 1, 0];
  const START = [
    { row: 0, col: Math.floor(N / 2) },
    { row: N - 1, col: Math.floor(N / 2) },
  ];
  const DIRS = [
    { dr: -1, dc: 0, name: 'up' },
    { dr: 1, dc: 0, name: 'down' },
    { dr: 0, dc: -1, name: 'left' },
    { dr: 0, dc: 1, name: 'right' },
  ];
  const PERP = {
    up: [{ dr: 0, dc: -1, name: 'left' }, { dr: 0, dc: 1, name: 'right' }],
    down: [{ dr: 0, dc: -1, name: 'left' }, { dr: 0, dc: 1, name: 'right' }],
    left: [{ dr: -1, dc: 0, name: 'up' }, { dr: 1, dc: 0, name: 'down' }],
    right: [{ dr: -1, dc: 0, name: 'up' }, { dr: 1, dc: 0, name: 'down' }],
  };

  const other = i => (i === 0 ? 1 : 0);
  const now = (typeof performance !== 'undefined' && performance.now)
    ? () => performance.now()
    : () => Date.now();

  function blocked(r, c, dir, walls) {
    for (let i = 0; i < walls.length; i++) {
      const w = walls[i];
      if (w.orientation === 'H') {
        if (dir === 'down' && r === w.row && (c === w.col || c === w.col + 1)) return true;
        if (dir === 'up' && r === w.row + 1 && (c === w.col || c === w.col + 1)) return true;
      } else {
        if (dir === 'right' && c === w.col && (r === w.row || r === w.row + 1)) return true;
        if (dir === 'left' && c === w.col + 1 && (r === w.row || r === w.row + 1)) return true;
      }
    }
    return false;
  }

  function bfsPath(sr, sc, goalRow, walls) {
    const seen = new Uint8Array(N * N);
    const parent = new Int16Array(N * N).fill(-1);
    const queue = new Int16Array(N * N);
    const start = sr * N + sc;
    let head = 0, tail = 0;
    let found = -1;

    queue[tail++] = start;
    seen[start] = 1;

    while (head < tail) {
      const cur = queue[head++];
      const r = (cur / N) | 0;
      const c = cur % N;
      if (r === goalRow) { found = cur; break; }

      for (let d = 0; d < DIRS.length; d++) {
        const dir = DIRS[d];
        const nr = r + dir.dr, nc = c + dir.dc;
        if (nr < 0 || nr >= N || nc < 0 || nc >= N) continue;
        const nk = nr * N + nc;
        if (seen[nk]) continue;
        if (blocked(r, c, dir.name, walls)) continue;
        seen[nk] = 1;
        parent[nk] = cur;
        queue[tail++] = nk;
      }
    }

    if (found < 0) return null;
    const path = [];
    for (let cur = found; cur !== -1; cur = parent[cur]) {
      path.push({ row: (cur / N) | 0, col: cur % N });
      if (cur === start) break;
    }
    path.reverse();
    return path;
  }

  function bfsDistance(sr, sc, goalRow, walls) {
    const path = bfsPath(sr, sc, goalRow, walls);
    return path ? path.length - 1 : Infinity;
  }

  function wallConflict(walls, row, col, ori) {
    for (let i = 0; i < walls.length; i++) {
      const w = walls[i];
      if (w.orientation === ori) {
        if (ori === 'H' && w.row === row && Math.abs(w.col - col) <= 1) return true;
        if (ori === 'V' && w.col === col && Math.abs(w.row - row) <= 1) return true;
      } else if (w.row === row && w.col === col) {
        return true;
      }
    }
    return false;
  }

  function wallIssue(players, walls, row, col, ori) {
    if (!Number.isInteger(row) || !Number.isInteger(col) ||
        row < 0 || row > N - 2 || col < 0 || col > N - 2) {
      return 'Wall out of bounds.';
    }
    if (wallConflict(walls, row, col, ori)) return 'Wall overlaps another.';

    const hypo = walls.concat([{ row, col, orientation: ori }]);
    if (!bfsPath(players[0].row, players[0].col, GOAL_ROW[0], hypo)) return 'Wall traps P1.';
    if (!bfsPath(players[1].row, players[1].col, GOAL_ROW[1], hypo)) return 'Wall traps P2.';
    return null;
  }

  class Game {
    constructor(opts) {
      opts = opts || {};
      this.boardSize = N;
      this.wallsPerPlayer = opts.wallsPerPlayer == null ? WALLS_PER_PLAYER : opts.wallsPerPlayer;
      this.players = [
        { index: 0, row: START[0].row, col: START[0].col },
        { index: 1, row: START[1].row, col: START[1].col },
      ];
      this.walls = [];
      this.wallsLeft = [this.wallsPerPlayer, this.wallsPerPlayer];
      this.currentTurn = 0;
      this.gameStatus = 'ongoing';
      this.winner = null;
    }

    clone() {
      const g = new Game({ wallsPerPlayer: this.wallsPerPlayer });
      g.players = this.players.map(p => ({ index: p.index, row: p.row, col: p.col }));
      g.walls = this.walls.map(w => ({
        row: w.row, col: w.col, orientation: w.orientation, owner: w.owner,
      }));
      g.wallsLeft = this.wallsLeft.slice();
      g.currentTurn = this.currentTurn;
      g.gameStatus = this.gameStatus;
      g.winner = this.winner;
      return g;
    }

    goalRow(playerIndex) {
      return GOAL_ROW[playerIndex];
    }

    legalMoves(playerIndex) {
      const i = playerIndex == null ? this.currentTurn : playerIndex;
      const me = this.players[i];
      const opp = this.players[other(i)];
      const out = [];

      for (let d = 0; d < DIRS.length; d++) {
        const dir = DIRS[d];
        const nr = me.row + dir.dr, nc = me.col + dir.dc;
        if (nr < 0 || nr >= N || nc < 0 || nc >= N) continue;
        if (blocked(me.row, me.col, dir.name, this.walls)) continue;

        if (nr === opp.row && nc === opp.col) {
          const jr = nr + dir.dr, jc = nc + dir.dc;
          const canStraight = jr >= 0 && jr < N && jc >= 0 && jc < N &&
            !blocked(nr, nc, dir.name, this.walls);
          if (canStraight) {
            out.push({ row: jr, col: jc });
          } else {
            const perps = PERP[dir.name];
            for (let p = 0; p < perps.length; p++) {
              const pd = perps[p];
              const tr = opp.row + pd.dr, tc = opp.col + pd.dc;
              if (tr < 0 || tr >= N || tc < 0 || tc >= N) continue;
              if (blocked(opp.row, opp.col, pd.name, this.walls)) continue;
              out.push({ row: tr, col: tc });
            }
          }
        } else {
          out.push({ row: nr, col: nc });
        }
      }

      return out;
    }

    wallError(playerIndex, row, col, ori) {
      if (this.gameStatus !== 'ongoing') return 'Game over.';
      if (playerIndex !== this.currentTurn) return 'Not your turn.';
      if (this.wallsLeft[playerIndex] <= 0) return 'No walls left.';
      ori = String(ori).toUpperCase();
      if (ori !== 'H' && ori !== 'V') return 'Bad orientation.';
      return wallIssue(this.players, this.walls, row, col, ori);
    }

    movePlayer(playerIndex, row, col) {
      if (this.gameStatus !== 'ongoing') return { error: 'Game over.' };
      if (playerIndex !== this.currentTurn) return { error: 'Not your turn.' };

      const legal = this.legalMoves(playerIndex);
      let ok = false;
      for (let i = 0; i < legal.length; i++) {
        if (legal[i].row === row && legal[i].col === col) { ok = true; break; }
      }
      if (!ok) return { error: 'Illegal move.' };

      this.players[playerIndex].row = row;
      this.players[playerIndex].col = col;
      this.currentTurn = other(playerIndex);

      if (row === GOAL_ROW[playerIndex]) {
        this.gameStatus = 'finished';
        this.winner = playerIndex;
      }
      return { ok: true, winner: this.winner };
    }

    placeWall(playerIndex, row, col, ori) {
      const err = this.wallError(playerIndex, row, col, ori);
      if (err) return { error: err };

      ori = String(ori).toUpperCase();
      this.walls.push({ row, col, orientation: ori, owner: playerIndex });
      this.wallsLeft[playerIndex]--;
      this.currentTurn = other(playerIndex);
      return { ok: true };
    }

    distance(playerIndex, walls) {
      return bfsDistance(
        this.players[playerIndex].row,
        this.players[playerIndex].col,
        GOAL_ROW[playerIndex],
        walls || this.walls
      );
    }

    path(playerIndex, walls) {
      return bfsPath(
        this.players[playerIndex].row,
        this.players[playerIndex].col,
        GOAL_ROW[playerIndex],
        walls || this.walls
      );
    }

    getState() {
      return {
        boardSize: N,
        players: this.players.map(p => ({ index: p.index, row: p.row, col: p.col })),
        currentTurn: this.currentTurn,
        walls: this.walls.map(w => ({
          row: w.row, col: w.col, orientation: w.orientation, owner: w.owner,
        })),
        wallsLeft: this.wallsLeft.slice(),
        validMoves: this.legalMoves(this.currentTurn),
        gameStatus: this.gameStatus,
        winner: this.winner,
      };
    }
  }

  /* ── AI ─────────────────────────────────────────────────────────────────── */

  const WIN = 1e9;
  const CONFIG = {
    easy:   { depth: 1, wallLimit: 3,  timeMs: 60,  noise: 130, topK: 3, randomMove: 0.18 },
    normal: { depth: 2, wallLimit: 6,  timeMs: 240, noise: 18,  topK: 1, randomMove: 0.03 },
    hard:   { depth: 3, wallLimit: 10, timeMs: 650, noise: 0,   topK: 1, randomMove: 0 },
  };

  function applyAction(game, action) {
    if (action.type === 'move') {
      return game.movePlayer(game.currentTurn, action.row, action.col);
    }
    return game.placeWall(game.currentTurn, action.row, action.col, action.orientation);
  }

  function wallCandidates(game, limit) {
    const me = game.currentTurn;
    const opp = other(me);
    const oppPath = game.path(opp);
    if (!oppPath) return [];

    const myDist0 = game.distance(me);
    const oppDist0 = game.distance(opp);
    const seen = new Set();
    const cands = [];

    for (let i = 0; i < oppPath.length; i++) {
      const cell = oppPath[i];
      for (let oi = 0; oi < 2; oi++) {
        const ori = oi === 0 ? 'H' : 'V';
        const rows = [cell.row - 1, cell.row];
        const cols = [cell.col - 1, cell.col];
        for (let ri = 0; ri < 2; ri++) {
          const r = rows[ri];
          if (r < 0 || r > N - 2) continue;
          for (let ci = 0; ci < 2; ci++) {
            const c = cols[ci];
            if (c < 0 || c > N - 2) continue;
            const k = r + ',' + c + ori;
            if (seen.has(k)) continue;
            seen.add(k);

            if (wallIssue(game.players, game.walls, r, c, ori)) continue;
            const hypo = game.walls.concat([{ row: r, col: c, orientation: ori }]);
            const oppDist = bfsDistance(
              game.players[opp].row, game.players[opp].col, GOAL_ROW[opp], hypo
            );
            if (!isFinite(oppDist)) continue;
            const myDist = bfsDistance(
              game.players[me].row, game.players[me].col, GOAL_ROW[me], hypo
            );
            if (!isFinite(myDist)) continue;

            const gain = oppDist - oppDist0;
            const cost = myDist - myDist0;
            if (gain <= 0 && cost >= 0) continue;

            const score = gain * 10 - cost * 9 + (ori === 'H' ? 0.1 : 0);
            cands.push({
              type: 'wall', row: r, col: c, orientation: ori, score,
            });
          }
        }
      }
    }

    cands.sort((a, b) => b.score - a.score);
    return cands.slice(0, limit);
  }

  function generateActions(game, wallLimit) {
    const me = game.currentTurn;
    const moves = game.legalMoves(me);
    const actions = [];

    for (let i = 0; i < moves.length; i++) {
      const m = moves[i];
      actions.push({ type: 'move', row: m.row, col: m.col, score: 0 });
    }

    // Winning move first.
    for (let i = 0; i < actions.length; i++) {
      if (actions[i].type === 'move' && actions[i].row === GOAL_ROW[me]) {
        const win = actions.splice(i, 1)[0];
        actions.unshift(win);
        break;
      }
    }

    if (game.wallsLeft[me] > 0 && wallLimit > 0) {
      const walls = wallCandidates(game, wallLimit);
      for (let i = 0; i < walls.length; i++) actions.push(walls[i]);
    }
    return actions;
  }

  function evaluate(game, aiIndex) {
    if (game.gameStatus === 'finished') {
      return game.winner === aiIndex ? WIN : -WIN;
    }
    const opp = other(aiIndex);
    const myDist = game.distance(aiIndex);
    const oppDist = game.distance(opp);
    if (!isFinite(myDist)) return -WIN / 2;
    if (!isFinite(oppDist)) return WIN / 2;

    let score = (oppDist - myDist) * 100;
    score += (game.wallsLeft[aiIndex] - game.wallsLeft[opp]) * 3;
    score += (N - 1 - myDist) * 1.5;
    score += game.legalMoves(aiIndex).length * 0.5;
    return score;
  }

  function search(game, aiIndex, depth, alpha, beta, deadline, cfg) {
    if (game.gameStatus === 'finished') {
      return game.winner === aiIndex ? WIN : -WIN;
    }
    if (depth <= 0 || now() >= deadline) return evaluate(game, aiIndex);

    const actions = generateActions(game, cfg.wallLimit);
    if (!actions.length) return evaluate(game, aiIndex);

    const maximizing = game.currentTurn === aiIndex;
    let best = maximizing ? -Infinity : Infinity;

    for (let i = 0; i < actions.length; i++) {
      const child = game.clone();
      applyAction(child, actions[i]);
      const score = search(child, aiIndex, depth - 1, alpha, beta, deadline, cfg);

      if (maximizing) {
        if (score > best) best = score;
        if (best > alpha) alpha = best;
      } else {
        if (score < best) best = score;
        if (best < beta) beta = best;
      }
      if (alpha >= beta) break;
      if (now() >= deadline) break;
    }
    return best;
  }

  function chooseAction(game, difficulty) {
    if (!game || game.gameStatus !== 'ongoing') return null;
    const cfg = CONFIG[difficulty] || CONFIG.normal;
    const aiIndex = game.currentTurn;
    const actions = generateActions(game, cfg.wallLimit);
    if (!actions.length) return null;

    // Always take an immediate win.
    for (let i = 0; i < actions.length; i++) {
      if (actions[i].type === 'move' && actions[i].row === GOAL_ROW[aiIndex]) {
        return actions[i];
      }
    }

    const deadline = now() + cfg.timeMs;
    const scored = [];
    let best = actions[0];
    let bestScore = -Infinity;

    for (let i = 0; i < actions.length; i++) {
      const child = game.clone();
      applyAction(child, actions[i]);
      let score;
      if (child.gameStatus === 'finished') {
        score = child.winner === aiIndex ? WIN : -WIN;
      } else {
        score = search(child, aiIndex, cfg.depth - 1, -Infinity, Infinity, deadline, cfg);
      }
      if (cfg.noise) score += (Math.random() * 2 - 1) * cfg.noise;

      scored.push({ action: actions[i], score });
      if (score > bestScore) {
        bestScore = score;
        best = actions[i];
      }
      if (now() >= deadline) break;
    }

    if (cfg.randomMove && Math.random() < cfg.randomMove) {
      const moves = actions.filter(a => a.type === 'move');
      if (moves.length) return moves[(Math.random() * moves.length) | 0];
    }

    if (cfg.topK > 1 && scored.length > 1) {
      scored.sort((a, b) => b.score - a.score);
      const top = scored.slice(0, cfg.topK);
      const weights = top.map((_, i) => Math.pow(0.55, i));
      let total = 0;
      for (let i = 0; i < weights.length; i++) total += weights[i];
      let roll = Math.random() * total;
      for (let i = 0; i < top.length; i++) {
        roll -= weights[i];
        if (roll <= 0) return top[i].action;
      }
      return top[0].action;
    }

    return best;
  }

  return {
    Game,
    AI: { chooseAction },
    N,
    WALLS_PER_PLAYER,
    GOAL_ROW,
  };
});
