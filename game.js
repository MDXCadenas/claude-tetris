'use strict';

const COLS = 10;
const ROWS = 20;
const BLOCK = 30;

const COLORS = [
  null,
  '#4dd0e1', // I - cyan
  '#ffd54f', // O - yellow
  '#ba68c8', // T - purple
  '#81c784', // S - green
  '#e57373', // Z - red
  '#7986cb', // J - indigo
  '#ffb74d', // L - orange
  '#90a4ae', // anillo 3x3 - gris
];

const PIECES = [
  null,
  [[0,0,0,0],[1,1,1,1],[0,0,0,0],[0,0,0,0]], // I
  [[2,2],[2,2]],                               // O
  [[0,3,0],[3,3,3],[0,0,0]],                  // T
  [[0,4,4],[4,4,0],[0,0,0]],                  // S
  [[5,5,0],[0,5,5],[0,0,0]],                  // Z
  [[6,0,0],[6,6,6],[0,0,0]],                  // J
  [[0,0,7],[7,7,7],[0,0,0]],                  // L
  [[8,8,8],[8,0,8],[8,8,8]],                  // anillo 3x3
];

const LINE_SCORES = [0, 100, 300, 500, 800];
const RING_TYPE = 8;
const RING_CHANCE = 0.05; // 1 de cada 20
const RING_BONUS = 20;    // se multiplica por el nivel

const canvas = document.getElementById('board');
const ctx = canvas.getContext('2d');
const nextCanvas = document.getElementById('next-canvas');
const nextCtx = nextCanvas.getContext('2d');
const scoreEl = document.getElementById('score');
const linesEl = document.getElementById('lines');
const levelEl = document.getElementById('level');
const overlay = document.getElementById('overlay');
const overlayTitle = document.getElementById('overlay-title');
const overlayScore = document.getElementById('overlay-score');
const restartBtn = document.getElementById('restart-btn');
const startScreen = document.getElementById('start-screen');
const playBtn = document.getElementById('play-btn');
const overlayRecords = document.getElementById('overlay-records');
const recordForm = document.getElementById('record-form');
const recordName = document.getElementById('record-name');

let board, current, next, score, lines, level, paused, gameOver, lastTime, dropAccum, dropInterval, animId;

// ---- Records ----
const RECORDS_KEY = 'tetris.records';
const MAX_RECORDS = 5;
const NAME_MAX = 12;

let records = loadRecords();
let combo, maxCombo;   // racha actual y mejor racha de la partida
let currentRecord;     // entrada de esta partida en el top (fila resaltada)
let pendingTop;        // top con esa entrada, mientras no se guarde

function loadRecords() {
  let data;
  try {
    data = JSON.parse(localStorage.getItem(RECORDS_KEY));
  } catch {
    // sin localStorage o JSON corrupto: tabla vacía
  }
  const count = v => (Number.isSafeInteger(v) && v > 0 ? v : 0);
  const top = Array.isArray(data?.top) ? data.top : [];
  return {
    top: top
      .filter(r => typeof r?.name === 'string' && count(r.score))
      .map(r => ({ name: r.name.slice(0, NAME_MAX), score: r.score }))
      .sort((a, b) => b.score - a.score)
      .slice(0, MAX_RECORDS),
    combo: count(data?.combo),
    lines: count(data?.lines),
  };
}

function saveRecords() {
  try {
    localStorage.setItem(RECORDS_KEY, JSON.stringify(records));
  } catch {
    // sin localStorage: los records quedan solo en memoria
  }
}

function renderRecords() {
  const rows = (pendingTop || records.top).map((record, i) => {
    const row = document.createElement('li');
    if (record === currentRecord) row.className = 'record-current';
    for (const [cls, text] of [
      ['record-rank', `${i + 1}.`],
      ['record-player', record.name],
      ['record-score', record.score.toLocaleString()],
    ]) {
      const cell = document.createElement('span');
      cell.className = cls;
      cell.textContent = text;
      row.append(cell);
    }
    return row;
  });
  if (!rows.length) {
    const empty = document.createElement('li');
    empty.className = 'records-empty';
    empty.textContent = 'Aún no hay records';
    rows.push(empty);
  }
  // la misma tabla se ve en la pantalla de inicio y en el game over
  for (const list of document.querySelectorAll('.records-list'))
    list.replaceChildren(...rows.map(row => row.cloneNode(true)));
  for (const best of document.querySelectorAll('.records-best'))
    best.textContent = `Mejor combo: ${records.combo} · Líneas máximas: ${records.lines}`;
}

function clearCurrentRecord() {
  currentRecord = null;
  pendingTop = null;
  recordForm.hidden = true;
}

// Actualiza los records al terminar la partida; el top espera a tener nombre
function finishRecords() {
  records.combo = Math.max(records.combo, maxCombo);
  records.lines = Math.max(records.lines, lines);
  saveRecords();

  // los empates quedan por debajo de las puntuaciones ya guardadas
  const rank = records.top.filter(r => r.score >= score).length;
  if (score > 0 && rank < MAX_RECORDS) {
    currentRecord = { name: 'Tú', score };
    pendingTop = [...records.top.slice(0, rank), currentRecord, ...records.top.slice(rank)].slice(0, MAX_RECORDS);
    recordName.value = '';
    recordForm.hidden = false;
  }
  overlayRecords.hidden = false;
  renderRecords();
}

function saveCurrentRecord(e) {
  e.preventDefault();
  if (!pendingTop) return;
  currentRecord.name = recordName.value.trim() || 'Anónimo';
  records.top = pendingTop;
  pendingTop = null;
  recordForm.hidden = true;
  saveRecords();
  renderRecords();
}

function resetRecords() {
  const warning = pendingTop ? ' También se descarta la puntuación sin guardar.' : '';
  if (!confirm(`¿Borrar el top 5, el mejor combo y las líneas máximas?${warning}`)) return;
  records = { top: [], combo: 0, lines: 0 };
  clearCurrentRecord();
  saveRecords();
  renderRecords();
}

function createBoard() {
  return Array.from({ length: ROWS }, () => new Array(COLS).fill(0));
}

function randomPiece() {
  const type = Math.random() < RING_CHANCE ? RING_TYPE : Math.floor(Math.random() * 7) + 1;
  const shape = PIECES[type].map(row => [...row]);
  return { type, shape, x: Math.floor(COLS / 2) - Math.floor(shape[0].length / 2), y: 0 };
}

function collide(shape, ox, oy) {
  for (let r = 0; r < shape.length; r++) {
    for (let c = 0; c < shape[r].length; c++) {
      if (!shape[r][c]) continue;
      const nx = ox + c;
      const ny = oy + r;
      if (nx < 0 || nx >= COLS || ny >= ROWS) return true;
      if (ny >= 0 && board[ny][nx]) return true;
    }
  }
  return false;
}

function rotateCW(shape) {
  const rows = shape.length, cols = shape[0].length;
  const result = Array.from({ length: cols }, () => new Array(rows).fill(0));
  for (let r = 0; r < rows; r++)
    for (let c = 0; c < cols; c++)
      result[c][rows - 1 - r] = shape[r][c];
  return result;
}

function tryRotate() {
  const rotated = rotateCW(current.shape);
  const kicks = [0, -1, 1, -2, 2];
  for (const kick of kicks) {
    if (!collide(rotated, current.x + kick, current.y)) {
      current.shape = rotated;
      current.x += kick;
      return;
    }
  }
}

function merge() {
  for (let r = 0; r < current.shape.length; r++)
    for (let c = 0; c < current.shape[r].length; c++)
      if (current.shape[r][c])
        board[current.y + r][current.x + c] = current.shape[r][c];
}

function clearLines() {
  let cleared = 0;
  for (let r = ROWS - 1; r >= 0; r--) {
    if (board[r].every(v => v !== 0)) {
      board.splice(r, 1);
      board.unshift(new Array(COLS).fill(0));
      cleared++;
      r++;
    }
  }
  if (cleared) {
    lines += cleared;
    score += (LINE_SCORES[cleared] || 0) * level;
    level = Math.floor(lines / 10) + 1;
    dropInterval = Math.max(100, 1000 - (level - 1) * 90);
    updateHUD();
  }
}

function ghostY() {
  let gy = current.y;
  while (!collide(current.shape, current.x, gy + 1)) gy++;
  return gy;
}

function hardDrop() {
  const gy = ghostY();
  score += (gy - current.y) * 2;
  current.y = gy;
  lockPiece();
}

function softDrop() {
  if (!collide(current.shape, current.x, current.y + 1)) {
    current.y++;
    score += 1;
    updateHUD();
  } else {
    lockPiece();
  }
}

function lockPiece() {
  merge();
  if (current.type === RING_TYPE) {
    score += RING_BONUS * level; // nivel previo al borrado de líneas
    updateHUD();
  }
  const prevLines = lines;
  clearLines();
  combo = lines > prevLines ? combo + 1 : 0;
  maxCombo = Math.max(maxCombo, combo);
  spawn();
}

function spawn() {
  current = next;
  next = randomPiece();
  if (collide(current.shape, current.x, current.y)) {
    endGame();
  }
  drawNext();
}

function updateHUD() {
  scoreEl.textContent = score.toLocaleString();
  linesEl.textContent = lines;
  levelEl.textContent = level;
}

function drawBlock(context, x, y, colorIndex, size, alpha) {
  if (!colorIndex) return;
  const color = COLORS[colorIndex];
  context.globalAlpha = alpha ?? 1;
  context.fillStyle = color;
  context.fillRect(x * size + 1, y * size + 1, size - 2, size - 2);
  // highlight
  context.fillStyle = 'rgba(255,255,255,0.12)';
  context.fillRect(x * size + 1, y * size + 1, size - 2, 4);
  context.globalAlpha = 1;
}

function drawGrid() {
  ctx.strokeStyle = '#22222e';
  ctx.lineWidth = 0.5;
  for (let c = 1; c < COLS; c++) {
    ctx.beginPath();
    ctx.moveTo(c * BLOCK, 0);
    ctx.lineTo(c * BLOCK, ROWS * BLOCK);
    ctx.stroke();
  }
  for (let r = 1; r < ROWS; r++) {
    ctx.beginPath();
    ctx.moveTo(0, r * BLOCK);
    ctx.lineTo(COLS * BLOCK, r * BLOCK);
    ctx.stroke();
  }
}

function draw() {
  ctx.clearRect(0, 0, canvas.width, canvas.height);
  drawGrid();

  // board
  for (let r = 0; r < ROWS; r++)
    for (let c = 0; c < COLS; c++)
      drawBlock(ctx, c, r, board[r][c], BLOCK);

  // en game over la pieza nueva se solapa con el tablero: no se dibuja
  // (antes de la primera partida todavía no hay pieza)
  if (gameOver || !current) return;

  // ghost
  const gy = ghostY();
  for (let r = 0; r < current.shape.length; r++)
    for (let c = 0; c < current.shape[r].length; c++)
      if (current.shape[r][c])
        drawBlock(ctx, current.x + c, gy + r, current.shape[r][c], BLOCK, 0.2);

  // current piece
  for (let r = 0; r < current.shape.length; r++)
    for (let c = 0; c < current.shape[r].length; c++)
      drawBlock(ctx, current.x + c, current.y + r, current.shape[r][c], BLOCK);
}

function drawNext() {
  const NB = 30;
  nextCtx.clearRect(0, 0, nextCanvas.width, nextCanvas.height);
  if (!next) return; // aún no ha empezado la primera partida
  const shape = next.shape;
  const offX = Math.floor((4 - shape[0].length) / 2);
  const offY = Math.floor((4 - shape.length) / 2);
  for (let r = 0; r < shape.length; r++)
    for (let c = 0; c < shape[r].length; c++)
      drawBlock(nextCtx, offX + c, offY + r, shape[r][c], NB);
}

function endGame() {
  gameOver = true;
  cancelAnimationFrame(animId);
  draw(); // estado final del tablero (p. ej. tras un hard drop)
  overlayTitle.textContent = 'GAME OVER';
  overlayScore.textContent = `Puntuación: ${score.toLocaleString()}`;
  finishRecords();
  overlay.classList.remove('hidden');
  if (pendingTop) recordName.focus();
}

function togglePause() {
  if (gameOver) return;
  paused = !paused;
  if (!paused) {
    overlay.classList.add('hidden');
    lastTime = performance.now();
    loop(lastTime);
  } else {
    cancelAnimationFrame(animId);
    overlayTitle.textContent = 'PAUSA';
    overlayScore.textContent = '';
    overlay.classList.remove('hidden');
  }
}

function loop(ts) {
  const dt = ts - lastTime;
  lastTime = ts;
  dropAccum += dt;
  if (dropAccum >= dropInterval) {
    dropAccum = 0;
    if (!collide(current.shape, current.x, current.y + 1)) {
      current.y++;
    } else {
      lockPiece();
    }
  }
  if (gameOver) return; // endGame() no puede cancelar el frame en curso
  draw();
  animId = requestAnimationFrame(loop);
}

function init() {
  board = createBoard();
  score = 0;
  lines = 0;
  level = 1;
  paused = false;
  gameOver = false;
  dropInterval = 1000;
  dropAccum = 0;
  combo = 0;
  maxCombo = 0;
  clearCurrentRecord();
  overlayRecords.hidden = true;
  lastTime = performance.now();
  next = randomPiece();
  spawn();
  updateHUD();
  overlay.classList.add('hidden');
  cancelAnimationFrame(animId);
  animId = requestAnimationFrame(loop);
}

function startGame() {
  document.activeElement?.blur(); // que Espacio no vuelva a pulsar el botón
  startScreen.classList.add('hidden');
  init();
}

// Una tecla que sigue pulsada desde la partida no debe escribir en el campo
// de nombre ni pulsar botones del game over
const heldKeys = new Set();
document.addEventListener('keydown', e => {
  if (!e.repeat) {
    if (gameOver) heldKeys.delete(e.code);
    else heldKeys.add(e.code);
  } else if (gameOver && heldKeys.has(e.code)) {
    e.preventDefault();
  }
}, true);
document.addEventListener('keyup', e => {
  if (heldKeys.delete(e.code) && gameOver) e.preventDefault();
}, true);

document.addEventListener('keydown', e => {
  if (!current || e.target === recordName) return;
  if (e.code === 'KeyP') { togglePause(); return; }
  if (paused || gameOver) return;
  switch (e.code) {
    case 'ArrowLeft':
      if (!collide(current.shape, current.x - 1, current.y)) current.x--;
      break;
    case 'ArrowRight':
      if (!collide(current.shape, current.x + 1, current.y)) current.x++;
      break;
    case 'ArrowDown':
      softDrop();
      break;
    case 'ArrowUp':
    case 'KeyX':
      tryRotate();
      break;
    case 'Space':
      e.preventDefault();
      hardDrop();
      break;
  }
  updateHUD();
});

restartBtn.addEventListener('click', startGame);
playBtn.addEventListener('click', startGame);
recordForm.addEventListener('submit', saveCurrentRecord);
for (const btn of document.querySelectorAll('.records-reset'))
  btn.addEventListener('click', resetRecords);

// Pantalla de inicio: tablero vacío hasta pulsar Jugar
board = createBoard();
draw();
renderRecords();
