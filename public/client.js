const socket = io();

socket.on('connect', () => {
    document.getElementById('status').textContent = 'Connected! Your id: ' + socket.id;
});