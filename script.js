const COLS = 10;
const ROWS = 20;
const BLOCK_SIZE = 30;
const HIGH_SCORE_KEY = "tetris_high_score_v1";

const SHAPES = {
  I: [
    [0, 0, 0, 0],
    [1, 1, 1, 1],
    [0, 0, 0, 0],
    [0, 0, 0, 0],
  ],
  O: [
    [1, 1],
    [1, 1],
  ],
  T: [
    [0, 1, 0],
    [1, 1, 1],
    [0, 0, 0],
  ],
  S: [
    [0, 1, 1],
    [1, 1, 0],
    [0, 0, 0],
  ],
  Z: [
    [1, 1, 0],
    [0, 1, 1],
    [0, 0, 0],
  ],
  J: [
    [1, 0, 0],
    [1, 1, 1],
    [0, 0, 0],
  ],
  L: [
    [0, 0, 1],
    [1, 1, 1],
    [0, 0, 0],
  ],
};

const COLORS = {
  I: "#38bdf8",
  O: "#facc15",
  T: "#c084fc",
  S: "#4ade80",
  Z: "#f87171",
  J: "#60a5fa",
  L: "#fb923c",
};

const LINE_POINTS = [0, 100, 300, 500, 800];

const boardCanvas = document.getElementById("board");
const ctx = boardCanvas.getContext("2d");
const nextCanvas = document.getElementById("next-piece");
const nextCtx = nextCanvas.getContext("2d");

const scoreEl = document.getElementById("score");
const highScoreEl = document.getElementById("high-score");
const levelEl = document.getElementById("level");
const linesEl = document.getElementById("lines");

const overlayEl = document.getElementById("overlay");
const overlayTitleEl = document.getElementById("overlay-title");
const overlaySubtitleEl = document.getElementById("overlay-subtitle");
const overlayScoreEl = document.getElementById("overlay-score");
const startBtn = document.getElementById("start-btn");
const pauseBtn = document.getElementById("pause-btn");
const restartBtn = document.getElementById("restart-btn");
const muteBtn = document.getElementById("mute-btn");

let board = createEmptyBoard();
let bag = [];
let currentPiece = null;
let nextPiece = null;

let score = 0;
let highScore = loadHighScore();
let level = 1;
let lines = 0;

let isRunning = false;
let isPaused = false;
let isGameOver = false;
let isMuted = false;

let dropCounter = 0;
let lastTime = 0;
let animationId = null;
let audioCtx = null;

highScoreEl.textContent = String(highScore);

function createEmptyBoard() {
  return Array.from({ length: ROWS }, () => Array(COLS).fill(null));
}

function loadHighScore() {
  try {
    return Number(localStorage.getItem(HIGH_SCORE_KEY)) || 0;
  } catch {
    return 0;
  }
}

function saveHighScore(value) {
  try {
    localStorage.setItem(HIGH_SCORE_KEY, String(value));
  } catch {
    // localStorage kullanılamıyorsa sessizce geç
  }
}

function playTone(freq, duration = 0.06, type = "sine", volume = 0.06) {
  if (isMuted) return;
  try {
    if (!audioCtx) {
      audioCtx = new (window.AudioContext || window.webkitAudioContext)();
    }
    if (audioCtx.state === "suspended") {
      audioCtx.resume();
    }
    const osc = audioCtx.createOscillator();
    const gain = audioCtx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, audioCtx.currentTime);
    gain.gain.setValueAtTime(volume, audioCtx.currentTime);
    gain.gain.exponentialRampToValueAtTime(0.001, audioCtx.currentTime + duration);
    osc.connect(gain);
    gain.connect(audioCtx.destination);
    osc.start();
    osc.stop(audioCtx.currentTime + duration);
  } catch {
    // Ses çalınamazsa oyunu etkileme
  }
}

function refillBag() {
  const types = Object.keys(SHAPES);
  for (let i = types.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [types[i], types[j]] = [types[j], types[i]];
  }
  bag.push(...types);
}

function createPiece() {
  if (bag.length === 0) refillBag();
  const type = bag.pop();
  const matrix = SHAPES[type].map((row) => [...row]);
  return {
    type,
    color: COLORS[type],
    matrix,
    x: Math.floor((COLS - matrix[0].length) / 2),
    y: 0,
  };
}

function getDropInterval() {
  return Math.max(100, 800 - (level - 1) * 70);
}

function collides(piece, offsetX = 0, offsetY = 0, testMatrix = piece.matrix) {
  for (let r = 0; r < testMatrix.length; r++) {
    for (let c = 0; c < testMatrix[r].length; c++) {
      if (!testMatrix[r][c]) continue;
      const newX = piece.x + c + offsetX;
      const newY = piece.y + r + offsetY;
      if (newX < 0 || newX >= COLS || newY >= ROWS) return true;
      if (newY >= 0 && board[newY][newX]) return true;
    }
  }
  return false;
}

function rotateMatrix(matrix) {
  const n = matrix.length;
  return Array.from({ length: n }, (_, r) =>
    Array.from({ length: n }, (_, c) => matrix[n - 1 - c][r])
  );
}

function rotatePiece() {
  if (!currentPiece) return;
  const rotated = rotateMatrix(currentPiece.matrix);
  const kicks = [0, -1, 1, -2, 2];
  for (const offset of kicks) {
    if (!collides(currentPiece, offset, 0, rotated)) {
      currentPiece.matrix = rotated;
      currentPiece.x += offset;
      playTone(520, 0.04, "triangle", 0.05);
      draw();
      return;
    }
  }
}

function movePiece(dx) {
  if (!currentPiece) return;
  if (!collides(currentPiece, dx, 0)) {
    currentPiece.x += dx;
    playTone(300, 0.03, "sine", 0.03);
    draw();
  }
}

function softDrop() {
  if (!currentPiece) return;
  if (!collides(currentPiece, 0, 1)) {
    currentPiece.y += 1;
    score += 1;
    dropCounter = 0;
    updateStats();
    draw();
  } else {
    lockPiece();
  }
}

function hardDrop() {
  if (!currentPiece) return;
  let dropped = 0;
  while (!collides(currentPiece, 0, 1)) {
    currentPiece.y += 1;
    dropped += 1;
  }
  score += dropped * 2;
  playTone(180, 0.08, "square", 0.05);
  updateStats();
  lockPiece();
}

function lockPiece() {
  currentPiece.matrix.forEach((row, r) => {
    row.forEach((value, c) => {
      if (!value) return;
      const y = currentPiece.y + r;
      const x = currentPiece.x + c;
      if (y >= 0 && y < ROWS && x >= 0 && x < COLS) {
        board[y][x] = currentPiece.color;
      }
    });
  });

  clearLines();
  spawnNextPiece();
  draw();
}

function clearLines() {
  let cleared = 0;
  for (let r = ROWS - 1; r >= 0; r--) {
    if (board[r].every((cell) => cell !== null)) {
      board.splice(r, 1);
      board.unshift(Array(COLS).fill(null));
      cleared += 1;
      r += 1;
    }
  }

  if (cleared > 0) {
    lines += cleared;
    score += LINE_POINTS[cleared] * level;
    level = Math.floor(lines / 10) + 1;
    playTone(cleared === 4 ? 780 : 600, 0.14, "triangle", 0.08);
    updateStats();
  }
}

function spawnNextPiece() {
  currentPiece = nextPiece || createPiece();
  nextPiece = createPiece();
  drawNextPiece();

  if (collides(currentPiece, 0, 0)) {
    endGame();
  }
}

function updateStats() {
  scoreEl.textContent = String(score);
  levelEl.textContent = String(level);
  linesEl.textContent = String(lines);

  if (score > highScore) {
    highScore = score;
    highScoreEl.textContent = String(highScore);
    saveHighScore(highScore);
  }
}

function drawCell(context, x, y, color, size = BLOCK_SIZE, alpha = 1) {
  context.save();
  context.globalAlpha = alpha;
  context.fillStyle = color;
  context.fillRect(x * size + 1, y * size + 1, size - 2, size - 2);

  // Hafif parlama efekti
  context.fillStyle = "rgba(255, 255, 255, 0.22)";
  context.fillRect(x * size + 2, y * size + 2, size - 4, 4);
  context.restore();
}

function drawGrid() {
  ctx.strokeStyle = "rgba(148, 163, 184, 0.08)";
  ctx.lineWidth = 1;
  for (let c = 1; c < COLS; c++) {
    ctx.beginPath();
    ctx.moveTo(c * BLOCK_SIZE, 0);
    ctx.lineTo(c * BLOCK_SIZE, ROWS * BLOCK_SIZE);
    ctx.stroke();
  }
  for (let r = 1; r < ROWS; r++) {
    ctx.beginPath();
    ctx.moveTo(0, r * BLOCK_SIZE);
    ctx.lineTo(COLS * BLOCK_SIZE, r * BLOCK_SIZE);
    ctx.stroke();
  }
}

function getGhostY() {
  let ghostY = currentPiece.y;
  while (!collides(currentPiece, 0, ghostY - currentPiece.y + 1)) {
    ghostY += 1;
  }
  return ghostY;
}

function draw() {
  ctx.clearRect(0, 0, boardCanvas.width, boardCanvas.height);
  drawGrid();

  // Yerleşmiş bloklar
  for (let r = 0; r < ROWS; r++) {
    for (let c = 0; c < COLS; c++) {
      if (board[r][c]) {
        drawCell(ctx, c, r, board[r][c]);
      }
    }
  }

  if (!currentPiece) return;

  // Gölge parça (düşeceği yer)
  const ghostY = getGhostY();
  currentPiece.matrix.forEach((row, r) => {
    row.forEach((value, c) => {
      if (value && ghostY + r >= 0) {
        drawCell(ctx, currentPiece.x + c, ghostY + r, currentPiece.color, BLOCK_SIZE, 0.22);
      }
    });
  });

  // Aktif parça
  currentPiece.matrix.forEach((row, r) => {
    row.forEach((value, c) => {
      if (value && currentPiece.y + r >= 0) {
        drawCell(ctx, currentPiece.x + c, currentPiece.y + r, currentPiece.color);
      }
    });
  });
}

function drawNextPiece() {
  nextCtx.clearRect(0, 0, nextCanvas.width, nextCanvas.height);
  if (!nextPiece) return;

  const previewSize = 24;
  const matrix = nextPiece.matrix;
  let minR = matrix.length, maxR = -1, minC = matrix[0].length, maxC = -1;

  for (let r = 0; r < matrix.length; r++) {
    for (let c = 0; c < matrix[r].length; c++) {
      if (matrix[r][c]) {
        minR = Math.min(minR, r);
        maxR = Math.max(maxR, r);
        minC = Math.min(minC, c);
        maxC = Math.max(maxC, c);
      }
    }
  }

  const pieceW = (maxC - minC + 1) * previewSize;
  const pieceH = (maxR - minR + 1) * previewSize;
  const offsetX = (nextCanvas.width - pieceW) / 2;
  const offsetY = (nextCanvas.height - pieceH) / 2;

  for (let r = minR; r <= maxR; r++) {
    for (let c = minC; c <= maxC; c++) {
      if (matrix[r][c]) {
        const px = offsetX + (c - minC) * previewSize;
        const py = offsetY + (r - minR) * previewSize;
        nextCtx.fillStyle = nextPiece.color;
        nextCtx.fillRect(px + 1, py + 1, previewSize - 2, previewSize - 2);
        nextCtx.fillStyle = "rgba(255, 255, 255, 0.22)";
        nextCtx.fillRect(px + 2, py + 2, previewSize - 4, 3);
      }
    }
  }
}

function gameLoop(time = 0) {
  if (!isRunning || isPaused) return;
  const delta = time - lastTime;
  lastTime = time;
  dropCounter += delta;

  if (dropCounter >= getDropInterval()) {
    dropCounter = 0;
    if (!collides(currentPiece, 0, 1)) {
      currentPiece.y += 1;
    } else {
      lockPiece();
    }
    draw();
  }

  animationId = requestAnimationFrame(gameLoop);
}

function showOverlay(title, subtitle, buttonText, scoreText = "") {
  overlayTitleEl.textContent = title;
  overlaySubtitleEl.textContent = subtitle;
  startBtn.textContent = buttonText;
  if (scoreText) {
    overlayScoreEl.textContent = scoreText;
    overlayScoreEl.classList.remove("hidden");
  } else {
    overlayScoreEl.classList.add("hidden");
  }
  overlayEl.classList.remove("hidden");
}

function hideOverlay() {
  overlayEl.classList.add("hidden");
}

function startGame() {
  cancelAnimationFrame(animationId);
  board = createEmptyBoard();
  bag = [];
  score = 0;
  level = 1;
  lines = 0;
  isRunning = true;
  isPaused = false;
  isGameOver = false;
  dropCounter = 0;
  lastTime = performance.now();

  updateStats();
  nextPiece = createPiece();
  spawnNextPiece();

  pauseBtn.disabled = false;
  pauseBtn.textContent = "Duraklat";
  hideOverlay();
  draw();
  animationId = requestAnimationFrame(gameLoop);
}

function togglePause() {
  if (!isRunning || isGameOver) return;
  isPaused = !isPaused;
  if (isPaused) {
    cancelAnimationFrame(animationId);
    pauseBtn.textContent = "Devam Et";
    showOverlay("DURAKLATILDI", "Devam etmek için P'ye veya butona basın.", "Devam Et");
  } else {
    pauseBtn.textContent = "Duraklat";
    hideOverlay();
    lastTime = performance.now();
    animationId = requestAnimationFrame(gameLoop);
  }
}

function endGame() {
  isRunning = false;
  isGameOver = true;
  cancelAnimationFrame(animationId);
  pauseBtn.disabled = true;
  playTone(130, 0.28, "sawtooth", 0.06);
  showOverlay(
    "OYUN BİTTİ",
    "Tekrar denemek için aşağıdaki butona tıklayın.",
    "Tekrar Oyna",
    `Skorun: ${score}`
  );
}

// Buton olayları
startBtn.addEventListener("click", () => {
  if (isPaused) {
    togglePause();
  } else {
    startGame();
  }
});

pauseBtn.addEventListener("click", togglePause);
restartBtn.addEventListener("click", startGame);

muteBtn.addEventListener("click", () => {
  isMuted = !isMuted;
  muteBtn.textContent = isMuted ? "🔇" : "🔊";
});

// Klavye kontrolleri
document.addEventListener("keydown", (e) => {
  if (e.key === "Enter" && (!isRunning || isGameOver)) {
    e.preventDefault();
    startGame();
    return;
  }

  if (e.key === "p" || e.key === "P" || e.key === "Escape") {
    if (isRunning && !isGameOver) {
      e.preventDefault();
      togglePause();
    }
    return;
  }

  if (!isRunning || isPaused || isGameOver) return;

  switch (e.key) {
    case "ArrowLeft":
    case "a":
    case "A":
      e.preventDefault();
      movePiece(-1);
      break;
    case "ArrowRight":
    case "d":
    case "D":
      e.preventDefault();
      movePiece(1);
      break;
    case "ArrowDown":
    case "s":
    case "S":
      e.preventDefault();
      softDrop();
      break;
    case "ArrowUp":
    case "w":
    case "W":
      e.preventDefault();
      rotatePiece();
      break;
    case " ":
      e.preventDefault();
      hardDrop();
      break;
  }
});

// Dokunmatik / ekran butonları
document.querySelectorAll(".touch-controls button").forEach((btn) => {
  btn.addEventListener("click", () => {
    if (!isRunning || isPaused || isGameOver) return;
    const action = btn.dataset.action;
    if (action === "left") movePiece(-1);
    else if (action === "right") movePiece(1);
    else if (action === "down") softDrop();
    else if (action === "rotate") rotatePiece();
    else if (action === "drop") hardDrop();
  });
});

// İlk açılışta boş ızgarayı çiz
draw();
