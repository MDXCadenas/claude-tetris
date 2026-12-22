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

let board, current, next, score, lines, level, paused, gameOver, lastTime, dropAccum, dropInterval, animId;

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
  clearLines();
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
  context.globalAlpha = alpha ?? 1;
  skin.drawBlock(context, x * size, y * size, size, skin.colors[colorIndex]);
  context.globalAlpha = 1;
}

/* ---- Skins ---- */
// Los drawBlock reciben la esquina de la celda en píxeles; el alpha ya viene aplicado.

function drawRetroBlock(context, px, py, size, color) {
  context.fillStyle = color;
  context.fillRect(px + 1, py + 1, size - 2, size - 2);
  // highlight
  context.fillStyle = 'rgba(255,255,255,0.12)';
  context.fillRect(px + 1, py + 1, size - 2, 4);
}

function drawNeonBlock(context, px, py, size, color) {
  context.save(); // el glow no debe afectar a la rejilla ni al resto del dibujo
  context.shadowColor = color;
  context.shadowBlur = 10;
  context.fillStyle = color;
  context.fillRect(px + 3, py + 3, size - 6, size - 6);
  context.restore();
  // interior oscuro: deja el borde como un tubo encendido
  context.fillStyle = 'rgba(0,0,0,0.6)';
  context.fillRect(px + 6, py + 6, size - 12, size - 12);
}

function drawPastelBlock(context, px, py, size, color) {
  const x0 = px + 1.5, y0 = py + 1.5, x1 = px + size - 1.5, y1 = py + size - 1.5;
  const radius = 8;
  context.beginPath();
  context.moveTo(x0 + radius, y0);
  context.arcTo(x1, y0, x1, y1, radius);
  context.arcTo(x1, y1, x0, y1, radius);
  context.arcTo(x0, y1, x0, y0, radius);
  context.arcTo(x0, y0, x1, y0, radius);
  context.closePath();
  context.fillStyle = color;
  context.fill();
  context.strokeStyle = 'rgba(70,50,90,0.35)';
  context.lineWidth = 1;
  context.stroke();
  // brillo
  context.fillStyle = 'rgba(255,255,255,0.45)';
  context.fillRect(px + 8, py + 5, size - 16, 3);
}

// Textura 7x7: '+' píxel claro, '-' píxel oscuro, '.' color base
const PIXEL_TEXTURE = [
  '++++++-',
  '+.....-',
  '+.+.-.-',
  '+..-..-',
  '+.-.+.-',
  '+.....-',
  '-------',
];

function drawPixelBlock(context, px, py, size, color) {
  const dot = (size - 2) / PIXEL_TEXTURE.length;
  context.fillStyle = color;
  context.fillRect(px + 1, py + 1, size - 2, size - 2);
  PIXEL_TEXTURE.forEach((row, r) => {
    for (let c = 0; c < row.length; c++) {
      if (row[c] === '.') continue;
      context.fillStyle = row[c] === '+' ? 'rgba(255,255,255,0.5)' : 'rgba(0,0,0,0.4)';
      context.fillRect(px + 1 + c * dot, py + 1 + r * dot, dot, dot);
    }
  });
}

// colors usa los mismos índices que PIECES; los colores de la página van en style.css
const SKINS = {
  retro: { colors: COLORS, grid: '#22222e', ghostAlpha: 0.2, drawBlock: drawRetroBlock },
  neon: {
    colors: [null, '#00f0ff', '#fff200', '#d400ff', '#39ff14', '#ff1744', '#4d6bff', '#ff8c00', '#d8e0ea'],
    grid: '#1c1c2c', ghostAlpha: 0.4, drawBlock: drawNeonBlock,
  },
  pastel: {
    colors: [null, '#8edbe6', '#f8e48c', '#d3adea', '#a8dca0', '#f59ca6', '#9caef0', '#fabd88', '#bcc0ca'],
    grid: '#e9dfee', ghostAlpha: 0.45, drawBlock: drawPastelBlock,
  },
  pixel: {
    colors: [null, '#35d6ee', '#ffe227', '#b14fe0', '#1fc742', '#f0204f', '#3f66ff', '#ff9a1a', '#b4b8c0'],
    grid: '#22315c', ghostAlpha: 0.35, drawBlock: drawPixelBlock,
  },
};
const SKIN_KEY = 'tetris.skin';
const skinPicker = document.getElementById('skin-picker');
let skin = SKINS.retro;

function loadSkinName() {
  try {
    const name = localStorage.getItem(SKIN_KEY);
    if (Object.prototype.hasOwnProperty.call(SKINS, name)) return name;
  } catch { /* almacenamiento no disponible */ }
  return 'retro';
}

function applySkin(name) {
  skin = SKINS[name];
  document.body.dataset.skin = name;
  for (const btn of skinPicker.children)
    btn.setAttribute('aria-pressed', btn.dataset.skin === name);
  // puede no haber partida todavía
  if (board && current) draw();
  if (next) drawNext();
}

skinPicker.addEventListener('click', e => {
  const btn = e.target.closest('button');
  if (!btn) return;
  applySkin(btn.dataset.skin);
  try { localStorage.setItem(SKIN_KEY, btn.dataset.skin); } catch { /* sin persistencia */ }
  btn.blur(); // devuelve el teclado al juego
});
// las teclas pulsadas sobre el selector no llegan al juego
skinPicker.addEventListener('keydown', e => e.stopPropagation());

applySkin(loadSkinName());

function drawGrid() {
  ctx.strokeStyle = skin.grid;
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
  if (gameOver) return;

  // ghost
  const gy = ghostY();
  for (let r = 0; r < current.shape.length; r++)
    for (let c = 0; c < current.shape[r].length; c++)
      if (current.shape[r][c])
        drawBlock(ctx, current.x + c, gy + r, current.shape[r][c], BLOCK, skin.ghostAlpha);

  // current piece
  for (let r = 0; r < current.shape.length; r++)
    for (let c = 0; c < current.shape[r].length; c++)
      drawBlock(ctx, current.x + c, current.y + r, current.shape[r][c], BLOCK);
}

function drawNext() {
  const NB = 30;
  nextCtx.clearRect(0, 0, nextCanvas.width, nextCanvas.height);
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
  overlay.classList.remove('hidden');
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
  lastTime = performance.now();
  next = randomPiece();
  spawn();
  updateHUD();
  overlay.classList.add('hidden');
  cancelAnimationFrame(animId);
  animId = requestAnimationFrame(loop);
}

document.addEventListener('keydown', e => {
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

restartBtn.addEventListener('click', init);

init();
