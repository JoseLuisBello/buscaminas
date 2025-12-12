// buscaminas.js - Con correcciones para modal y puntos
(() => {
  const socket = io();
  let rows, cols, mines;
  let revealed = new Set();
  let flags = new Set();
  let roomId = 'duel', playerName = 'Jugador', level = 'easy';
  let canInteract = false;
  let flagsLeft = 0;
  let seriesWins = { me: 0, opponent: 0 };
  let opponentName = '';

  // Elementos
  const joinBtn = document.getElementById('joinBtn');
  const roomInput = document.getElementById('roomId');
  const nameInput = document.getElementById('playerName');
  const levelSel = document.getElementById('levelSel');
  const tablero = document.getElementById('tablero');
  const timerEl = document.getElementById('timer');
  const timerPath = document.getElementById('timerPath');
  const statusEl = document.getElementById('status');
  const minasEl = document.getElementById('minas');
  const flagsEl = document.getElementById('flagsLeft');
  const msgEl = document.getElementById('msg');
  const playersList = document.getElementById('playersList');
  const chatBox = document.getElementById('chatBox');
  const chatText = document.getElementById('chatText');
  const sendChat = document.getElementById('sendChat');
  const modal = document.getElementById('gameModal');
  const modalTitle = document.getElementById('modalTitle');
  const modalMessage = document.getElementById('modalMessage');
  const modalBtn = document.getElementById('modalBtn');
  const modalContent = document.getElementById('modalContent');
  const confettiContainer = document.getElementById('confettiContainer');
  const seriesScorePanel = document.getElementById('seriesScore');
  const seriesContent = document.getElementById('seriesContent');
  const abandonBtn = document.getElementById('abandonBtn');

  const totalTime = 60;
    // Auto-unirse si viene de rooms.html
  const autoRoom = localStorage.getItem('autoJoinRoom');
  const autoLevel = localStorage.getItem('autoJoinLevel');
  if (autoRoom && autoLevel) {
    roomId = autoRoom;
    level = autoLevel;
    roomInput.value = roomId;
    levelSel.value = level;

    // Limpiar para no repetir
    localStorage.removeItem('autoJoinRoom');
    localStorage.removeItem('autoJoinLevel');

    // Auto-unirse después de cargar
    setTimeout(() => {
      playerName = nameInput.value.trim() || 'Jugador';
      socket.emit('joinRoom', { roomId, name: playerName, level });
      statusEl.textContent = 'Uniéndote a sala...';
    }, 500);
  }

  joinBtn.addEventListener('click', () => {
    roomId = roomInput.value.trim() || 'duel';
    playerName = nameInput.value.trim() || 'Jugador';
    level = levelSel.value;
    socket.emit('joinRoom', { roomId, name: playerName, level });
    statusEl.textContent = 'Conectando...';
  });

  // Chat
  sendChat.addEventListener('click', sendMessage);
  chatText.addEventListener('keypress', e => e.key === 'Enter' && sendMessage());
  function sendMessage() {
    const msg = chatText.value.trim();
    if (msg) {
      socket.emit('chat', { roomId, message: msg });
      chatText.value = '';
    }
  }

  // Abandonar
  abandonBtn.addEventListener('click', () => {
    if (confirm('¿Seguro que quieres abandonar la serie?')) {
      socket.emit('abandonSeries', { roomId });
      location.reload();
    }
  });

  socket.on('init', data => {
    rows = data.rows; cols = data.cols; mines = data.mines;
    flagsLeft = mines;
    minasEl.textContent = mines;
    flagsEl.textContent = flagsLeft;
    revealed.clear();
    flags.clear();
    buildBoard();
    statusEl.textContent = 'Esperando rival...';
    msgEl.textContent = '';
  });

  socket.on('start', () => {
    statusEl.textContent = '¡Partida iniciada!';
    canInteract = true;
    tablero.style.pointerEvents = 'auto';
    updateTimer(totalTime);
  });

  socket.on('timerUpdate', time => updateTimer(time));

  socket.on('revealResult', ({ cells }) => {
    cells.forEach(cell => {
      const idx = cell.r * cols + cell.c;
      revealed.add(idx);
      const el = document.querySelector(`.casilla[data-idx="${idx}"]`);
      el.classList.add('revealed');
      el.textContent = cell.value === 0 ? '' : (cell.value === 9 ? '💣' : cell.value);
      if (cell.value === 9) el.classList.add('mine');
    });
  });

  socket.on('flagUpdate', ({ count }) => {
    flagsLeft = count;
    flagsEl.textContent = flagsLeft;
    document.querySelectorAll('.casilla').forEach(el => {
      const idx = +el.dataset.idx;
      if (flags.has(idx) && !revealed.has(idx)) {
        el.textContent = '🚩';
        el.classList.add('flag');
      } else if (!revealed.has(idx)) {
        el.textContent = '';
        el.classList.remove('flag');
      }
    });
  });

  socket.on('players', players => {
    console.log('[Client] Recibido players:', players);
    playersList.innerHTML = '';
    players.forEach(p => {
      if (p.name !== playerName) opponentName = p.name;
      const li = document.createElement('li');
      li.innerHTML = `<strong>${p.name}</strong> <span>${p.alive ? '🟢' : '🔴'} ${p.score} pts</span>`;
      playersList.appendChild(li);
    });
  });

  socket.on('chat', ({ from, text }) => {
    const div = document.createElement('div');
    div.textContent = `${from}: ${text}`;
    chatBox.appendChild(div);
    chatBox.scrollTop = chatBox.scrollHeight;
  });

  function launchConfetti() {
    confettiContainer.innerHTML = '';
    for (let i = 0; i < 100; i++) {
      const c = document.createElement('div');
      c.className = 'confetti';
      c.style.left = Math.random() * 100 + '%';
      c.style.background = ['#7aa2ff', '#8effc1', '#ff6b6b', '#ffd700'][Math.floor(Math.random()*4)];
      c.style.animationDelay = Math.random() * 3 + 's';
      c.style.animationDuration = 2 + Math.random() * 2 + 's';
      confettiContainer.appendChild(c);
    }
  }

  socket.on('gameOver', data => {
    console.log('[Client] Recibido gameOver:', data);
    canInteract = false;
    tablero.style.pointerEvents = 'none';

    const won = data.winnerName === playerName;
    const tie = !data.winnerName && !data.loserName;

    if (tie) {
      seriesWins.me++;
      seriesWins.opponent++;
    } else if (won) {
      seriesWins.me++;
    } else {
      seriesWins.opponent++;
    }

    seriesContent.innerHTML = `
      <div><strong>${playerName}</strong>: ${seriesWins.me} victorias</div>
      <div><strong>${opponentName}</strong>: ${seriesWins.opponent} victorias</div>
      <hr style="margin:12px 0; border-color:rgba(255,255,255,0.1)">
      <div><em>Última partida:</em> ${tie ? 'Empate técnico' : (won ? 'Ganaste' : 'Perdiste')} por ${data.reason}</div>
    `;
    seriesScorePanel.style.display = 'block';

    modalTitle.textContent = tie ? '¡EMPATE TÉCNICO!' : (won ? '¡VICTORIA!' : 'DERROTA');
    modalTitle.style.color = tie ? '#ffd700' : (won ? '#8effc1' : '#ff6b6b');
    modalMessage.innerHTML = `
      <strong>Ganador:</strong> ${data.winnerName}<br>
      <strong>Perdedor:</strong> ${data.loserName}<br><br>
      <strong>Motivo:</strong> ${data.reason}
    `;

    if (won && !tie) launchConfetti();

    modal.classList.remove('hidden');
  });

  modalBtn.onclick = () => {
    modal.classList.add('hidden');
    confettiContainer.innerHTML = '';
    socket.emit('nextRound', { roomId });
  };

  socket.on('nextRoundStart', () => {
    revealed.clear();
    flags.clear();
    flagsLeft = mines;
    flagsEl.textContent = flagsLeft;
    buildBoard();
    statusEl.textContent = '¡Nueva partida!';
    canInteract = true;
    tablero.style.pointerEvents = 'auto';
  });

  socket.on('opponentDisconnected', () => {
    msgEl.textContent = 'Oponente desconectado. ¡Ganaste por abandono!';
    canInteract = false;
  });

  socket.on('seriesAbandoned', () => {
    alert('El rival abandonó la serie. ¡Victoria por abandono!');
    location.reload();
  });

  function buildBoard() {
    tablero.innerHTML = '';
    tablero.style.gridTemplateColumns = `repeat(${cols}, 40px)`;
    for (let r = 0; r < rows; r++) {
      for (let c = 0; c < cols; c++) {
        const idx = r * cols + c;
        const div = document.createElement('div');
        div.className = 'casilla';
        div.dataset.idx = idx;
        div.dataset.r = r;
        div.dataset.c = c;
        tablero.appendChild(div);
      }
    }
  }

  tablero.addEventListener('click', e => {
    if (!canInteract) return;
    const cell = e.target.closest('.casilla');
    if (!cell || revealed.has(+cell.dataset.idx) || flags.has(+cell.dataset.idx)) return;
    socket.emit('reveal', { roomId, idx: +cell.dataset.idx });
  });

  tablero.addEventListener('contextmenu', e => {
    e.preventDefault();
    if (!canInteract) return;
    const cell = e.target.closest('.casilla');
    if (!cell || revealed.has(+cell.dataset.idx)) return;
    const idx = +cell.dataset.idx;
    const toggle = !flags.has(idx);
    if (toggle) flags.add(idx); else flags.delete(idx);
    socket.emit('flag', { roomId, idx, toggle });
  });

  function updateTimer(t) {
    timerEl.textContent = t;
    const pct = (t / totalTime) * 100;
    timerPath.setAttribute('stroke-dasharray', `${pct},100`);
    timerPath.style.stroke = t <= 10 ? '#ff6b6b' : '';
  }
})();