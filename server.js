const express = require('express');
const http = require('http');
const { Server } = require('socket.io');
const path = require('path');
const app = express();
const server = http.createServer(app);
const io = new Server(server, { cors: { origin: '*' } });
app.use(express.static(__dirname));
app.get('/health', (_req, res) => res.json({ ok: true, game: 'Ability Chess' }));
const rooms = new Map();
const makeCode = () => { let c; do { c = Math.random().toString(36).slice(2, 8).toUpperCase(); } while (rooms.has(c)); return c; };
function snapshot(room) { return { code: room.code, players: room.players.length, state: room.state, clocks: room.clocks }; }
io.on('connection', socket => {
  socket.on('room:create', data => {
    const code = makeCode();
    const room = { code, players: [socket.id], state: null, clocks: { w: Number(data?.time || 0), b: Number(data?.time || 0) }, increment: Number(data?.increment || 0) };
    rooms.set(code, room); socket.join(code); socket.data.room = code; socket.data.color = 'w';
    socket.emit('room:created', { code, color: 'w', time: Number(data?.time || 0), increment: room.increment });
  });
  socket.on('room:join', ({ code }) => {
    code = String(code || '').trim().toUpperCase(); const room = rooms.get(code);
    if (!room) return socket.emit('room:error', 'Room not found. Check the code and try again.');
    if (room.players.length >= 2) return socket.emit('room:error', 'This room already has two players.');
    room.players.push(socket.id); socket.join(code); socket.data.room = code; socket.data.color = 'b';
    socket.emit('room:joined', { code, color: 'b', players: 2, state: room.state, clocks: room.clocks, time: room.clocks.w, increment: room.increment });
    io.to(code).emit('room:update', { ...snapshot(room), from: socket.id });
  });
  socket.on('game:state', ({ room: code, state, clocks }) => {
    const room = rooms.get(String(code || '').toUpperCase());
    if (!room || !room.players.includes(socket.id)) return;
    // The game client enforces legal turns; the server relays the shared position to both players.
    room.state = state; room.clocks = clocks || room.clocks;
    socket.to(room.code).emit('game:state', { state, clocks: room.clocks, from: socket.id });
  });
  socket.on('game:result', ({ room: code, text }) => { const room = rooms.get(String(code || '').toUpperCase()); if (room && room.players.includes(socket.id)) io.to(room.code).emit('game:result', { text: String(text || 'Game finished.') }); });
  socket.on('game:draw', ({ room: code }) => { const room = rooms.get(String(code || '').toUpperCase()); if (room && room.players.includes(socket.id)) socket.to(room.code).emit('game:draw-offer'); });
  socket.on('disconnect', () => {
    const code = socket.data.room, room = code && rooms.get(code); if (!room) return;
    room.players = room.players.filter(id => id !== socket.id);
    io.to(code).emit('room:update', { ...snapshot(room), disconnected: true });
    if (!room.players.length) rooms.delete(code);
  });
});
const port = process.env.PORT || 3000;
server.listen(port, '0.0.0.0', () => console.log(`Ability Chess running at http://localhost:${port}`));
