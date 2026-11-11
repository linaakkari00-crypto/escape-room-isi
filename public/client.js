const socket = io();

const screens = {
  start: document.getElementById('screen-start'),
  waiting: document.getElementById('screen-waiting'),
  game: document.getElementById('screen-game'),
};

function showScreen(name) {
  for (const key in screens) {
    screens[key].style.display = key === name ? 'block' : 'none';
  }
}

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

socket.on('gameStarted', (code) => {
  document.getElementById('code-game').textContent = code;
  showScreen('game');
});

socket.on('errorMessage', (msg) => {
  document.getElementById('error').textContent = msg;
});