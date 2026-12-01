'use strict';

const assert = require('assert');
const { Game, AI, WALLS_PER_PLAYER } = require('../public/js/quoridor-core');

let checks = 0;
function ok(label, fn) {
  fn();
  checks++;
  console.log('ok  ' + label);
}

ok('starts with the canonical 9x9 setup', () => {
  const g = new Game();
  assert.strictEqual(g.boardSize, 9);
  assert.deepStrictEqual(g.players[0], { index: 0, row: 0, col: 4 });
  assert.deepStrictEqual(g.players[1], { index: 1, row: 8, col: 4 });
  assert.deepStrictEqual(g.wallsLeft, [WALLS_PER_PLAYER, WALLS_PER_PLAYER]);
  assert.strictEqual(g.legalMoves(0).length, 3);
  assert.strictEqual(g.currentTurn, 0);
});

ok('moves alternate and reaching the goal ends the game', () => {
  const g = new Game();
  g.players[0] = { index: 0, row: 7, col: 4 };
  g.players[1] = { index: 1, row: 8, col: 0 };
  const res = g.movePlayer(0, 8, 4);
  assert.strictEqual(res.ok, true);
  assert.strictEqual(g.gameStatus, 'finished');
  assert.strictEqual(g.winner, 0);
});

ok('rejects out-of-turn and illegal moves', () => {
  const g = new Game();
  assert.ok(g.movePlayer(1, 7, 4).error);
  assert.ok(g.movePlayer(0, 5, 4).error);
  assert.ok(g.placeWall(1, 0, 0, 'H').error);
});

ok('walls are capped at ten per player', () => {
  const g = new Game();
  g.wallsLeft[0] = 0;
  const res = g.placeWall(0, 0, 0, 'H');
  assert.strictEqual(res.error, 'No walls left.');
});

ok('wall placement blocks movement and costs a wall', () => {
  const g = new Game();
  const res = g.placeWall(0, 0, 3, 'H'); // below (0,3)/(0,4), blocks P0's down move
  assert.strictEqual(res.ok, true);
  assert.strictEqual(g.wallsLeft[0], 9);
  assert.strictEqual(g.currentTurn, 1);
  assert.ok(!g.legalMoves(0).some(m => m.row === 1 && m.col === 4));
});

ok('illegal walls are rejected without changing state', () => {
  const g = new Game();
  g.placeWall(0, 0, 3, 'H');
  const before = JSON.stringify(g.getState());
  assert.ok(g.placeWall(1, 0, 4, 'H').error); // overlaps the first wall
  assert.ok(g.placeWall(1, 99, 0, 'H').error);
  assert.strictEqual(JSON.stringify(g.getState()), before);
});

ok('AI returns a legal action for every difficulty without mutating the game', () => {
  for (const diff of ['easy', 'normal', 'hard']) {
    const g = new Game();
    const before = JSON.stringify(g.getState());
    const action = AI.chooseAction(g, diff);
    assert.ok(action, diff + ' returned no action');
    assert.strictEqual(JSON.stringify(g.getState()), before, diff + ' mutated the game');
    const res = action.type === 'move'
      ? g.movePlayer(g.currentTurn, action.row, action.col)
      : g.placeWall(g.currentTurn, action.row, action.col, action.orientation);
    assert.ok(!res.error, diff + ' chose an illegal action: ' + res.error);
  }
});

ok('AI takes an immediate winning move', () => {
  const g = new Game();
  g.players[0] = { index: 0, row: 7, col: 4 };
  g.players[1] = { index: 1, row: 8, col: 0 };
  g.currentTurn = 0;
  const action = AI.chooseAction(g, 'hard');
  assert.deepStrictEqual(action, { type: 'move', row: 8, col: 4, score: 0 });
});

ok('AI vs AI games finish legally within the ply limit', () => {
  const g = new Game();
  let plies = 0;
  while (g.gameStatus === 'ongoing' && plies < 400) {
    const diff = plies % 2 === 0 ? 'easy' : 'easy';
    const action = AI.chooseAction(g, diff);
    assert.ok(action, 'no action at ply ' + plies);
    const res = action.type === 'move'
      ? g.movePlayer(g.currentTurn, action.row, action.col)
      : g.placeWall(g.currentTurn, action.row, action.col, action.orientation);
    assert.ok(!res.error, 'illegal action at ply ' + plies + ': ' + res.error);
    plies++;
  }
  assert.strictEqual(g.gameStatus, 'finished', 'game did not finish in ' + plies + ' plies');
  console.log('    finished in ' + plies + ' plies, walls left ' + g.wallsLeft.join('/'));
});

ok('normal AI can beat an easy AI', () => {
  const g = new Game();
  let plies = 0;
  while (g.gameStatus === 'ongoing' && plies < 400) {
    const diff = g.currentTurn === 0 ? 'normal' : 'easy';
    const action = AI.chooseAction(g, diff);
    const res = action.type === 'move'
      ? g.movePlayer(g.currentTurn, action.row, action.col)
      : g.placeWall(g.currentTurn, action.row, action.col, action.orientation);
    assert.ok(!res.error, 'illegal action: ' + res.error);
    plies++;
  }
  assert.strictEqual(g.gameStatus, 'finished');
  assert.strictEqual(g.winner, 0, 'normal AI lost to easy AI');
  console.log('    normal beat easy in ' + plies + ' plies');
});

console.log('\n' + checks + ' checks passed.');
