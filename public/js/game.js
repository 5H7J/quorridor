/* game.js — Quoridor client
 *
 * HOW TO PLAY
 *   1. Click YOUR pawn  →  blue dots show valid moves
 *   2. Click a blue dot →  pawn moves there
 *   3. Hover a gap between cells → wall preview (green=ok, red=blocked)
 *   4. Click the gap   →  wall placed
 *   5. Press R to flip wall orientation  |  Arrow keys to move instantly
 */

// ── constants ─────────────────────────────────────────────────────────────────
const N        = 9;
const CELL     = 62;
const GAP      = 8;
const PAD      = 30;
const STEP     = CELL + GAP;
const BOARD_PX = PAD * 2 + N * CELL + (N - 1) * GAP;
const SNAP     = 14;   // px tolerance for gap hit-detection

// ── colours ───────────────────────────────────────────────────────────────────
const BG_DARK   = '#1a1a2e';
const CELL_A    = '#252548';
const CELL_B    = '#1e1e3c';
const GOAL0     = 'rgba(245,197,24,0.18)';   // P0 goal row (bottom)
const GOAL1     = 'rgba(83,216,251,0.18)';   // P1 goal row (top)
const SEL_BG    = 'rgba(255,220,50,0.38)';
const MOVE_FILL = 'rgba(83,216,251,0.20)';
const MOVE_RING = '#53d8fb';
const COL_P0    = '#f5c518';
const COL_P1    = '#53d8fb';
const COL_WALL  = '#e94560';
const COL_OK    = '#4ade80';
const COL_BAD   = '#f87171';

// ── DOM ───────────────────────────────────────────────────────────────────────
const $lobby    = document.getElementById('lobby');
const $game     = document.getElementById('gameScreen');
const $joinBtn  = document.getElementById('joinBtn');
const $aiBtn    = document.getElementById('aiBtn');
const $aiDiff   = document.getElementById('aiDifficulty');
const $lobbyMsg = document.getElementById('lobbyStatus');
const $canvas   = document.getElementById('gameCanvas');
const $ctx      = $canvas.getContext('2d');
const $turn     = document.getElementById('turnIndicator');
const $horizBtn = document.getElementById('horizBtn');
const $vertBtn  = document.getElementById('vertBtn');
const $wallList = document.getElementById('wallList');
const $wallCounts = document.getElementById('wallCounts');
const $msgBox   = document.getElementById('messageBox');
const $overlay  = document.getElementById('overlay');
const $ovTitle  = document.getElementById('overlayTitle');
const $ovMsg    = document.getElementById('overlayMsg');
const $ovBtn    = document.getElementById('overlayBtn');
const $ovLobbyBtn = document.getElementById('overlayLobbyBtn');
const $p0Label  = document.getElementById('p0Label');
const $p1Label  = document.getElementById('p1Label');

// hide legacy elements
['moveModeBtn','wallModeBtn','moveHint'].forEach(id => {
  const el = document.getElementById(id);
  if (el) el.style.display = 'none';
});
const $wallOpts = document.getElementById('wallOptions');
if ($wallOpts) $wallOpts.classList.remove('hidden');

// ── canvas size ───────────────────────────────────────────────────────────────
$canvas.width  = BOARD_PX;
$canvas.height = BOARD_PX;

// ── state ─────────────────────────────────────────────────────────────────────
let socket;
let myIndex      = null;
let gs           = null;    // gameState from server (or local AI game)
let wallOrient   = 'H';
let pawnSel      = false;   // pawn selected?
let wallPreview  = null;    // { row, col, orientation } | null
let mode         = 'online'; // 'online' | 'ai'
let aiGame       = null;
let aiThinking   = false;
let aiTimer      = null;
let aiDifficulty = 'normal';
const AI_INDEX   = 1;

// ── coordinate helpers ────────────────────────────────────────────────────────

function cellXY(r, c) {
  return { x: PAD + c * STEP, y: PAD + r * STEP };
}

/**
 * Returns { kind:'cell', row, col } | { kind:'gap' } | null
 * A pixel is 'cell' only if it falls strictly inside the CELL×CELL square.
 */
function hitTest(px, py) {
  const ox = px - PAD, oy = py - PAD;
  if (ox < 0 || oy < 0) return null;
  const col = Math.floor(ox / STEP);
  const row = Math.floor(oy / STEP);
  if (col >= N || row >= N) return null;
  const lx = ox - col * STEP;
  const ly = oy - row * STEP;
  if (lx < CELL && ly < CELL) return { kind: 'cell', row, col };
  return { kind: 'gap' };
}

/**
 * Returns wall anchor { row, col } or null.
 * H wall: gap below row `row`, spans cols col & col+1
 * V wall: gap right of col `col`, spans rows row & row+1
 */
function wallAnchor(px, py, ori) {
  const ox = px - PAD, oy = py - PAD;
  if (ox < 0 || oy < 0) return null;

  if (ori === 'H') {
    for (let r = 0; r < N - 1; r++) {
      const top = r * STEP + CELL, bot = top + GAP;
      if (oy < top - SNAP || oy > bot + SNAP) continue;
      const col = Math.floor(ox / STEP);
      if (col < 0 || col > N - 2) return null;
      return { row: r, col };
    }
  } else {
    for (let c = 0; c < N - 1; c++) {
      const lft = c * STEP + CELL, rgt = lft + GAP;
      if (ox < lft - SNAP || ox > rgt + SNAP) continue;
      const row = Math.floor(oy / STEP);
      if (row < 0 || row > N - 2) return null;
      return { row, col: c };
    }
  }
  return null;
}

// ── drawing ───────────────────────────────────────────────────────────────────

function drawBoard() {
  $ctx.clearRect(0, 0, BOARD_PX, BOARD_PX);
  $ctx.fillStyle = BG_DARK;
  $ctx.fillRect(0, 0, BOARD_PX, BOARD_PX);

  // goal row tints
  for (let c = 0; c < N; c++) {
    const { x: x0, y: y0 } = cellXY(N-1, c);
    $ctx.fillStyle = GOAL0;
    $ctx.fillRect(x0, y0, CELL, CELL);
    const { x: x1, y: y1 } = cellXY(0, c);
    $ctx.fillStyle = GOAL1;
    $ctx.fillRect(x1, y1, CELL, CELL);
  }

  // cells
  for (let r = 0; r < N; r++) {
    for (let c = 0; c < N; c++) {
      const { x, y } = cellXY(r, c);
      $ctx.fillStyle = (r + c) % 2 === 0 ? CELL_A : CELL_B;
      $ctx.fillRect(x, y, CELL, CELL);
    }
  }
}

function drawSelectionAndMoves() {
  if (!pawnSel || !gs || myIndex === null) return;

  // highlight selected pawn cell
  const me = gs.players[myIndex];
  const { x: sx, y: sy } = cellXY(me.row, me.col);
  $ctx.fillStyle = SEL_BG;
  $ctx.fillRect(sx, sy, CELL, CELL);

  // highlight valid move cells
  for (const mv of (gs.validMoves || [])) {
    const { x, y } = cellXY(mv.row, mv.col);
    $ctx.fillStyle = MOVE_FILL;
    $ctx.fillRect(x, y, CELL, CELL);
    $ctx.strokeStyle = MOVE_RING;
    $ctx.lineWidth   = 2.5;
    $ctx.strokeRect(x + 2, y + 2, CELL - 4, CELL - 4);
    // centre dot
    $ctx.beginPath();
    $ctx.arc(x + CELL/2, y + CELL/2, 7, 0, Math.PI*2);
    $ctx.fillStyle = MOVE_RING;
    $ctx.fill();
  }
}

function drawWallShape(row, col, ori, color, alpha) {
  $ctx.globalAlpha = alpha ?? 1;
  $ctx.fillStyle   = color;
  $ctx.shadowColor = color;
  $ctx.shadowBlur  = 10;
  if (ori === 'H') {
    const x = PAD + col * STEP;
    const y = PAD + (row + 1) * STEP - GAP;
    $ctx.fillRect(x, y, CELL * 2 + GAP, GAP);
  } else {
    const x = PAD + (col + 1) * STEP - GAP;
    const y = PAD + row * STEP;
    $ctx.fillRect(x, y, GAP, CELL * 2 + GAP);
  }
  $ctx.shadowBlur  = 0;
  $ctx.globalAlpha = 1;
}

function drawWalls() {
  if (!gs) return;
  for (const w of (gs.walls || [])) drawWallShape(w.row, w.col, w.orientation, COL_WALL);
}

function drawPreview() {
  if (!wallPreview) return;
  const bad = previewOverlaps(wallPreview.row, wallPreview.col, wallPreview.orientation);
  drawWallShape(wallPreview.row, wallPreview.col, wallPreview.orientation, bad ? COL_BAD : COL_OK, 0.6);
}

function drawPlayers() {
  if (!gs) return;
  // Draw both players; if on same cell, offset them so both are visible
  const [p0, p1] = gs.players;
  const sameCell = p0.row === p1.row && p0.col === p1.col;

  for (const p of gs.players) {
    const { x, y } = cellXY(p.row, p.col);
    const color = p.index === 0 ? COL_P0 : COL_P1;
    const rad   = CELL * 0.30;

    // When both on same cell, offset left/right
    let cx = x + CELL / 2;
    let cy = y + CELL / 2;
    if (sameCell) {
      cx += p.index === 0 ? -rad * 0.8 : rad * 0.8;
    }

    $ctx.shadowColor = color;
    $ctx.shadowBlur  = 18;

    $ctx.beginPath();
    $ctx.arc(cx, cy, rad, 0, Math.PI * 2);
    $ctx.fillStyle = color;
    $ctx.fill();

    $ctx.beginPath();
    $ctx.arc(cx, cy, rad * 0.50, 0, Math.PI * 2);
    $ctx.fillStyle = 'rgba(0,0,0,0.30)';
    $ctx.fill();

    $ctx.shadowBlur = 0;

    $ctx.fillStyle    = '#fff';
    $ctx.font         = `bold ${Math.round(CELL * 0.24)}px sans-serif`;
    $ctx.textAlign    = 'center';
    $ctx.textBaseline = 'middle';
    $ctx.fillText(`P${p.index + 1}`, cx, cy);
  }
}

function render() {
  drawBoard();
  drawSelectionAndMoves();
  drawWalls();
  drawPreview();
  drawPlayers();
}

// ── client-side wall overlap (preview colour only) ────────────────────────────

function previewOverlaps(row, col, ori) {
  if (!gs) return false;
  for (const w of (gs.walls || [])) {
    if (w.orientation === ori) {
      if (ori === 'H' && w.row === row && Math.abs(w.col - col) <= 1) return true;
      if (ori === 'V' && w.col === col && Math.abs(w.row - row) <= 1) return true;
    } else {
      if (w.row === row && w.col === col) return true;
    }
  }
  return false;
}

// ── UI helpers ────────────────────────────────────────────────────────────────

function setOri(o) {
  wallOrient  = o;
  wallPreview = null;
  $horizBtn.classList.toggle('active', o === 'H');
  $vertBtn.classList.toggle('active',  o === 'V');
  render();
}

function msg(text, isErr) {
  $msgBox.textContent = text;
  $msgBox.style.color = isErr ? COL_BAD : MOVE_RING;
  clearTimeout(msg._t);
  msg._t = setTimeout(() => { $msgBox.textContent = ''; }, 3000);
}

function updateHeader() {
  if (!gs || myIndex === null) return;
  const mine = gs.currentTurn === myIndex;

  if (mode === 'ai') {
    if (gs.gameStatus === 'finished') {
      $turn.textContent = gs.winner === myIndex ? 'You Win' : 'AI Wins';
    } else if (mine) {
      $turn.textContent = '⚡ Your Turn';
    } else {
      $turn.textContent = aiThinking ? 'AI Thinking…' : "AI's Turn";
    }
  } else {
    $turn.textContent = mine ? '⚡ Your Turn' : "Opponent's Turn";
  }

  $turn.style.color = mine ? '#f5c518' : '#8892a4';
  updatePlayerLabels();
}

function updatePlayerLabels() {
  if (!gs) return;
  const walls = gs.wallsLeft || [10, 10];
  const name = i => {
    if (i === myIndex) return 'You';
    return mode === 'ai' ? 'AI' : 'Opponent';
  };
  $p0Label.textContent = `${name(0)} (P1 🟡) · ${walls[0]} walls`;
  $p1Label.textContent = `${name(1)} (P2 🔵) · ${walls[1]} walls`;
}

function updateWallCounts() {
  if (!gs || !$wallCounts) return;
  const left = gs.wallsLeft || [10, 10];
  const me = myIndex == null ? 0 : myIndex;
  const opp = me === 0 ? 1 : 0;
  $wallCounts.innerHTML =
    `<span>you <b>${left[me]}</b></span>` +
    `<span>${mode === 'ai' ? 'ai' : 'opponent'} <b>${left[opp]}</b></span>`;
}

function updateWallList() {
  if (!gs) return;
  updateWallCounts();

  const walls = gs.walls || [];
  if (!walls.length) {
    $wallList.innerHTML = '<span style="color:#8892a4;font-size:.8rem">No walls yet</span>';
    return;
  }
  $wallList.innerHTML = '';
  walls.forEach((w, i) => {
    const d = document.createElement('div');
    d.className = 'wall-item';
    d.innerHTML = `<span>${w.orientation==='H'?'━':'┃'} r${w.row} c${w.col}</span>`
                + `<span style="color:#8892a4;font-size:.75rem">#${i+1}</span>`;
    $wallList.appendChild(d);
  });
}

// ── scaled canvas coords ──────────────────────────────────────────────────────

function cpx(e) {
  const r = $canvas.getBoundingClientRect();
  return {
    px: (e.clientX - r.left) * ($canvas.width  / r.width),
    py: (e.clientY - r.top)  * ($canvas.height / r.height),
  };
}

// ── local AI game ────────────────────────────────────────────────────────────

function clearAITimer() {
  if (aiTimer) { clearTimeout(aiTimer); aiTimer = null; }
}

function afterLocalUpdate() {
  gs = aiGame.getState();
  pawnSel = false;
  wallPreview = null;
  updateHeader();
  updateWallList();
  render();
}

function startAIGame() {
  if (!window.Quoridor) {
    msg('AI engine failed to load.', true);
    return;
  }
  clearAITimer();
  if (socket) {
    try { socket.disconnect(); } catch {}
    socket = null;
  }

  mode = 'ai';
  aiDifficulty = $aiDiff.value || 'normal';
  aiGame = new window.Quoridor.Game();
  myIndex = 0;
  aiThinking = false;

  $overlay.classList.add('hidden');
  $lobby.classList.add('hidden');
  $game.classList.remove('hidden');

  gs = aiGame.getState();
  pawnSel = false;
  wallPreview = null;
  setOri('H');
  updateHeader();
  updateWallList();
  render();
  msg(`Playing vs AI (${aiDifficulty}). You go first.`, false);
}

function scheduleAIMove() {
  if (mode !== 'ai' || !aiGame || aiGame.gameStatus !== 'ongoing') return;
  if (aiGame.currentTurn !== AI_INDEX) return;

  clearAITimer();
  aiThinking = true;
  updateHeader();
  render();

  aiTimer = setTimeout(() => {
    aiTimer = null;
    if (mode !== 'ai' || !aiGame || aiGame.gameStatus !== 'ongoing') {
      aiThinking = false;
      return;
    }

    let action = window.Quoridor.AI.chooseAction(aiGame, aiDifficulty);
    if (!action) {
      const moves = aiGame.legalMoves(AI_INDEX);
      if (moves.length) action = { type: 'move', row: moves[0].row, col: moves[0].col };
    }

    if (action) {
      const res = action.type === 'move'
        ? aiGame.movePlayer(AI_INDEX, action.row, action.col)
        : aiGame.placeWall(AI_INDEX, action.row, action.col, action.orientation);
      if (res.error) console.warn('AI action rejected:', res.error);
    }

    aiThinking = false;
    afterLocalUpdate();

    if (aiGame.gameStatus === 'finished') {
      showGameOver(aiGame.winner);
    } else {
      msg(action && action.type === 'wall' ? 'AI placed a wall.' : 'AI moved.', false);
    }
  }, 280 + Math.random() * 200);
}

function submitMove(row, col) {
  if (mode === 'ai') {
    if (!aiGame || aiGame.gameStatus !== 'ongoing' || aiThinking) return;
    const res = aiGame.movePlayer(myIndex, row, col);
    if (res.error) { msg(res.error, true); return; }
    afterLocalUpdate();
    if (aiGame.gameStatus === 'finished') showGameOver(aiGame.winner);
    else scheduleAIMove();
    return;
  }

  if (!socket) { msg('Not connected.', true); return; }
  socket.emit('playerMove', { row, col });
}

function submitWall(row, col, orientation) {
  if (mode === 'ai') {
    if (!aiGame || aiGame.gameStatus !== 'ongoing' || aiThinking) return;
    const res = aiGame.placeWall(myIndex, row, col, orientation);
    if (res.error) { msg(res.error, true); return; }
    afterLocalUpdate();
    if (aiGame.gameStatus === 'finished') showGameOver(aiGame.winner);
    else scheduleAIMove();
    return;
  }

  if (!socket) { msg('Not connected.', true); return; }
  socket.emit('placeWall', { row, col, orientation });
}

function showGameOver(winner) {
  clearAITimer();
  aiThinking = false;

  const won = winner === myIndex;
  if (mode === 'ai') {
    $ovTitle.textContent = won ? '🏆 You Win!' : '🤖 AI Wins';
    $ovMsg.textContent = won
      ? 'You reached the goal first.'
      : 'The AI reached its goal first. Try a lower difficulty or block its path.';
  } else {
    $ovTitle.textContent = won ? '🏆 You Win!' : '😞 You Lose';
    $ovMsg.textContent = won ? 'You reached the goal!' : 'Opponent reached the goal first.';
  }

  updateHeader();
  $overlay.classList.remove('hidden');
}

// ── canvas events ─────────────────────────────────────────────────────────────

$canvas.addEventListener('mousemove', e => {
  if (!gs || gs.currentTurn !== myIndex) {
    if (wallPreview) { wallPreview = null; render(); }
    return;
  }
  const { px, py } = cpx(e);
  if (!pawnSel) {
    const a = wallAnchor(px, py, wallOrient);
    const n = a ? { ...a, orientation: wallOrient } : null;
    if (JSON.stringify(n) !== JSON.stringify(wallPreview)) {
      wallPreview = n;
      render();
    }
  } else if (wallPreview) {
    wallPreview = null;
    render();
  }
});

$canvas.addEventListener('mouseleave', () => {
  if (wallPreview) { wallPreview = null; render(); }
});

$canvas.addEventListener('click', e => {
  if (!gs || myIndex === null) return;

  if (gs.currentTurn !== myIndex) {
    msg("It's not your turn.", true);
    return;
  }

  const { px, py } = cpx(e);
  const hit = hitTest(px, py);
  const myP = gs.players[myIndex];

  // ── pawn already selected ─────────────────────────────────────────────────
  if (pawnSel) {
    if (hit && hit.kind === 'cell') {
      // clicked own pawn → deselect
      if (hit.row === myP.row && hit.col === myP.col) {
        pawnSel = false; render(); return;
      }
      // clicked a valid move target → move
      const valid = (gs.validMoves || []).some(m => m.row === hit.row && m.col === hit.col);
      if (valid) {
        submitMove(hit.row, hit.col);
        pawnSel = false; wallPreview = null; render(); return;
      }
      // clicked non-valid cell → deselect only
      pawnSel = false; render(); return;
    }
    // clicked a gap → deselect, then fall through to wall placement
    pawnSel = false; render();
    // intentional fall-through
  }

  // ── click on own pawn → select ────────────────────────────────────────────
  if (hit && hit.kind === 'cell' && hit.row === myP.row && hit.col === myP.col) {
    pawnSel = true; wallPreview = null; render(); return;
  }

  // ── click on a gap → place wall ───────────────────────────────────────────
  if (!hit || hit.kind === 'gap') {
    const a = wallAnchor(px, py, wallOrient);
    if (a) {
      submitWall(a.row, a.col, wallOrient);
      wallPreview = null; render();
    }
    return;
  }

  // clicked an empty cell that isn't own pawn
  msg('Click your pawn first, then a blue dot to move.', false);
});

// ── keyboard ──────────────────────────────────────────────────────────────────

document.addEventListener('keydown', e => {
  if (!gs || myIndex === null) return;

  if (e.key === 'r' || e.key === 'R') { setOri(wallOrient === 'H' ? 'V' : 'H'); return; }
  if (e.key === 'h' || e.key === 'H') { setOri('H'); return; }
  if (e.key === 'v' || e.key === 'V') { setOri('V'); return; }
  if (e.key === 'Escape') { pawnSel = false; wallPreview = null; render(); return; }

  if (gs.currentTurn !== myIndex) return;

  const dirs = {
    ArrowUp:    [-1,  0],
    ArrowDown:  [ 1,  0],
    ArrowLeft:  [ 0, -1],
    ArrowRight: [ 0,  1],
  };
  if (!dirs[e.key]) return;
  e.preventDefault();

  const [dr, dc] = dirs[e.key];
  const me = gs.players[myIndex];
  const target = (gs.validMoves || []).find(m => {
    const nr = m.row - me.row, nc = m.col - me.col;
    return (nr === 0 ? 0 : nr/Math.abs(nr)) === dr
        && (nc === 0 ? 0 : nc/Math.abs(nc)) === dc;
  });

  if (target) {
    submitMove(target.row, target.col);
    pawnSel = false;
  } else {
    msg('Blocked!', true);
  }
});

// ── socket ────────────────────────────────────────────────────────────────────

function initSocket() {
  socket = io();

  socket.on('connect', () => console.log('connected', socket.id));

  socket.on('waiting', ({ message }) => {
    $lobbyMsg.textContent = message;
    $joinBtn.disabled = true;
  });

  socket.on('startGame', ({ playerIndex, state }) => {
    if (mode === 'ai') return;
    myIndex = playerIndex;
    gs      = state;

    $lobby.classList.add('hidden');
    $game.classList.remove('hidden');

    pawnSel = false; wallPreview = null;
    updateHeader(); updateWallList(); render();
    msg(`You are Player ${myIndex + 1}. ${myIndex === 0 ? 'You go first!' : 'Opponent goes first.'}`, false);
  });

  socket.on('updateGameState', state => {
    if (mode === 'ai') return;
    gs = state;
    pawnSel = false; wallPreview = null;
    updateHeader(); updateWallList(); render();
  });

  socket.on('moveError', ({ message }) => { console.warn('moveError', message); msg(message, true); });
  socket.on('wallError', ({ message }) => { console.warn('wallError', message); msg(message, true); });

  socket.on('gameOver', ({ winner }) => {
    if (mode === 'ai') return;
    showGameOver(winner);
  });

  socket.on('opponentDisconnected', ({ message }) => {
    if (mode === 'ai') return;
    $ovTitle.textContent = '⚠️ Disconnected';
    $ovMsg.textContent   = message;
    $overlay.classList.remove('hidden');
  });

  socket.on('error', ({ message }) => msg(message, true));
}

// ── buttons ───────────────────────────────────────────────────────────────────

$joinBtn.addEventListener('click', () => {
  mode = 'online';
  if (socket) { try { socket.disconnect(); } catch {} socket = null; }
  initSocket();
  socket.emit('joinGame');
  $lobbyMsg.textContent = 'Connecting…';
});

$aiBtn.addEventListener('click', startAIGame);

$aiDiff.addEventListener('change', () => {
  aiDifficulty = $aiDiff.value;
  if (mode === 'ai') msg(`AI difficulty: ${aiDifficulty}.`, false);
});

$horizBtn.addEventListener('click', () => setOri('H'));
$vertBtn.addEventListener('click',  () => setOri('V'));

$ovBtn.addEventListener('click', () => {
  $overlay.classList.add('hidden');
  if (mode === 'ai') startAIGame();
  else window.location.reload();
});
$ovLobbyBtn.addEventListener('click', () => window.location.reload());

// ── initial render ────────────────────────────────────────────────────────────
render();

// Small debug handle (useful for automated checks; harmless in production).
window.__quoridorAI = {
  get game() { return aiGame; },
  get state() { return gs; },
  startAIGame,
  submitMove,
  submitWall,
  afterLocalUpdate,
  render,
  showGameOver,
};
