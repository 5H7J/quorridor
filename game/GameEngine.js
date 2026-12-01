'use strict';

/**
 * GameEngine — 9×9 Quoridor
 *
 * Player 0 starts top-middle  (0,4), goal = reach row 8 (any col)
 * Player 1 starts bot-middle  (8,4), goal = reach row 0 (any col)
 *
 * Walls are permanent. BFS guarantees neither player is ever fully blocked.
 */

const N = 9;
const WALLS_PER_PLAYER = 10;

class GameEngine {
  constructor(roomId, p0id, p1id, p0name, p1name) {
    this.roomId      = roomId;
    this.boardSize   = N;
    this.gameStatus  = 'ongoing';
    this.winner      = null;
    this.currentTurn = 0;
    this.walls       = [];
    this.wallsLeft   = [WALLS_PER_PLAYER, WALLS_PER_PLAYER];
    this.names       = [p0name || 'guest_1', p1name || 'guest_2'];

    const mid = Math.floor(N / 2); // = 4 for N=9
    this.players = [
      { id: p0id, row: 0,   col: mid, index: 0 },
      { id: p1id, row: N-1, col: mid, index: 1 },
    ];
  }

  _idx(id)  { return this.players.findIndex(p => p.id === id); }
  _opp(i)   { return i === 0 ? 1 : 0; }

  /* Is the step from (r,c) in `dir` blocked? */
  _blocked(r, c, dir, wl) {
    const walls = wl !== undefined ? wl : this.walls;
    for (const w of walls) {
      if (w.orientation === 'H') {
        if (dir === 'down' && r === w.row     && (c === w.col || c === w.col+1)) return true;
        if (dir === 'up'   && r === w.row+1   && (c === w.col || c === w.col+1)) return true;
      } else {
        if (dir === 'right' && c === w.col    && (r === w.row || r === w.row+1)) return true;
        if (dir === 'left'  && c === w.col+1  && (r === w.row || r === w.row+1)) return true;
      }
    }
    return false;
  }

  /* BFS reachability check */
  _bfs(sr, sc, goalSet, wl) {
    const vis = new Set([`${sr},${sc}`]);
    const q   = [[sr, sc]];
    const D   = [[-1,0,'up'],[1,0,'down'],[0,-1,'left'],[0,1,'right']];
    while (q.length) {
      const [r, c] = q.shift();
      if (goalSet.has(`${r},${c}`)) return true;
      for (const [dr, dc, dir] of D) {
        const nr = r+dr, nc = c+dc;
        if (nr<0||nr>=N||nc<0||nc>=N) continue;
        if (vis.has(`${nr},${nc}`)) continue;
        if (this._blocked(r, c, dir, wl)) continue;
        vis.add(`${nr},${nc}`);
        q.push([nr, nc]);
      }
    }
    return false;
  }

  /* Goal row for each player */
  _goalSet(pi) {
    const row = pi === 0 ? N-1 : 0;
    const s = new Set();
    for (let c = 0; c < N; c++) s.add(`${row},${c}`);
    return s;
  }

  /* All legal moves for player pi */
  _moves(pi) {
    const me  = this.players[pi];
    const opp = this.players[this._opp(pi)];
    const out = [];
    const D   = [[-1,0,'up'],[1,0,'down'],[0,-1,'left'],[0,1,'right']];

    for (const [dr, dc, dir] of D) {
      const nr = me.row+dr, nc = me.col+dc;
      if (nr<0||nr>=N||nc<0||nc>=N) continue;
      if (this._blocked(me.row, me.col, dir)) continue;

      if (nr === opp.row && nc === opp.col) {
        /* opponent is on the adjacent cell — jump logic */
        const jr = nr+dr, jc = nc+dc;
        const canStraight = jr>=0&&jr<N&&jc>=0&&jc<N && !this._blocked(nr,nc,dir);
        if (canStraight) {
          out.push({ row: jr, col: jc });
        } else {
          /* diagonal jumps */
          const perps = (dir==='up'||dir==='down')
            ? [[0,-1,'left'],[0,1,'right']]
            : [[-1,0,'up'],[1,0,'down']];
          for (const [pr, pc, pd] of perps) {
            const tr = opp.row+pr, tc = opp.col+pc;
            if (tr<0||tr>=N||tc<0||tc>=N) continue;
            if (this._blocked(opp.row, opp.col, pd)) continue;
            out.push({ row: tr, col: tc });
          }
        }
      } else {
        out.push({ row: nr, col: nc });
      }
    }
    return out;
  }

  /* Validate a wall placement — returns error string or null */
  _wallOk(row, col, ori) {
    if (row<0||row>N-2||col<0||col>N-2) return 'Wall out of bounds.';
    for (const w of this.walls) {
      if (w.orientation === ori) {
        if (ori==='H' && w.row===row && Math.abs(w.col-col)<=1) return 'Wall overlaps another.';
        if (ori==='V' && w.col===col && Math.abs(w.row-row)<=1) return 'Wall overlaps another.';
      } else {
        if (w.row===row && w.col===col) return 'Walls cross at same point.';
      }
    }
    const hypo = [...this.walls, { row, col, orientation: ori }];
    if (!this._bfs(this.players[0].row, this.players[0].col, this._goalSet(0), hypo)) return 'Wall traps P1.';
    if (!this._bfs(this.players[1].row, this.players[1].col, this._goalSet(1), hypo)) return 'Wall traps P2.';
    return null;
  }

  /* ── Public API ─────────────────────────────────────────────────────────── */

  movePlayer(socketId, targetRow, targetCol) {
    if (this.gameStatus !== 'ongoing') return { error: 'Game over.' };
    const i = this._idx(socketId);
    if (i === -1)               return { error: 'Unknown player.' };
    if (i !== this.currentTurn) return { error: 'Not your turn.' };

    const legal = this._moves(i);
    if (!legal.some(m => m.row===targetRow && m.col===targetCol))
      return { error: 'Illegal move.' };

    this.players[i].row = targetRow;
    this.players[i].col = targetCol;
    this.currentTurn = this._opp(i);

    if (this._goalSet(i).has(`${targetRow},${targetCol}`)) {
      this.gameStatus = 'finished';
      this.winner = i;
    }
    return { ok: true };
  }

  placeWall(socketId, row, col, orientation) {
    if (this.gameStatus !== 'ongoing') return { error: 'Game over.' };
    const i = this._idx(socketId);
    if (i === -1)               return { error: 'Unknown player.' };
    if (i !== this.currentTurn) return { error: 'Not your turn.' };
    if (this.wallsLeft[i] <= 0) return { error: 'No walls left.' };

    orientation = String(orientation).toUpperCase();
    if (orientation !== 'H' && orientation !== 'V') return { error: 'Bad orientation.' };

    const err = this._wallOk(row, col, orientation);
    if (err) return { error: err };

    this.walls.push({ row, col, orientation, owner: i });
    this.wallsLeft[i]--;
    this.currentTurn = this._opp(i);
    return { ok: true };
  }

  getState() {
    return {
      boardSize:   N,
      players:     this.players.map(p => ({ id:p.id, row:p.row, col:p.col, index:p.index })),
      names:       this.names.slice(),
      currentTurn: this.currentTurn,
      walls:       this.walls.map(w => ({ row:w.row, col:w.col, orientation:w.orientation, owner:w.owner })),
      wallsLeft:   this.wallsLeft.slice(),
      validMoves:  this._moves(this.currentTurn),
      gameStatus:  this.gameStatus,
      winner:      this.winner,
    };
  }
}

module.exports = GameEngine;
