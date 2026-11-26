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

let lockId = null;
let lockColors = [];
let lockValues = [];

// ---------- Sounds (made by the browser, no files needed) ----------
let audioCtx = null;
let muted = false;

function beep(freq, start, dur, type, vol) {
  if (muted) return;
  if (!audioCtx) audioCtx = new (window.AudioContext || window.webkitAudioContext)();
  if (audioCtx.state === 'suspended') audioCtx.resume();
  const t = audioCtx.currentTime + start;
  const osc = audioCtx.createOscillator();
  const gain = audioCtx.createGain();
  osc.type = type || 'sine';
  osc.frequency.value = freq;
  gain.gain.setValueAtTime(vol || 0.15, t);
  gain.gain.exponentialRampToValueAtTime(0.001, t + dur);
  osc.connect(gain);
  gain.connect(audioCtx.destination);
  osc.start(t);
  osc.stop(t + dur);
}

const sounds = {
  click: () => beep(600, 0, 0.06, 'square', 0.05),
  wrong: () => { beep(220, 0, 0.15, 'sawtooth', 0.12); beep(150, 0.15, 0.25, 'sawtooth', 0.12); },
  unlock: () => { beep(523, 0, 0.12); beep(659, 0.12, 0.12); beep(784, 0.24, 0.25); },
  win: () => { [523, 659, 784, 1047].forEach((f, i) => beep(f, i * 0.15, 0.35, 'triangle', 0.18)); },
};

document.getElementById('btn-mute').addEventListener('click', () => {
  muted = !muted;
  document.getElementById('btn-mute').innerHTML = muted ? '&#128263;' : '&#128266;';
});

// ---------- Background music (a real file: sounds/background.mp3) ----------
const music = document.getElementById('music');
music.volume = 0.25;
let musicOn = true;

// Browsers only allow sound after a click, so we try on every early click
function startMusic() {
  if (musicOn && music.paused) music.play().catch(() => {});
}

document.getElementById('btn-music').addEventListener('click', () => {
  musicOn = !musicOn;
  if (musicOn) {
    music.play().catch(() => {});
  } else {
    music.pause();
  }
  document.getElementById('btn-music').classList.toggle('off', !musicOn);
});

// ---------- Fullscreen ----------
document.getElementById('btn-fullscreen').addEventListener('click', () => {
  if (document.fullscreenElement) {
    document.exitFullscreen();
  } else {
    document.documentElement.requestFullscreen();
  }
});

// ---------- Timer ----------
let timerStart = 0;
let timerInterval = null;

function formatTime(totalSeconds) {
  const mins = Math.floor(totalSeconds / 60);
  const secs = String(totalSeconds % 60).padStart(2, '0');
  return mins + ':' + secs;
}

function updateTimer() {
  const seconds = Math.floor((Date.now() - timerStart) / 1000);
  document.getElementById('timer').textContent = formatTime(seconds);
}

function stopTimer() {
  if (timerInterval) {
    clearInterval(timerInterval);
    timerInterval = null;
  }
}

function startTimer(elapsedSeconds) {
  stopTimer();
  timerStart = Date.now() - (elapsedSeconds || 0) * 1000;
  updateTimer();
  timerInterval = setInterval(updateTimer, 500);
}

// ---------- Lobby ----------
function joinGame() {
  startMusic();
  const code = document.getElementById('input-code').value.toUpperCase();
  socket.emit('joinGame', code);
}

document.getElementById('btn-start').addEventListener('click', () => {
  startMusic();
  showScreen('start');
});

document.getElementById('btn-create').addEventListener('click', () => {
  startMusic();
  socket.emit('createGame');
});

document.getElementById('btn-join').addEventListener('click', joinGame);

document.getElementById('input-code').addEventListener('keydown', (e) => {
  if (e.key === 'Enter') joinGame();
});

socket.on('gameCreated', (code) => {
  document.getElementById('code-display').textContent = code;
  showScreen('waiting');
});

socket.on('errorMessage', (msg) => {
  document.getElementById('error').textContent = msg;
});

// ---------- Panel helpers ----------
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
    c.addEventListener('click', () => {
      sounds.click();
      socket.emit('tapCircle', { id: lockId, index: i });
    });
    row.appendChild(c);
  });
}

function closePanel() {
  document.getElementById('panel').style.display = 'none';
  document.getElementById('panel-body').innerHTML = '';
  lockId = null;
}

// Escape closes the panel
document.addEventListener('keydown', (e) => {
  if (e.key === 'Escape') closePanel();
});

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
    hotspot.addEventListener('click', () => {
      sounds.click();
      socket.emit('clickObject', obj.id);
    });
    roomDiv.appendChild(hotspot);
  });
}

// The room name that fades in and out when you enter a room
function showBanner(text) {
  const banner = document.getElementById('banner');
  banner.textContent = text;
  banner.classList.remove('show');
  void banner.offsetWidth;          // restarts the animation
  banner.classList.add('show');
}

function enterRoom(roomNumber, room, elapsed) {
  document.getElementById('room-num').textContent = roomNumber;
  document.getElementById('complete').style.display = 'none';
  closePanel();
  buildRoom(room);
  showBanner(room.name);
  startTimer(elapsed);
}

socket.on('gameStarted', ({ code, playerIndex, roomNumber, room, elapsed }) => {
  document.getElementById('code-game').textContent = code;
  document.getElementById('player-label').textContent = 'Player ' + (playerIndex + 1);
  myIndex = playerIndex;
  showScreen('game');
  enterRoom(roomNumber, room, elapsed);
});

socket.on('roomLoaded', ({ roomNumber, room, elapsed }) => {
  enterRoom(roomNumber, room, elapsed);
});

document.getElementById('btn-next').addEventListener('click', () => {
  socket.emit('nextRoom');
});

document.getElementById('btn-again').addEventListener('click', () => {
  socket.emit('playAgain');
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
    input.id = 'code-input';
    input.maxLength = 20;
    input.placeholder = p.placeholder || 'Passcode';
    const btn = el('button', '', p.button || 'Unlock');
    const msg = el('p', 'error');
    msg.id = 'code-msg';

    const submit = () => socket.emit('submitCode', { id: p.id, code: input.value });
    btn.addEventListener('click', submit);
    input.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') submit();
    });
    // Typing again clears the error
    input.addEventListener('input', () => {
      msg.textContent = '';
      input.classList.remove('wrong');
    });
    body.append(input, btn, msg);

  } else if (p.kind === 'phoneOpen') {
    sounds.unlock();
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

  // Put the cursor in the text box so the player can type right away
  const firstInput = body.querySelector('input');
  if (firstInput) firstInput.focus();
});

socket.on('wrongCode', () => {
  sounds.wrong();
  const msg = document.getElementById('code-msg');
  if (msg) msg.textContent = 'Wrong passcode.';
  const input = document.getElementById('code-input');
  if (input) {
    input.classList.remove('shake');
    void input.offsetWidth;         // restarts the animation
    input.classList.add('shake', 'wrong');
  }
});

socket.on('lockUpdate', ({ id, values }) => {
  if (id !== lockId) return;
  lockValues = values;
  drawCircles();
});

socket.on('roomComplete', ({ roomNumber, isLast, seconds }) => {
  closePanel();
  sounds.win();
  const title = document.getElementById('complete-title');
  const text = document.getElementById('complete-text');
  const next = document.getElementById('btn-next');
  const again = document.getElementById('btn-again');

  if (isLast) {
    stopTimer();
    document.getElementById('timer').textContent = formatTime(seconds);
    title.textContent = 'Congratulations!';
    text.textContent =
      'You escaped all the rooms. Congrats, you escaped ISI! Total time: ' +
      formatTime(seconds) + '. Would you like to play again?';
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

document.getElementById('panel-close').addEventListener('click', closePanel);

// ---------- Chat ----------
let myIndex = 0;
let unread = 0;

function chatIsOpen() {
  return document.getElementById('chat').style.display !== 'none';
}

function setBadge() {
  const badge = document.getElementById('chat-badge');
  badge.textContent = unread;
  badge.style.display = unread > 0 ? 'inline-block' : 'none';
}

function toggleChat() {
  const chat = document.getElementById('chat');
  if (chatIsOpen()) {
    chat.style.display = 'none';
  } else {
    chat.style.display = 'flex';
    unread = 0;
    setBadge();
    const list = document.getElementById('chat-messages');
    list.scrollTop = list.scrollHeight;
    document.getElementById('chat-input').focus();
  }
}

function sendChat() {
  const input = document.getElementById('chat-input');
  const text = input.value.trim();
  if (!text) return;
  socket.emit('chatMessage', text);
  input.value = '';
}

document.getElementById('btn-chat').addEventListener('click', toggleChat);
document.getElementById('chat-send').addEventListener('click', sendChat);
document.getElementById('chat-input').addEventListener('keydown', (e) => {
  if (e.key === 'Enter') sendChat();
  if (e.key === 'Escape') {
    e.stopPropagation();          // do not also close the puzzle panel
    toggleChat();
  }
});

socket.on('chatMessage', ({ from, text }) => {
  const mine = from === myIndex;
  const line = el('div', mine ? 'chat-line mine' : 'chat-line');
  line.appendChild(el('b', '', mine ? 'You: ' : 'Player ' + (from + 1) + ': '));
  line.appendChild(document.createTextNode(text));
  const list = document.getElementById('chat-messages');
  list.appendChild(line);
  list.scrollTop = list.scrollHeight;

  if (!mine) {
    sounds.click();
    if (!chatIsOpen()) {
      unread++;
      setBadge();
    }
  }
});

// ---------- The other player left ----------
socket.on('friendLeft', () => {
  stopTimer();
  closePanel();
  document.getElementById('left-overlay').style.display = 'block';
});

document.getElementById('btn-menu').addEventListener('click', () => {
  location.reload();
});