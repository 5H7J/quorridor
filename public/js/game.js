/* game.js — Quoridor client
 *
 * HOW TO PLAY
 *   1. Click YOUR pawn  →  orange dots show valid moves
 *   2. Click an orange dot → pawn moves there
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

// ── colours (aligned with the shared design system) ───────────────────────────
const BG_FIELD  = '#131110';
const CELL_A    = '#23211e';
const CELL_B    = '#1e1c1a';
const GOAL_TOP  = 'rgba(255,91,46,0.13)';    // orange player's target row
const GOAL_BOT  = 'rgba(242,237,228,0.075)'; // off-white player's target row
const SEL_BG    = 'rgba(255,255,255,0.06)';
const SEL_RING  = 'rgba(242,237,228,0.45)';
const MOVE_FILL = 'rgba(255,91,46,0.16)';
const MOVE_RING = '#ff5b2e';
const COL_P0    = '#f2ede4';
const COL_P1    = '#ff5b2e';
const COL_WALL  = '#ff5b2e';
const COL_OK    = '#a9b8a2';
const COL_BAD   = '#ff7a63';
const INK       = '#f2ede4';
const TEXT_DARK = '#1a0d07';

// ── DOM ───────────────────────────────────────────────────────────────────────
const $landing   = document.getElementById('landingScreen');
const $game      = document.getElementById('gameScreen');
const $startForm = document.getElementById('startForm');
const $nameInput = document.getElementById('nameInput');
const $startBtn  = document.getElementById('startBtn');
const $errorBox  = document.getElementById('errorBox');
const $modeBtns  = document.querySelectorAll('.mode-btn');
const $diffRow   = document.getElementById('difficultyRow');
const $diffBtns  = document.querySelectorAll('.chip[data-diff]');
const $status    = document.getElementById('lobbyStatus');
const $statusTxt = document.getElementById('lobbyStatusText');
const $cancel    = document.getElementById('cancelSearch');

const $canvas   = document.getElementById('gameCanvas');
const $ctx      = $canvas.getContext('2d');
const $gameTitle   = document.getElementById('gameTitle');
const $gameKicker  = document.getElementById('gameKicker');
const $turnPill    = document.getElementById('turnPill');
const $matchPill   = document.getElementById('matchPill');
const $gameName    = document.getElementById('gameName');
const $changeName  = document.getElementById('changeNameBtn');
const $gameBrand   = document.getElementById('gameBrand');
const $playerList  = document.getElementById('playerList');
const $wallMeLabel = document.getElementById('wallMeLabel');
const $wallOppLabel= document.getElementById('wallOppLabel');
const $wallMeNum   = document.getElementById('wallMeNum');
const $wallOppNum  = document.getElementById('wallOppNum');
const $horizBtn    = document.getElementById('horizBtn');
const $vertBtn     = document.getElementById('vertBtn');
const $toasts      = document.getElementById('toastArea');
const $overlay     = document.getElementById('overlay');
const $ovEyebrow   = document.getElementById('overlayEyebrow');
const $ovTitle     = document.getElementById('overlayTitle');
const $ovMsg       = document.getElementById('overlayMsg');
const $ovBtn       = document.getElementById('overlayBtn');
const $ovLobbyBtn  = document.getElementById('overlayLobbyBtn');

// ── canvas size ───────────────────────────────────────────────────────────────
$canvas.width  = BOARD_PX;
$canvas.height = BOARD_PX;

// ── state ─────────────────────────────────────────────────────────────────────
let socket;
let joined       = false;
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
let playerName   = '';
let searching    = false;
const AI_INDEX   = 1;
const NAME_KEY   = 'quoridor.name';
const AI_NAMES   = { easy: 'nano_bot', normal: 'kilo_bot', hard: 'goliath' };

// ── helpers ───────────────────────────────────────────────────────────────────
const esc = s => String(s).replace(/[&<>"']/g, c => (
  { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]
));

function readName() {
  try { return (localStorage.getItem(NAME_KEY) || '').trim(); } catch { return ''; }
}
function saveName(name) {
  try { localStorage.setItem(NAME_KEY, name); } catch { /* ignore */ }
}
function validName(name) {
  return name.length >= 3 && name.length <= 20 && /^[a-zA-Z0-9_]+$/.test(name);
}

function toast(text, kind = 'info') {
  while ($toasts.children.length >= 3) $toasts.firstElementChild.remove();
  const el = document.createElement('div');
  el.className = `toast toast-${kind}`;
  el.innerHTML = '<span class="toast-dot" aria-hidden="true"></span>';
  const span = document.createElement('span');
  span.textContent = text;
  el.appendChild(span);
  $toasts.appendChild(el);
  setTimeout(() => {
    el.classList.add('removing');
    setTimeout(() => el.remove(), 320);
  }, 2800);
}

function msg(text, isErr) {
  toast(text, isErr ? 'error' : 'info');
}

function showError(text) {
  $errorBox.textContent = text;
  $errorBox.classList.remove('hidden');
  clearTimeout(showError._t);
  showError._t = setTimeout(() => $errorBox.classList.add('hidden'), 4200);
}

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

// ── drawing helpers ───────────────────────────────────────────────────────────

function roundedRect(x, y, w, h, r) {
  $ctx.beginPath();
  if (typeof $ctx.roundRect === 'function') {
    $ctx.roundRect(x, y, w, h, r);
  } else {
    $ctx.moveTo(x + r, y);
    $ctx.arcTo(x + w, y, x + w, y + h, r);
    $ctx.arcTo(x + w, y + h, x, y + h, r);
    $ctx.arcTo(x, y + h, x, y, r);
    $ctx.arcTo(x, y, x + w, y, r);
    $ctx.closePath();
  }
}

function drawBoard() {
  $ctx.clearRect(0, 0, BOARD_PX, BOARD_PX);
  $ctx.fillStyle = BG_FIELD;
  $ctx.fillRect(0, 0, BOARD_PX, BOARD_PX);

  for (let r = 0; r < N; r++) {
    for (let c = 0; c < N; c++) {
      const { x, y } = cellXY(r, c);
      $ctx.fillStyle = (r + c) % 2 === 0 ? CELL_A : CELL_B;
      roundedRect(x, y, CELL, CELL, 6);
      $ctx.fill();

      if (r === 0) {
        $ctx.fillStyle = GOAL_TOP;
        roundedRect(x, y, CELL, CELL, 6);
        $ctx.fill();
      } else if (r === N - 1) {
        $ctx.fillStyle = GOAL_BOT;
        roundedRect(x, y, CELL, CELL, 6);
        $ctx.fill();
      }
    }
  }
}

function drawSelectionAndMoves() {
  if (!pawnSel || !gs || myIndex === null) return;

  // highlight selected pawn cell
  const me = gs.players[myIndex];
  const { x: sx, y: sy } = cellXY(me.row, me.col);
  $ctx.fillStyle = SEL_BG;
  roundedRect(sx, sy, CELL, CELL, 6);
  $ctx.fill();
  $ctx.strokeStyle = SEL_RING;
  $ctx.lineWidth = 1.5;
  roundedRect(sx + 1, sy + 1, CELL - 2, CELL - 2, 5);
  $ctx.stroke();

  // highlight valid move cells
  for (const mv of (gs.validMoves || [])) {
    const { x, y } = cellXY(mv.row, mv.col);
    $ctx.fillStyle = MOVE_FILL;
    roundedRect(x, y, CELL, CELL, 6);
    $ctx.fill();
    $ctx.strokeStyle = MOVE_RING;
    $ctx.lineWidth = 1.5;
    roundedRect(x + 1.5, y + 1.5, CELL - 3, CELL - 3, 5);
    $ctx.stroke();

    $ctx.beginPath();
    $ctx.arc(x + CELL / 2, y + CELL / 2, 5, 0, Math.PI * 2);
    $ctx.fillStyle = MOVE_RING;
    $ctx.fill();
  }
}

function drawWallShape(row, col, ori, color, alpha) {
  $ctx.globalAlpha = alpha ?? 1;
  $ctx.fillStyle = color;
  if (ori === 'H') {
    const x = PAD + col * STEP;
    const y = PAD + (row + 1) * STEP - GAP;
    roundedRect(x, y, CELL * 2 + GAP, GAP, 4);
  } else {
    const x = PAD + (col + 1) * STEP - GAP;
    const y = PAD + row * STEP;
    roundedRect(x, y, GAP, CELL * 2 + GAP, 4);
  }
  $ctx.fill();
  $ctx.globalAlpha = 1;
}

function drawWalls() {
  if (!gs) return;
  for (const w of (gs.walls || [])) drawWallShape(w.row, w.col, w.orientation, COL_WALL);
}

function drawPreview() {
  if (!wallPreview) return;
  const bad = previewOverlaps(wallPreview.row, wallPreview.col, wallPreview.orientation);
  drawWallShape(
    wallPreview.row,
    wallPreview.col,
    wallPreview.orientation,
    bad ? COL_BAD : COL_OK,
    0.55
  );
}

function drawPlayers() {
  if (!gs) return;
  const [p0, p1] = gs.players;
  const sameCell = p0.row === p1.row && p0.col === p1.col;

  for (const p of gs.players) {
    const { x, y } = cellXY(p.row, p.col);
    const color = p.index === 0 ? COL_P0 : COL_P1;
    const rad = CELL * 0.30;

    let cx = x + CELL / 2;
    let cy = y + CELL / 2;
    if (sameCell) cx += p.index === 0 ? -rad * 0.8 : rad * 0.8;

    // thin outer ring keeps the piece readable on every cell shade
    $ctx.beginPath();
    $ctx.arc(cx, cy, rad + 3, 0, Math.PI * 2);
    $ctx.strokeStyle = 'rgba(0,0,0,0.45)';
    $ctx.lineWidth = 3;
    $ctx.stroke();

    $ctx.beginPath();
    $ctx.arc(cx, cy, rad, 0, Math.PI * 2);
    $ctx.fillStyle = color;
    $ctx.fill();

    $ctx.fillStyle = TEXT_DARK;
    $ctx.font = `700 ${Math.round(CELL * 0.27)}px 'Outfit', system-ui, sans-serif`;
    $ctx.textAlign = 'center';
    $ctx.textBaseline = 'middle';
    $ctx.fillText(String(p.index + 1), cx, cy + 1);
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
    } else if (w.row === row && w.col === col) {
      return true;
    }
  }
  return false;
}

// ── UI helpers ────────────────────────────────────────────────────────────────

function setOri(o) {
  wallOrient = o;
  wallPreview = null;
  $horizBtn.classList.toggle('active', o === 'H');
  $vertBtn.classList.toggle('active', o === 'V');
  render();
}

function matchNames() {
  if (!gs) return ['You', mode === 'ai' ? AI_NAMES[aiDifficulty] : 'Opponent'];
  if (mode === 'ai') {
    return [playerName || 'You', AI_NAMES[aiDifficulty] || 'Quoridor AI'];
  }
  const names = gs.names || [];
  const fallbackMe = playerName || 'You';
  return [
    names[0] || (myIndex === 0 ? fallbackMe : 'Opponent'),
    names[1] || (myIndex === 1 ? fallbackMe : 'Opponent'),
  ];
}

function updateTitle() {
  if (!gs || myIndex === null) return;
  const over = gs.gameStatus === 'finished';
  const mine = gs.currentTurn === myIndex;
  let title;

  if (over) {
    title = gs.winner === myIndex ? 'You win' : 'You lose';
  } else if (mine) {
    title = 'Your turn';
  } else {
    title = mode === 'ai' ? "AI's turn" : 'Their turn';
  }

  $gameTitle.innerHTML = `${title}<span class="accent-dot">.</span>`;
  $gameKicker.textContent = over
    ? 'Match over'
    : mode === 'ai' ? 'Live match · vs AI' : 'Live match · online';

  $turnPill.textContent = over
    ? 'Match over'
    : mine ? 'Your move' : mode === 'ai' ? 'AI thinking' : "Opponent's move";
  $turnPill.classList.toggle('badge-host', !over && mine);
}

function updateHeader() {
  if (!gs || myIndex === null) return;
  updateTitle();

  const names = matchNames();
  $gameName.textContent = playerName || names[myIndex];
  $matchPill.textContent = mode === 'ai' ? 'vs AI' : 'Online';

  const walls = gs.wallsLeft || [10, 10];
  const opp = myIndex === 0 ? 1 : 0;
  $wallMeLabel.textContent = 'Your walls';
  $wallOppLabel.textContent = mode === 'ai' ? 'AI walls' : 'Opponent walls';
  $wallMeNum.textContent = walls[myIndex];
  $wallOppNum.textContent = walls[opp];

  renderPlayers();
}

function renderPlayers() {
  if (!gs || myIndex === null) return;
  const names = matchNames();
  const over = gs.gameStatus === 'finished';

  $playerList.innerHTML = '';

  for (let i = 0; i < 2; i++) {
    const isMe = i === myIndex;
    const name = names[i] || `Player ${i + 1}`;
    const initial = (name.trim()[0] || '?').toUpperCase();
    const role = mode === 'ai' && !isMe ? 'AI' : 'Player';
    const isTurn = !over && gs.currentTurn === i;
    const isWinner = over && gs.winner === i;

    let badge = '';
    let badgeClass = '';
    if (isWinner) {
      badge = 'Winner';
      badgeClass = 'badge-ready';
    } else if (isTurn) {
      badge = isMe ? 'Your move' : 'To move';
      badgeClass = 'badge-host';
    } else {
      badge = `${gs.wallsLeft[i]} walls`;
    }

    const item = document.createElement('div');
    item.className = 'player-item'
      + (isTurn ? ' turn' : '')
      + (isWinner ? ' winner' : '');

    item.innerHTML =
      `<span class="avatar" aria-hidden="true">${esc(initial)}</span>` +
      `<span class="player-info">` +
        `<span class="player-name">${esc(name)}${isMe ? ' <span class="you">(you)</span>' : ''}</span>` +
        `<span class="player-role">${esc(role)}</span>` +
      `</span>` +
      `<span class="player-badge ${badgeClass}">${esc(badge)}</span>`;

    $playerList.appendChild(item);
  }
}

function updateAll() {
  updateHeader();
  render();
}

// ── scaled canvas coords ──────────────────────────────────────────────────────

function cpx(e) {
  const r = $canvas.getBoundingClientRect();
  return {
    px: (e.clientX - r.left) * ($canvas.width / r.width),
    py: (e.clientY - r.top) * ($canvas.height / r.height),
  };
}

// ── landing: name, mode, search ───────────────────────────────────────────────

function setMode(next) {
  if (searching) cancelSearch(true);
  mode = next;
  $modeBtns.forEach(b => b.classList.toggle('active', b.dataset.mode === next));
  $diffRow.classList.toggle('hidden', next !== 'ai');
  $startBtn.textContent = 'Enter';
}

function setDifficulty(next) {
  aiDifficulty = next;
  $diffBtns.forEach(b => b.classList.toggle('active', b.dataset.diff === next));
}

function showSearching(text) {
  searching = true;
  $status.classList.remove('hidden');
  $status.classList.add('searching');
  $statusTxt.textContent = text || 'Looking for an opponent…';
  $startBtn.disabled = true;
  $startBtn.textContent = 'Searching…';
}

function hideSearching() {
  searching = false;
  $status.classList.add('hidden');
  $status.classList.remove('searching');
  $startBtn.disabled = false;
  $startBtn.textContent = 'Enter';
}

function cancelSearch(silent) {
  if (socket) {
    try { socket.disconnect(); } catch { /* ignore */ }
    socket = null;
  }
  joined = false;
  hideSearching();
  if (!silent) toast('Search cancelled.', 'info');
}

function startOnline() {
  mode = 'online';
  playerName = $nameInput.value.trim();
  saveName(playerName);
  showSearching('Looking for an opponent…');

  if (socket) {
    try { socket.disconnect(); } catch { /* ignore */ }
    socket = null;
  }
  initSocket();
}

function resetToLobby() {
  cancelSearch(true);
  clearAITimer();
  aiThinking = false;
  aiGame = null;
  gs = null;
  myIndex = null;
  pawnSel = false;
  wallPreview = null;

  $overlay.classList.add('hidden');
  $game.classList.add('hidden');
  $landing.classList.remove('hidden');
  $wallMeNum.textContent = '10';
  $wallOppNum.textContent = '10';
  setOri('H');
  $nameInput.value = playerName;
  window.scrollTo(0, 0);
  $nameInput.focus();
}

$startForm.addEventListener('submit', e => {
  e.preventDefault();
  const name = $nameInput.value.trim();

  if (!validName(name)) {
    showError('3–20 characters, letters, numbers and _ only.');
    $nameInput.focus();
    return;
  }

  $errorBox.classList.add('hidden');
  playerName = name;
  saveName(name);

  if (mode === 'ai') startAIGame();
  else startOnline();
});

$modeBtns.forEach(btn => {
  btn.addEventListener('click', () => setMode(btn.dataset.mode));
});

$diffBtns.forEach(btn => {
  btn.addEventListener('click', () => setDifficulty(btn.dataset.diff));
});

$cancel.addEventListener('click', () => cancelSearch(false));

// ── local AI game ────────────────────────────────────────────────────────────

function clearAITimer() {
  if (aiTimer) { clearTimeout(aiTimer); aiTimer = null; }
}

function afterLocalUpdate() {
  gs = aiGame.getState();
  pawnSel = false;
  wallPreview = null;
  updateAll();
}

function startAIGame() {
  if (!window.Quoridor) {
    msg('AI engine failed to load.', true);
    return;
  }

  cancelSearch(true);
  clearAITimer();

  mode = 'ai';
  aiGame = new window.Quoridor.Game();
  myIndex = 0;
  aiThinking = false;

  $overlay.classList.add('hidden');
  $landing.classList.add('hidden');
  $game.classList.remove('hidden');

  gs = aiGame.getState();
  pawnSel = false;
  wallPreview = null;
  setOri('H');
  updateAll();
  window.scrollTo(0, 0);
  toast(`Playing ${AI_NAMES[aiDifficulty]} · you go first.`, 'success');
}

function scheduleAIMove() {
  if (mode !== 'ai' || !aiGame || aiGame.gameStatus !== 'ongoing') return;
  if (aiGame.currentTurn !== AI_INDEX) return;

  clearAITimer();
  aiThinking = true;
  updateTitle();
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

// ── result overlay ────────────────────────────────────────────────────────────

function showGameOver(winner) {
  clearAITimer();
  aiThinking = false;

  const won = winner === myIndex;
  const names = matchNames();
  const oppName = names[myIndex === 0 ? 1 : 0];

  $ovEyebrow.textContent = mode === 'ai' ? 'Match vs AI' : 'Match over';
  $ovTitle.innerHTML = `${won ? 'You win' : 'You lose'}<span class="accent-dot">.</span>`;
  $ovMsg.textContent = won
    ? 'You reached the far side first.'
    : `${oppName} reached the far side first.`;

  $ovBtn.textContent = mode === 'ai' ? 'Rematch' : 'Find a new match';
  $ovBtn.disabled = false;
  $ovLobbyBtn.textContent = 'Back to lobby';
  $ovLobbyBtn.classList.remove('hidden');

  updateHeader();
  $overlay.classList.remove('hidden');
  window.scrollTo(0, 0);
}

function showDisconnect(message) {
  $ovEyebrow.textContent = 'Connection';
  $ovTitle.innerHTML = 'Match dropped<span class="accent-dot">.</span>';
  $ovMsg.textContent = message;
  $ovBtn.textContent = 'Back to lobby';
  $ovBtn.disabled = false;
  $ovLobbyBtn.classList.add('hidden');
  $overlay.classList.remove('hidden');
}

$ovBtn.addEventListener('click', () => {
  $overlay.classList.add('hidden');
  if (mode === 'ai') {
    startAIGame();
  } else if ($ovLobbyBtn.classList.contains('hidden')) {
    resetToLobby();
  } else {
    resetToLobby();
    startOnline();
  }
});

$ovLobbyBtn.addEventListener('click', resetToLobby);

$changeName.addEventListener('click', resetToLobby);
$gameBrand.addEventListener('click', e => {
  e.preventDefault();
  resetToLobby();
});

// ── canvas events ─────────────────────────────────────────────────────────────

$canvas.addEventListener('mousemove', e => {
  if (!gs || gs.gameStatus !== 'ongoing' || gs.currentTurn !== myIndex) {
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

  if (gs.gameStatus !== 'ongoing') return;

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
  msg('Click your pawn first, then an orange dot to move.', false);
});

// ── keyboard ──────────────────────────────────────────────────────────────────

document.addEventListener('keydown', e => {
  if (!gs || myIndex === null) return;

  if (e.key === 'r' || e.key === 'R') { setOri(wallOrient === 'H' ? 'V' : 'H'); return; }
  if (e.key === 'h' || e.key === 'H') { setOri('H'); return; }
  if (e.key === 'v' || e.key === 'V') { setOri('V'); return; }
  if (e.key === 'Escape') { pawnSel = false; wallPreview = null; render(); return; }

  if (gs.gameStatus !== 'ongoing' || gs.currentTurn !== myIndex) return;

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
    return (nr === 0 ? 0 : nr / Math.abs(nr)) === dr
        && (nc === 0 ? 0 : nc / Math.abs(nc)) === dc;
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
  joined = false;
  socket = io();

  socket.on('connect', () => {
    if (!joined) {
      joined = true;
      socket.emit('joinGame', { name: playerName });
    }
  });

  socket.on('connect_error', () => {
    if (mode !== 'online') return;
    hideSearching();
    toast('Could not reach the server. Is it running?', true);
  });

  socket.on('waiting', ({ message }) => {
    if (mode !== 'online') return;
    showSearching(message || 'Waiting for an opponent…');
  });

  socket.on('startGame', ({ playerIndex, state }) => {
    if (mode !== 'online') return;
    myIndex = playerIndex;
    gs = state;
    hideSearching();

    $landing.classList.add('hidden');
    $game.classList.remove('hidden');

    pawnSel = false; wallPreview = null;
    updateAll();
    window.scrollTo(0, 0);
    toast(
      playerIndex === 0 ? 'Match found — you move first.' : 'Match found — your opponent moves first.',
      'success'
    );
  });

  socket.on('updateGameState', state => {
    if (mode !== 'online') return;
    gs = state;
    pawnSel = false; wallPreview = null;
    updateAll();
  });

  socket.on('moveError', ({ message }) => { console.warn('moveError', message); msg(message, true); });
  socket.on('wallError', ({ message }) => { console.warn('wallError', message); msg(message, true); });

  socket.on('gameOver', ({ winner }) => {
    if (mode !== 'online') return;
    showGameOver(winner);
  });

  socket.on('opponentDisconnected', ({ message }) => {
    if (mode !== 'online') return;
    showDisconnect(message || 'Your opponent disconnected.');
  });

  socket.on('error', ({ message }) => msg(message, true));
}

// ── wall orientation buttons ─────────────────────────────────────────────────

$horizBtn.addEventListener('click', () => setOri('H'));
$vertBtn.addEventListener('click', () => setOri('V'));

// ── landing mini board (decorative) ──────────────────────────────────────────

function initMiniBoard() {
  const canvas = document.getElementById('miniBoard');
  if (!canvas) return;

  const size = 9;
  const cell = 28;
  const gap = 5;
  const pad = 4;
  const w = pad * 2 + size * cell + (size - 1) * gap;
  const dpr = Math.min(window.devicePixelRatio || 1, 2);

  canvas.width = w * dpr;
  canvas.height = w * dpr;
  const ctx = canvas.getContext('2d');
  ctx.scale(dpr, dpr);

  const walls = [
    { row: 2, col: 1, orientation: 'H' },
    { row: 3, col: 5, orientation: 'V' },
    { row: 5, col: 6, orientation: 'H' },
    { row: 6, col: 2, orientation: 'V' },
  ];
  const pieces = [
    { row: 1, col: 4, color: '#f2ede4' },
    { row: 7, col: 4, color: '#ff5b2e' },
  ];

  const xy = (r, c) => ({ x: pad + c * (cell + gap), y: pad + r * (cell + gap) });

  function rr(x, y, cw, ch, r) {
    ctx.beginPath();
    if (typeof ctx.roundRect === 'function') ctx.roundRect(x, y, cw, ch, r);
    else ctx.rect(x, y, cw, ch);
  }

  function draw(head) {
    ctx.clearRect(0, 0, w, w);

    for (let r = 0; r < size; r++) {
      for (let c = 0; c < size; c++) {
        const { x, y } = xy(r, c);
        let fill = (r + c) % 2 === 0 ? '#23211e' : '#1e1c1a';
        if (c === head) fill = '#2b2824';
        ctx.fillStyle = fill;
        rr(x, y, cell, cell, 4);
        ctx.fill();

        if (r === 0) {
          ctx.fillStyle = 'rgba(255,91,46,0.10)';
          rr(x, y, cell, cell, 4);
          ctx.fill();
        } else if (r === size - 1) {
          ctx.fillStyle = 'rgba(242,237,228,0.05)';
          rr(x, y, cell, cell, 4);
          ctx.fill();
        }
      }
    }

    // walls
    ctx.fillStyle = '#ff5b2e';
    for (const wall of walls) {
      if (wall.orientation === 'H') {
        const { x, y } = xy(wall.row + 1, wall.col);
        rr(x, y - gap, cell * 2 + gap, gap, 3);
      } else {
        const { x, y } = xy(wall.row, wall.col + 1);
        rr(x - gap, y, gap, cell * 2 + gap, 3);
      }
      ctx.fill();
    }

    // pawns
    for (const piece of pieces) {
      const { x, y } = xy(piece.row, piece.col);
      ctx.beginPath();
      ctx.arc(x + cell / 2, y + cell / 2, cell * 0.28, 0, Math.PI * 2);
      ctx.fillStyle = piece.color;
      ctx.fill();
    }
  }

  draw(-1);

  if (matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  let head = 0;
  setInterval(() => {
    draw(head);
    head = (head + 1) % size;
  }, 460);
}

// ── boot ─────────────────────────────────────────────────────────────────────

playerName = readName();
if (playerName) $nameInput.value = playerName;
aiDifficulty = 'normal';

updateAll();
render();
initMiniBoard();
$nameInput.focus();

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
  setMode,
  setDifficulty,
};
