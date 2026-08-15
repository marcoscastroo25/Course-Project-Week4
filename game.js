(() => {
  "use strict";

  const GRID_SIZE = 18; // celdas por lado
  const BASE_SPEED_MS = 150; // velocidad inicial entre movimientos
  const MIN_SPEED_MS = 70;
  const SPEED_STEP_MS = 3; // aceleración por manzana comida

  const canvas = document.getElementById("board");
  const ctx = canvas.getContext("2d");
  const scoreEl = document.getElementById("score");
  const bestEl = document.getElementById("best");
  const overlay = document.getElementById("overlay");
  const overlayTitle = document.getElementById("overlay-title");
  const overlayText = document.getElementById("overlay-text");
  const startBtn = document.getElementById("start-btn");
  const pauseBtn = document.getElementById("pause-btn");
  const restartBtn = document.getElementById("restart-btn");
  const dpad = document.getElementById("dpad");
  const boardWrap = document.getElementById("board-wrap");

  const STORAGE_KEY = "gusanito-best-score";

  let cellPx = 0;
  let dpr = 1;

  let snake = [];
  let direction = { x: 1, y: 0 };
  let pendingDirection = { x: 1, y: 0 };
  let food = null;
  let score = 0;
  let best = Number(localStorage.getItem(STORAGE_KEY) || 0);
  let speedMs = BASE_SPEED_MS;
  let running = false;
  let paused = false;
  let lastTick = 0;
  let rafId = null;

  bestEl.textContent = best;

  function resizeCanvas() {
    const rect = boardWrap.getBoundingClientRect();
    dpr = window.devicePixelRatio || 1;
    const size = Math.floor(rect.width);
    canvas.width = size * dpr;
    canvas.height = size * dpr;
    canvas.style.width = size + "px";
    canvas.style.height = size + "px";
    cellPx = (size * dpr) / GRID_SIZE;
    draw();
  }

  function randomCell() {
    return {
      x: Math.floor(Math.random() * GRID_SIZE),
      y: Math.floor(Math.random() * GRID_SIZE),
    };
  }

  function placeFood() {
    let candidate;
    do {
      candidate = randomCell();
    } while (snake.some((s) => s.x === candidate.x && s.y === candidate.y));
    food = candidate;
  }

  function resetGame() {
    const mid = Math.floor(GRID_SIZE / 2);
    snake = [
      { x: mid - 1, y: mid },
      { x: mid - 2, y: mid },
      { x: mid - 3, y: mid },
    ];
    direction = { x: 1, y: 0 };
    pendingDirection = { x: 1, y: 0 };
    score = 0;
    speedMs = BASE_SPEED_MS;
    scoreEl.textContent = score;
    placeFood();
    draw();
  }

  function setDirection(dx, dy) {
    // evita giro de 180 grados sobre si mismo
    if (direction.x === -dx && direction.y === -dy) return;
    if (direction.x === dx && direction.y === dy) return;
    pendingDirection = { x: dx, y: dy };
  }

  const DIR_MAP = {
    up: { x: 0, y: -1 },
    down: { x: 0, y: 1 },
    left: { x: -1, y: 0 },
    right: { x: 1, y: 0 },
  };

  function handleKey(e) {
    const key = e.key.toLowerCase();
    if (["arrowup", "w"].includes(key)) setDirection(0, -1);
    else if (["arrowdown", "s"].includes(key)) setDirection(0, 1);
    else if (["arrowleft", "a"].includes(key)) setDirection(-1, 0);
    else if (["arrowright", "d"].includes(key)) setDirection(1, 0);
    else if (key === " ") togglePause();
    else return;
    e.preventDefault();
    if (!running) startGame();
  }

  dpad.addEventListener("click", (e) => {
    const btn = e.target.closest("button[data-dir]");
    if (!btn) return;
    const d = DIR_MAP[btn.dataset.dir];
    setDirection(d.x, d.y);
    if (!running) startGame();
  });

  // Swipe táctil sobre el tablero
  let touchStartX = 0;
  let touchStartY = 0;
  let touchActive = false;

  canvas.addEventListener(
    "touchstart",
    (e) => {
      const t = e.changedTouches[0];
      touchStartX = t.clientX;
      touchStartY = t.clientY;
      touchActive = true;
    },
    { passive: true }
  );

  canvas.addEventListener(
    "touchmove",
    (e) => {
      e.preventDefault();
    },
    { passive: false }
  );

  canvas.addEventListener(
    "touchend",
    (e) => {
      if (!touchActive) return;
      touchActive = false;
      const t = e.changedTouches[0];
      const dx = t.clientX - touchStartX;
      const dy = t.clientY - touchStartY;
      const absX = Math.abs(dx);
      const absY = Math.abs(dy);
      const THRESHOLD = 18;
      if (Math.max(absX, absY) < THRESHOLD) return;
      if (absX > absY) {
        setDirection(dx > 0 ? 1 : -1, 0);
      } else {
        setDirection(0, dy > 0 ? 1 : -1);
      }
      if (!running) startGame();
    },
    { passive: true }
  );

  window.addEventListener("keydown", handleKey);
  window.addEventListener("resize", resizeCanvas);

  function draw() {
    if (!cellPx) return;
    ctx.clearRect(0, 0, canvas.width, canvas.height);

    // tablero a cuadros suaves
    for (let y = 0; y < GRID_SIZE; y++) {
      for (let x = 0; x < GRID_SIZE; x++) {
        ctx.fillStyle = (x + y) % 2 === 0 ? "#1e293b" : "#1a2436";
        ctx.fillRect(x * cellPx, y * cellPx, cellPx, cellPx);
      }
    }

    // comida
    if (food) {
      ctx.fillStyle = "#f59e0b";
      const pad = cellPx * 0.18;
      ctx.beginPath();
      ctx.roundRect(
        food.x * cellPx + pad,
        food.y * cellPx + pad,
        cellPx - pad * 2,
        cellPx - pad * 2,
        cellPx * 0.3
      );
      ctx.fill();
    }

    // gusanito
    snake.forEach((seg, i) => {
      ctx.fillStyle = i === 0 ? "#22c55e" : "#16a34a";
      const pad = i === 0 ? cellPx * 0.06 : cellPx * 0.12;
      ctx.beginPath();
      ctx.roundRect(
        seg.x * cellPx + pad,
        seg.y * cellPx + pad,
        cellPx - pad * 2,
        cellPx - pad * 2,
        cellPx * 0.35
      );
      ctx.fill();
    });
  }

  function tick(timestamp) {
    rafId = requestAnimationFrame(tick);
    if (!running || paused) {
      lastTick = timestamp;
      return;
    }
    if (timestamp - lastTick < speedMs) return;
    lastTick = timestamp;

    direction = pendingDirection;
    const head = snake[0];
    const newHead = { x: head.x + direction.x, y: head.y + direction.y };

    // colisión con paredes
    if (
      newHead.x < 0 ||
      newHead.x >= GRID_SIZE ||
      newHead.y < 0 ||
      newHead.y >= GRID_SIZE
    ) {
      return gameOver();
    }

    // colisión consigo mismo
    if (snake.some((seg) => seg.x === newHead.x && seg.y === newHead.y)) {
      return gameOver();
    }

    snake.unshift(newHead);

    if (food && newHead.x === food.x && newHead.y === food.y) {
      score += 1;
      scoreEl.textContent = score;
      speedMs = Math.max(MIN_SPEED_MS, BASE_SPEED_MS - score * SPEED_STEP_MS);
      placeFood();
    } else {
      snake.pop();
    }

    draw();
  }

  function gameOver() {
    running = false;
    if (score > best) {
      best = score;
      localStorage.setItem(STORAGE_KEY, String(best));
      bestEl.textContent = best;
    }
    overlayTitle.textContent = "¡Chocaste! 💥";
    overlayText.textContent = `Puntuación: ${score}. Toca "Jugar de nuevo" para intentarlo otra vez.`;
    startBtn.textContent = "Jugar de nuevo";
    overlay.classList.remove("hidden");
    pauseBtn.textContent = "⏸";
  }

  function startGame() {
    resetGame();
    running = true;
    paused = false;
    overlay.classList.add("hidden");
    pauseBtn.textContent = "⏸";
    lastTick = performance.now();
  }

  function togglePause() {
    if (!running) return;
    paused = !paused;
    pauseBtn.textContent = paused ? "▶" : "⏸";
    if (paused) {
      overlayTitle.textContent = "Pausa ⏸";
      overlayText.textContent = "Toca continuar para seguir jugando.";
      startBtn.textContent = "Continuar";
      overlay.classList.remove("hidden");
    } else {
      overlay.classList.add("hidden");
    }
  }

  startBtn.addEventListener("click", () => {
    if (running && paused) {
      togglePause();
    } else {
      startGame();
    }
  });

  pauseBtn.addEventListener("click", togglePause);
  restartBtn.addEventListener("click", startGame);

  resizeCanvas();
  resetGame();
  rafId = requestAnimationFrame(tick);
})();
