const socket = io();

const screens = {
  welcome: document.getElementById('screen-welcome'),
  start: document.getElementById('screen-start'),
  waiting: document.getElementById('screen-waiting'),
  game: document.getElementById('screen-game'),
};

const bodyClass = {
  welcome: 'welcome',
  start: 'lobby',
  waiting: 'lobby',
  game: 'ingame',
};

function showScreen(name) {
  for (const key in screens) {
    screens[key].style.display = key === name ? 'block' : 'none';
  }
  document.body.className = bodyClass[name];
}

// ---------- Lobby ----------
document.getElementById('btn-start').addEventListener('click', () => {
  showScreen('start');
});

document.getElementById('btn-create').addEventListener('click', () => {
  socket.emit('createGame');
});

document.getElementById('btn-join').addEventListener('click', () => {
  const code = document.getElementById('input-code').value.toUpperCase();
  socket.emit('joinGame', code);
});

socket.on('gameCreated', (code) => {
  document.getElementById('code-display').textContent = code;
  showScreen('waiting');
});

socket.on('errorMessage', (msg) => {
  document.getElementById('error').textContent = msg;
});

// ---------- Panel helpers ----------
let lockId = null;
let lockColors = [];
let lockValues = [];

function el(tag, className, text) {
  const e = document.createElement(tag);
  if (className) e.className = className;
  if (text) e.textContent = text;
  return e;
}

function addImage(parent, src, labels) {
  const wrap = el('div', 'img-wrap');
  const img = document.createElement('img');
  img.src = src;
  wrap.appendChild(img);
  (labels || []).forEach((l) => {
    const tag = el('span', 'img-label', l.text);
    tag.style.color = l.color || 'black';
    tag.style.left = l.x + '%';
    tag.style.top = l.y + '%';
    wrap.appendChild(tag);
  });
  parent.appendChild(wrap);
  return wrap;
}

function drawCircles() {
  const row = document.getElementById('circles');
  if (!row) return;
  row.innerHTML = '';
  lockValues.forEach((v, i) => {
    const c = el('div', 'circle');
    c.style.background = v === 0 ? '#dddddd' : lockColors[v - 1];
    c.addEventListener('click', () => socket.emit('tapCircle', { id: lockId, index: i }));
    row.appendChild(c);
  });
}

function closePanel() {
  document.getElementById('panel').style.display = 'none';
  document.getElementById('panel-body').innerHTML = '';
  lockId = null;
}

// ---------- Room ----------
function buildRoom(room) {
  const roomDiv = document.getElementById('room');
  roomDiv.innerHTML = '';
  roomDiv.style.backgroundImage = `url(${room.background})`;

  room.objects.forEach((obj) => {
    const hotspot = document.createElement('div');
    hotspot.className = 'hotspot';
    hotspot.style.left = obj.x + '%';
    hotspot.style.top = obj.y + '%';
    hotspot.style.width = obj.w + '%';
    hotspot.style.height = obj.h + '%';
    hotspot.addEventListener('click', () => socket.emit('clickObject', obj.id));
    roomDiv.appendChild(hotspot);
  });
}

function enterRoom(roomNumber, room) {
  document.getElementById('room-num').textContent = roomNumber;
  document.getElementById('complete').style.display = 'none';
  closePanel();
  buildRoom(room);
}

socket.on('gameStarted', ({ code, playerIndex, roomNumber, room }) => {
  document.getElementById('code-game').textContent = code;
  document.getElementById('player-label').textContent = 'Player ' + (playerIndex + 1);
  enterRoom(roomNumber, room);
  showScreen('game');
});

socket.on('roomLoaded', ({ roomNumber, room }) => {
  enterRoom(roomNumber, room);
});

document.getElementById('btn-next').addEventListener('click', () => {
  socket.emit('nextRoom');
});

// ---------- Panel ----------
socket.on('showPanel', (p) => {
  document.getElementById('panel-title').textContent = p.title;
  const body = document.getElementById('panel-body');
  body.innerHTML = '';
  lockId = null;

  if (p.kind === 'text') {
    body.appendChild(el('p', '', p.text));

  } else if (p.kind === 'closeup') {
    const wrap = addImage(body, p.image, p.labels);

    // Optional: a clickable area on the picture that shows typed text
    if (p.zoom) {
      const spot = el('div', 'zoom-spot');
      spot.style.left = p.zoom.x + '%';
      spot.style.top = p.zoom.y + '%';
      spot.style.width = p.zoom.w + '%';
      spot.style.height = p.zoom.h + '%';

      const note = el('div', 'typed-note');
      note.style.display = 'none';
      if (p.zoom.title) note.appendChild(el('h4', '', p.zoom.title));
      note.appendChild(el('p', '', p.zoom.text));
      note.appendChild(el('small', '', 'Click to go back'));

      spot.addEventListener('click', () => { note.style.display = 'block'; });
      note.addEventListener('click', () => { note.style.display = 'none'; });
      wrap.append(spot, note);
    }

    if (p.caption) body.appendChild(el('p', '', p.caption));
  } else if (p.kind === 'keypad') {
    addImage(body, p.image);
    body.appendChild(el('p', '', (p.lockedText || 'The phone is locked.') + ' ' + (p.hint || '')));
    const input = el('input');
    input.maxLength = 10;
    input.placeholder = p.placeholder || 'Passcode';
    const btn = el('button', '', p.button || 'Unlock');
    const msg = el('p', 'error');
    msg.id = 'code-msg';
    btn.addEventListener('click', () =>
      socket.emit('submitCode', { id: p.id, code: input.value }));
    body.append(input, btn, msg);

  } else if (p.kind === 'phoneOpen') {
    if (p.revealImage) {
      body.appendChild(el('p', '', p.openText || 'The screen shows:'));
      addImage(body, p.revealImage);
    } else {
      addImage(body, p.image);
      body.appendChild(el('p', '', p.openText || 'The phone unlocks. The screen shows:'));
      body.appendChild(el('h2', 'phone-code', p.reveal));
    }

  } else if (p.kind === 'colorlock') {
    addImage(body, p.image);
    lockId = p.id;
    lockColors = p.colors;
    lockValues = p.values;
    const row = el('div', 'circles');
    row.id = 'circles';
    body.appendChild(row);
    drawCircles();
    body.appendChild(el('p', '', 'Tap each circle to change its color.'));
  }

  document.getElementById('panel').style.display = 'block';
});

socket.on('wrongCode', () => {
  const msg = document.getElementById('code-msg');
  if (msg) msg.textContent = 'Wrong passcode.';
});

socket.on('lockUpdate', ({ id, values }) => {
  if (id !== lockId) return;
  lockValues = values;
  drawCircles();
});

socket.on('roomComplete', ({ roomNumber, isLast, seconds }) => {
  closePanel();
  const title = document.getElementById('complete-title');
  const text = document.getElementById('complete-text');
  const next = document.getElementById('btn-next');
  const again = document.getElementById('btn-again');

  if (isLast) {
    const mins = Math.floor(seconds / 60);
    const secs = String(seconds % 60).padStart(2, '0');
    title.textContent = 'Congratulations!';
    text.textContent =
      'You escaped all the rooms. Congrats, you escaped ISI! Total time: ' +
      mins + ':' + secs + '. Would you like to play again?';
    next.style.display = 'none';
    again.style.display = 'inline-block';
  } else {
    const messages = {
      1: 'You escaped the first room! You still have two more to go.',
      2: 'You escaped the second room! You still have one more to go.',
    };
    title.textContent = 'Room escaped!';
    text.textContent = messages[roomNumber] || 'You escaped this room! Keep going.';
    next.style.display = 'inline-block';
    again.style.display = 'none';
  }
  document.getElementById('complete').style.display = 'block';
});

document.getElementById('btn-again').addEventListener('click', () => {
  socket.emit('playAgain');
});

document.getElementById('panel-close').addEventListener('click', closePanel);
