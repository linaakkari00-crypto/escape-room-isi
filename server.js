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

// ---------- Rooms ----------
function roomFile(number) {
  return path.join(__dirname, 'rooms', `room${number}.json`);
}
function roomExists(number) {
  return fs.existsSync(roomFile(number));
}
function loadRoom(number) {
  return JSON.parse(fs.readFileSync(roomFile(number), 'utf8'));
}

// Each puzzle object gets its own state, stored by object id
function newObjectStates(room) {
  const states = {};
  room.objects.forEach((o) => {
    if (o.type === 'keypad') states[o.id] = { unlocked: false };
    if (o.type === 'colorlock') states[o.id] = { values: Array(o.solution.length).fill(0) };
  });
  return states;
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

function startRoom(game, number) {
  game.roomNumber = number;
  game.room = loadRoom(number);
  game.objStates = newObjectStates(game.room);
  game.doorOpen = false;
}

// Seconds since the game started (0 if it hasn't started yet)
function elapsedSeconds(game) {
  if (!game.startTime) return 0;
  return Math.round((Date.now() - game.startTime) / 1000);
}

// Finds the object and the player making the request
function lookup(socket, objectId) {
  const game = games[socket.gameCode];
  if (!game) return {};
  const playerIndex = game.players.indexOf(socket.id);
  const obj = game.room.objects.find((o) => o.id === objectId);
  return { game, playerIndex, obj };
}

function phoneOpenPanel(obj) {
  return {
    kind: 'phoneOpen', title: obj.label, image: obj.image,
    reveal: obj.reveal, openText: obj.openText, revealImage: obj.revealImage,
  };
}

// Opens the door and tells both players the room is finished
function completeRoom(game, gameCode) {
  game.doorOpen = true;
  const isLast = !roomExists(game.roomNumber + 1);
  io.to(gameCode).emit('roomComplete', {
    roomNumber: game.roomNumber,
    isLast,
    seconds: elapsedSeconds(game),
  });
}

io.on('connection', (socket) => {
  console.log('A player connected:', socket.id);

  socket.on('createGame', () => {
    const code = generateCode();
    const game = { players: [socket.id], startTime: null };
    startRoom(game, 1);
    games[code] = game;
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
    game.startTime = Date.now();

    game.players.forEach((id, index) => {
      io.to(id).emit('gameStarted', {
        code,
        playerIndex: index,
        roomNumber: game.roomNumber,
        room: publicRoom(game.room),
        elapsed: 0,
      });
    });
    console.log('Player joined game:', code);
  });

  // A player clicked an object in the room
  socket.on('clickObject', (objectId) => {
    const { game, playerIndex, obj } = lookup(socket, objectId);
    if (!game || !obj || game.doorOpen) return;

    if (!canUse(obj, playerIndex)) {
      if (obj.otherText) {
        socket.emit('showPanel', { kind: 'text', title: obj.label, text: obj.otherText });
      }
      return;
    }

    if (obj.type === 'closeup') {
      socket.emit('showPanel', {
        kind: 'closeup', title: obj.label, image: obj.image,
        caption: obj.caption, labels: obj.labels || [], zoom: obj.zoom,
      });
    } else if (obj.type === 'keypad') {
      if (game.objStates[obj.id].unlocked) {
        socket.emit('showPanel', phoneOpenPanel(obj));
      } else {
        socket.emit('showPanel', {
          kind: 'keypad', id: obj.id, title: obj.label, image: obj.image,
          hint: obj.hint, lockedText: obj.lockedText,
          placeholder: obj.placeholder, button: obj.button,
        });
      }
    } else if (obj.type === 'colorlock') {
      socket.emit('showPanel', {
        kind: 'colorlock', id: obj.id, title: obj.label, image: obj.image,
        colors: obj.colors, values: game.objStates[obj.id].values,
      });
    } else if (obj.defaultText) {
      socket.emit('showPanel', { kind: 'text', title: obj.label, text: obj.defaultText });
    }
  });

  // A player typed a passcode or a password
  socket.on('submitCode', ({ id, code }) => {
    const { game, playerIndex, obj } = lookup(socket, id);
    if (!game || !obj || obj.type !== 'keypad' || game.doorOpen) return;
    if (!canUse(obj, playerIndex)) return;

    // Capitals and spaces don't matter: "isi escape" = "ISI ESCAPE"
    const clean = (s) => String(s).replace(/\s+/g, '').toLowerCase();
    if (clean(code) === clean(obj.solution)) {
      game.objStates[obj.id].unlocked = true;
      if (obj.exit) {
        completeRoom(game, socket.gameCode);   // this keypad is the door
      } else {
        socket.emit('showPanel', phoneOpenPanel(obj));
      }
    } else {
      socket.emit('wrongCode');
    }
  });

  // A player tapped a circle on a color lock
  socket.on('tapCircle', ({ id, index }) => {
    const { game, playerIndex, obj } = lookup(socket, id);
    if (!game || !obj || obj.type !== 'colorlock' || game.doorOpen || !canUse(obj, playerIndex)) return;

    const values = game.objStates[obj.id].values;
    if (!Number.isInteger(index) || index < 0 || index >= values.length) return;

    // 0 = empty, 1..N = colors
    values[index] = (values[index] + 1) % (obj.colors.length + 1);
    io.to(socket.gameCode).emit('lockUpdate', { id: obj.id, values });

    if (values.join('') === obj.solution && obj.exit !== false) {
      completeRoom(game, socket.gameCode);
    }
  });

  // A player clicked "Next room"
  socket.on('nextRoom', () => {
    const game = games[socket.gameCode];
    if (!game || !game.doorOpen) return;
    if (!roomExists(game.roomNumber + 1)) return;

    startRoom(game, game.roomNumber + 1);
    io.to(socket.gameCode).emit('roomLoaded', {
      roomNumber: game.roomNumber,
      room: publicRoom(game.room),
      elapsed: elapsedSeconds(game),
    });
  });

  // A player clicked "Play again" after the last room
  socket.on('playAgain', () => {
    const game = games[socket.gameCode];
    if (!game || !game.doorOpen || roomExists(game.roomNumber + 1)) return;

    startRoom(game, 1);
    game.startTime = Date.now();
    io.to(socket.gameCode).emit('roomLoaded', {
      roomNumber: 1,
      room: publicRoom(game.room),
      elapsed: 0,
    });
  });

  // A player sent a chat message: relay it to both players of the game
  socket.on('chatMessage', (text) => {
    const game = games[socket.gameCode];
    if (!game) return;
    const playerIndex = game.players.indexOf(socket.id);
    const clean = String(text).trim().slice(0, 200);
    if (!clean) return;
    io.to(socket.gameCode).emit('chatMessage', { from: playerIndex, text: clean });
  });

  socket.on('disconnect', () => {
    console.log('A player disconnected:', socket.id);
    const code = socket.gameCode;
    if (code && games[code]) {
      // Tell the other player, then close the game
      socket.to(code).emit('friendLeft');
      delete games[code];
    }
  });
});

const PORT = process.env.PORT || 3000;
server.listen(PORT, () => {
  console.log(`Server running on http://localhost:${PORT}`);
});