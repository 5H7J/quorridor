const express = require('express');
const http = require('http');
const { Server } = require('socket.io');
const path = require('path');
const GameEngine = require('./game/GameEngine');

const app = express();
const server = http.createServer(app);
const io = new Server(server, {
  cors: { origin: '*' }
});

app.use(express.static(path.join(__dirname, 'public')));

// Room management
const rooms = {}; // roomId -> GameEngine instance
const playerRoom = {}; // socketId -> roomId
const waitingQueue = []; // sockets waiting for a game

function cleanName(raw, fallback) {
  const name = String(raw || '')
    .trim()
    .replace(/[^a-zA-Z0-9_]/g, '')
    .slice(0, 20);
  return name.length >= 3 ? name : fallback;
}

function findOrCreateRoom(socket) {
  // Check if there's a waiting player
  if (waitingQueue.length > 0) {
    const waitingSocket = waitingQueue.shift();
    const roomId = `room_${waitingSocket.id}_${socket.id}`;
    rooms[roomId] = new GameEngine(
      roomId,
      waitingSocket.id,
      socket.id,
      waitingSocket.data.name,
      socket.data.name
    );
    playerRoom[waitingSocket.id] = roomId;
    playerRoom[socket.id] = roomId;

    waitingSocket.join(roomId);
    socket.join(roomId);

    const state = rooms[roomId].getState();

    // Notify both players
    waitingSocket.emit('startGame', {
      playerIndex: 0,
      roomId,
      state
    });
    socket.emit('startGame', {
      playerIndex: 1,
      roomId,
      state
    });

    io.to(roomId).emit('updateGameState', state);
    console.log(`Game started in room ${roomId}`);
  } else {
    // Put this player in the queue
    waitingQueue.push(socket);
    socket.emit('waiting', { message: 'Waiting for an opponent...' });
    console.log(`Player ${socket.id} is waiting`);
  }
}

io.on('connection', (socket) => {
  console.log(`Player connected: ${socket.id}`);

  socket.on('joinGame', (payload = {}) => {
    // Prevent double-joining
    if (playerRoom[socket.id]) {
      socket.emit('error', { message: 'Already in a game.' });
      return;
    }
    socket.data.name = cleanName(payload.name, 'guest_' + socket.id.slice(0, 4));
    findOrCreateRoom(socket);
  });

  socket.on('playerMove', ({ row, col } = {}) => {
    const roomId = playerRoom[socket.id];
    if (!roomId || !rooms[roomId]) return;

    const game   = rooms[roomId];
    const result = game.movePlayer(socket.id, row, col);

    if (result.error) {
      socket.emit('moveError', { message: result.error });
      return;
    }

    const state = game.getState();
    io.to(roomId).emit('updateGameState', state);

    if (state.gameStatus === 'finished') {
      io.to(roomId).emit('gameOver', { winner: state.winner });
    }
  });

  socket.on('placeWall', ({ row, col, orientation } = {}) => {
    const roomId = playerRoom[socket.id];
    if (!roomId || !rooms[roomId]) return;

    const game = rooms[roomId];
    const result = game.placeWall(socket.id, row, col, orientation);

    if (result.error) {
      socket.emit('wallError', { message: result.error });
      return;
    }

    const state = game.getState();
    io.to(roomId).emit('updateGameState', state);
  });

  socket.on('disconnect', () => {
    console.log(`Player disconnected: ${socket.id}`);

    // Remove from waiting queue if present
    const qIdx = waitingQueue.findIndex(s => s.id === socket.id);
    if (qIdx !== -1) waitingQueue.splice(qIdx, 1);

    const roomId = playerRoom[socket.id];
    if (roomId && rooms[roomId]) {
      // Once a match is finished, dropping the connection must not replace
      // the winner's result screen with a "match dropped" message.
      if (rooms[roomId].gameStatus !== 'finished') {
        io.to(roomId).emit('opponentDisconnected', {
          message: 'Your opponent disconnected. Game over.'
        });
      }
      // Clean up all players in this room
      Object.keys(playerRoom).forEach(pid => {
        if (playerRoom[pid] === roomId) delete playerRoom[pid];
      });
      delete rooms[roomId];
    } else {
      delete playerRoom[socket.id];
    }
  });
});

const PORT = process.env.PORT || 3000;
server.listen(PORT, () => {
  console.log(`Quoridor server running at http://localhost:${PORT}`);
});
