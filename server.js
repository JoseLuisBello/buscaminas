const express = require("express");
const http = require("http");
const { Server } = require("socket.io");

const app = express();
const server = http.createServer(app);
const io = new Server(server);

app.use(express.static("public"));

const rooms = {};

const levels = {
  easy: { size: 10, mines: 10 },
  medium: { size: 14, mines: 25 },
  hard: { size: 18, mines: 45 }
};

function generateBoard(size, mines) {
  const board = Array.from({ length: size }, () => Array(size).fill(0));
  let placed = 0;
  while (placed < mines) {
    const r = Math.floor(Math.random() * size);
    const c = Math.floor(Math.random() * size);
    if (board[r][c] === 0) {
      board[r][c] = 9;
      placed++;
    }
  }
  for (let r = 0; r < size; r++) {
    for (let c = 0; c < size; c++) {
      if (board[r][c] === 9) continue;
      let count = 0;
      for (let dr = -1; dr <= 1; dr++) {
        for (let dc = -1; dc <= 1; dc++) {
          if (dr === 0 && dc === 0) continue;
          const nr = r + dr, nc = c + dc;
          if (nr >= 0 && nr < size && nc >= 0 && nc < size && board[nr][nc] === 9) count++;
        }
      }
      board[r][c] = count;
    }
  }
  return board;
}

function floodFill(board, revealed, r, c, size) {
  const queue = [[r, c]];
  const cells = [];
  while (queue.length) {
    const [cr, cc] = queue.shift();
    const idx = cr * size + cc;
    if (revealed.has(idx)) continue;
    revealed.add(idx);
    const val = board[cr][cc];
    cells.push({ r: cr, c: cc, value: val });
    if (val === 0) {
      for (let dr = -1; dr <= 1; dr++) {
        for (let dc = -1; dc <= 1; dc++) {
          if (dr === 0 && dc === 0) continue;
          const nr = cr + dr, nc = cc + dc;
          if (nr >= 0 && nr < size && nc >= 0 && nc < size && !revealed.has(nr * size + nc)) {
            queue.push([nr, nc]);
          }
        }
      }
    }
  }
  return cells;
}

function getOpponent(room, playerId) {
  return Object.keys(room.players).find(id => id !== playerId);
}

function checkAllMinesFlagged(room, pid) {
  const board = room.boards[pid];
  const flags = room.flags[pid];
  const size = room.size;
  let mineCount = 0;
  let flaggedMines = 0;

  for (let r = 0; r < size; r++) {
    for (let c = 0; c < size; c++) {
      const idx = r * size + c;
      if (board[r][c] === 9) {
        mineCount++;
        if (flags.has(idx)) flaggedMines++;
      }
    }
  }

  return flaggedMines === mineCount && flags.size === mineCount;
}

function determineWinnerByTime(room) {
  const pids = Object.keys(room.players);
  if (pids.length !== 2) return null;

  const [p1, p2] = pids;

  // Verificar si alguien ya ganó
  const completed1 = room.revealed[p1].size >= room.size * room.size - room.mines;
  const completed2 = room.revealed[p2].size >= room.size * room.size - room.mines;
  const flaggedAll1 = checkAllMinesFlagged(room, p1);
  const flaggedAll2 = checkAllMinesFlagged(room, p2);

  if (completed1 || flaggedAll1) return { winner: p1, loser: p2, reason: "Victoria previa (completado o banderas)" };
  if (completed2 || flaggedAll2) return { winner: p2, loser: p1, reason: "Victoria previa (completado o banderas)" };

  const score1 = room.scores[p1] || 0;
  const score2 = room.scores[p2] || 0;

  if (score1 === 0 && score2 === 0) {
    return { winner: null, loser: null, reason: "¡Tiempo agotado! Ambos tienen 0 puntos → ¡EMPATE TÉCNICO, AMBOS PIERDEN!" };
  }

  if (score1 > score2) {
    return { winner: p1, loser: p2, reason: `Tiempo agotado. Más puntos: ${score1} vs ${score2}` };
  } else if (score2 > score1) {
    return { winner: p2, loser: p1, reason: `Tiempo agotado. Más puntos: ${score2} vs ${score1}` };
  } else {
    const winner = Math.random() > 0.5 ? p1 : p2;
    const loser = winner === p1 ? p2 : p1;
    return { winner, loser, reason: `Tiempo agotado. Empate en puntos (${score1}), ganador aleatorio` };
  }
}

function endGame(roomId, winnerId, loserId, reason) {
  const room = rooms[roomId];
  if (!room) return;

  if (room.timer) {
    clearInterval(room.timer);
    room.timer = null;
  }

  const winnerName = winnerId ? room.players[winnerId] || "Desconocido" : "Nadie";
  const loserName = loserId ? room.players[loserId] || "Desconocido" : "Nadie";

  console.log(`[Server] Emitiendo gameOver para room ${roomId}: ${winnerName} vs ${loserName}, motivo: ${reason}`);
  io.to(roomId).emit('gameOver', { winnerName, loserName, reason });
}

io.on("connection", socket => {
  console.log("Jugador conectado:", socket.id);
    // Función para emitir salas esperando rival
  function emitWaitingRooms() {
    const waitingRooms = [];
    for (const roomId in rooms) {
      const room = rooms[roomId];
      if (Object.keys(room.players).length === 1) {
        const playerId = Object.keys(room.players)[0];
        const playerName = room.players[playerId];
        const level = getLevelFromConfig(room.size, room.mines); // Función auxiliar abajo
        waitingRooms.push({
          roomId,
          playerName,
          level,
          levelText: level.charAt(0).toUpperCase() + level.slice(1)
        });
      }
    }
    io.emit('waitingRooms', waitingRooms); // Emitir a todos los clientes
  }

  // Función auxiliar para obtener el nivel desde size/mines
  function getLevelFromConfig(size, mines) {
    if (size === 10 && mines === 10) return 'easy';
    if (size === 14 && mines === 25) return 'medium';
    if (size === 18 && mines === 45) return 'hard';
    return 'easy';
  }

  // Emitir cuando alguien se une
  socket.on("joinRoom", ({ roomId, name, level }) => {
    // ... tu código existente ...

    // Después de unirse, emitir actualización
    emitWaitingRooms();
  });

  // Emitir también cuando alguien abandona o se desconecta
  socket.on("disconnect", () => {
    // ... tu código existente ...
    emitWaitingRooms();
  });

  socket.on('abandonSeries', ({ roomId }) => {
    // ... tu código existente ...
    emitWaitingRooms();
  });

  socket.on('nextRound', ({ roomId }) => {
    // ... tu código existente ...
    emitWaitingRooms(); // Por si la sala vuelve a tener 1 jugador
  });

  // Emitir al conectar a rooms.html
  socket.on('requestWaitingRooms', () => {
    emitWaitingRooms();
  });
  
  socket.on("joinRoom", ({ roomId, name, level }) => {
    socket.join(roomId);

    if (!rooms[roomId]) {
      const cfg = levels[level] || levels.easy;
      rooms[roomId] = {
        players: {},
        boards: {},
        revealed: {},
        flags: {},
        alive: {},
        scores: {},
        size: cfg.size,
        mines: cfg.mines,
        timer: null,
        timeLeft: 60
      };
    }

    const room = rooms[roomId];

    room.players[socket.id] = name;
    room.boards[socket.id] = generateBoard(room.size, room.mines);
    room.revealed[socket.id] = new Set();
    room.flags[socket.id] = new Set();
    room.alive[socket.id] = true;
    room.scores[socket.id] = 0;

    socket.emit('init', { rows: room.size, cols: room.size, mines: room.mines });

    emitPlayers(roomId);

    if (Object.keys(room.players).length === 2 && !room.timer) {
      room.timeLeft = 60;
      room.timer = setInterval(() => {
        room.timeLeft--;
        io.to(roomId).emit('timerUpdate', room.timeLeft);

        if (room.timeLeft <= 0) {
          console.log(`[Server] Tiempo agotado en room ${roomId}`);
          const result = determineWinnerByTime(room);
          if (result) {
            endGame(roomId, result.winner, result.loser, result.reason);
          }
        }
      }, 1000);

      console.log(`[Server] Iniciando partida en room ${roomId}`);
      io.to(roomId).emit('start');
    }
  });

  function emitPlayers(roomId) {
    const room = rooms[roomId];
    if (!room) return;
    const playersData = Object.keys(room.players).map(id => ({
      name: room.players[id],
      alive: room.alive[id],
      score: room.scores[id] || 0
    }));
    console.log(`[Server] Emitiendo players para room ${roomId}:`, playersData);
    io.to(roomId).emit('players', playersData);
  }

  socket.on('reveal', ({ roomId, idx }) => {
    const room = rooms[roomId];
    if (!room || !room.alive[socket.id]) return;

    const r = Math.floor(idx / room.size);
    const c = idx % room.size;
    const val = room.boards[socket.id][r][c];

    if (val === 9) {
      room.alive[socket.id] = false;
      const opponent = getOpponent(room, socket.id);
      endGame(roomId, opponent, socket.id, "Tocado una mina");
      return;
    }

    const cells = floodFill(room.boards[socket.id], room.revealed[socket.id], r, c, room.size);
    room.scores[socket.id] = (room.scores[socket.id] || 0) + cells.length;

    socket.emit('revealResult', { cells });
    emitPlayers(roomId);

    if (room.revealed[socket.id].size >= room.size * room.size - room.mines) {
      const opponent = getOpponent(room, socket.id);
      endGame(roomId, socket.id, opponent, "Tablero completado primero");
    }
  });

  socket.on('flag', ({ roomId, idx, toggle }) => {
    const room = rooms[roomId];
    if (!room || !room.alive[socket.id]) return;

    if (toggle) {
      room.flags[socket.id].add(idx);
    } else {
      room.flags[socket.id].delete(idx);
    }

    const flagsUsed = room.flags[socket.id].size;
    const flagsRemaining = room.mines - flagsUsed;
    socket.emit('flagUpdate', { count: flagsRemaining });

    emitPlayers(roomId);

    if (checkAllMinesFlagged(room, socket.id)) {
      const opponent = getOpponent(room, socket.id);
      endGame(roomId, socket.id, opponent, "Todas las minas descubiertas (bandereadas correctamente)");
    }
  });

  socket.on('chat', ({ roomId, message }) => {
    const name = rooms[roomId]?.players[socket.id] || "Anónimo";
    io.to(roomId).emit('chat', { from: name, text: message });
  });

  socket.on('nextRound', ({ roomId }) => {
    const room = rooms[roomId];
    if (!room) return;

    Object.keys(room.players).forEach(pid => {
      room.boards[pid] = generateBoard(room.size, room.mines);
      room.revealed[pid] = new Set();
      room.flags[pid] = new Set();
      room.alive[pid] = true;
      room.scores[pid] = 0;
    });

    room.timeLeft = 60;
    if (room.timer) clearInterval(room.timer);
    room.timer = setInterval(() => {
      room.timeLeft--;
      io.to(roomId).emit('timerUpdate', room.timeLeft);
      if (room.timeLeft <= 0) {
        console.log(`[Server] Tiempo agotado en room ${roomId}`);
        const result = determineWinnerByTime(room);
        if (result) {
          endGame(roomId, result.winner, result.loser, result.reason);
        }
      }
    }, 1000);

    io.to(roomId).emit('nextRoundStart');
    io.to(roomId).emit('start');
    emitPlayers(roomId);
  });

  socket.on('abandonSeries', ({ roomId }) => {
    const room = rooms[roomId];
    if (room) {
      clearInterval(room.timer);
      delete rooms[roomId];
    }
    io.to(roomId).emit('seriesAbandoned');
  });

  socket.on("disconnect", () => {
    console.log("Jugador desconectado:", socket.id);
    for (const roomId in rooms) {
      const room = rooms[roomId];
      if (room.players[socket.id]) {
        const opponent = getOpponent(room, socket.id);
        if (opponent) {
          io.to(opponent).emit('opponentDisconnected');
        }
        clearInterval(room.timer);
        delete rooms[roomId];
        break;
      }
    }
  });
});

const PORT = process.env.PORT || 3000;
server.listen(PORT, () => console.log(`Servidor activo en http://localhost:${PORT}`));