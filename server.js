const express = require('express');
const http = require('http');
const fs = require('fs');
const path = require('path');
const { Server } = require('socket.io');

const app = express();
const server = http.createServer(app);
const io = new Server(server);

app.use(express.static('public'));

const games = {};

function loadRoom(number) {
  const file = path.join(__dirname, 'rooms', `room${number}.json`);
  return JSON.parse(fs.readFileSync(file, 'utf8'));
}

function newState(room) {
  const lock = room.objects.find((o) => o.type === 'colorlock');
  return {
    phoneUnlocked: false,
    doorOpen: false,
    lockValues: lock ? Array(lock.solution.length).fill(0) : [],
  };
}

// Only send the client what it needs (no secrets)
function publicRoom(room) {
  return {
    name: room.name,
    background: room.background,
    objects: room.objects.map((o) => ({
      id: o.id, label: o.label, x: o.x, y: o.y, w: o.w, h: o.h,
    })),
  };
}

// Is this object restricted to a different player?
function canUse(obj, playerIndex) {
  return obj.onlyPlayer === undefined || obj.onlyPlayer === playerIndex;
}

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
    const room = loadRoom(1);
    games[code] = {
      players: [socket.id],
      roomNumber: 1,
      room,
      state: newState(room),
    };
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

    game.players.forEach((id, index) => {
      io.to(id).emit('gameStarted', {
        code,
        playerIndex: index,
        room: publicRoom(game.room),
      });
    });
    console.log('Player joined game:', code);
  });

  // A player clicked an object in the room
  socket.on('clickObject', (objectId) => {
    const game = games[socket.gameCode];
    if (!game) return;
    const playerIndex = game.players.indexOf(socket.id);
    const obj = game.room.objects.find((o) => o.id === objectId);
    if (!obj) return;

    if (!canUse(obj, playerIndex)) {
      socket.emit('showPanel', { kind: 'text', title: obj.label, text: obj.otherText });
      return;
    }

    if (obj.type === 'closeup') {
      socket.emit('showPanel', {
        kind: 'closeup', title: obj.label, image: obj.image,
        caption: obj.caption, labels: obj.labels || [],
      });
    } else if (obj.type === 'keypad') {
      if (game.state.phoneUnlocked) {
        socket.emit('showPanel', {
          kind: 'phoneOpen', title: obj.label, image: obj.image, reveal: obj.reveal,
        });
      } else {
        socket.emit('showPanel', {
          kind: 'keypad', title: obj.label, image: obj.image, hint: obj.hint,
        });
      }
    } else if (obj.type === 'colorlock') {
      socket.emit('showPanel', {
        kind: 'colorlock', title: obj.label, image: obj.image,
        colors: obj.colors, values: game.state.lockValues,
      });
    } else {
      socket.emit('showPanel', { kind: 'text', title: obj.label, text: obj.defaultText });
    }
  });

  // A player typed a passcode on the phone
  socket.on('submitCode', (code) => {
    const game = games[socket.gameCode];
    if (!game) return;
    const playerIndex = game.players.indexOf(socket.id);
    const phone = game.room.objects.find((o) => o.type === 'keypad');
    if (!phone || !canUse(phone, playerIndex)) return;

    if (String(code).trim() === phone.solution) {
      game.state.phoneUnlocked = true;
      socket.emit('showPanel', {
        kind: 'phoneOpen', title: phone.label, image: phone.image, reveal: phone.reveal,
      });
    } else {
      socket.emit('wrongCode');
    }
  });

  // A player tapped a circle on the door lock
  socket.on('tapCircle', (index) => {
    const game = games[socket.gameCode];
    if (!game || game.state.doorOpen) return;
    const lock = game.room.objects.find((o) => o.type === 'colorlock');
    if (!lock) return;

    const values = game.state.lockValues;
    if (!Number.isInteger(index) || index < 0 || index >= values.length) return;

    // 0 = empty, 1..N = colors
    values[index] = (values[index] + 1) % (lock.colors.length + 1);
    io.to(socket.gameCode).emit('lockUpdate', values);

    if (values.join('') === lock.solution) {
      game.state.doorOpen = true;
      io.to(socket.gameCode).emit('roomComplete');
    }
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