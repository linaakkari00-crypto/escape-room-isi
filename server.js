const express = require('express');
const http = require('http');
const { Server } = require('socket.io');

const app = express();
const server = http.createServer(app);
const io = new Server(server);

app.use(express.static('public'));

// All active games live here, in memory
const games = {};

function generateCode() {
  const letters = 'ABCDEFGHJKLMNPQRSTUVWXYZ';
  let code;
  do {
    code = '';
    for (let i = 0; i < 4; i++) {
      code += letters[Math.floor(Math.random() * letters.length)];
    }
  } while (games[code]);
  return code;
}

io.on('connection', (socket) => {
  console.log('A player connected:', socket.id);

  socket.on('createGame', () => {
    const code = generateCode();
    games[code] = { players: [socket.id], state: {} };
    socket.join(code);
    socket.gameCode = code;
    socket.emit('gameCreated', code);
    console.log('Game created:', code);
  });

  socket.on('joinGame', (code) => {
    const game = games[code];
    if (!game) {
      socket.emit('errorMessage', 'No game with that code.');
      return;
    }
    if (game.players.length >= 2) {
      socket.emit('errorMessage', 'That game is already full.');
      return;
    }
    game.players.push(socket.id);
    socket.join(code);
    socket.gameCode = code;
    io.to(code).emit('gameStarted', code);
    console.log('Player joined game:', code);
  });

  socket.on('disconnect', () => {
    console.log('A player disconnected:', socket.id);
    const code = socket.gameCode;
    if (code && games[code]) {
      games[code].players = games[code].players.filter((id) => id !== socket.id);
      if (games[code].players.length === 0) {
        delete games[code];
      }
    }
  });
});

const PORT = process.env.PORT || 3000;
server.listen(PORT, () => {
  console.log(`Server running on http://localhost:${PORT}`);
});