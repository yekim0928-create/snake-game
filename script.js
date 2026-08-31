(function () {
  "use strict";

  // ---------- 설정 ----------
  const GRID_SIZE = 20;          // 칸 개수 (20 x 20)
  const CELL_SIZE = 20;          // 칸 픽셀 크기 (canvas 400x400)
  const HIGH_SCORE_KEY = "snakeGameHighScore";

  const BASE_TICK_MS = 120;      // 레벨 1 이동 주기(ms)
  const MIN_TICK_MS = 55;        // 최고 속도 하한선
  const SPEED_STEP_MS = 8;       // 레벨업마다 줄어드는 시간(ms)
  const LEVEL_UP_SCORE = 30;     // 이 점수마다 레벨업 (먹이 3개)

  const BASE_OBSTACLE_COUNT = 5; // 장애물 모드 시작 시 개수
  const MAX_OBSTACLES = 20;      // 장애물 최대 개수
  const OBSTACLE_SAFE_DIST = 4;  // 초기 배치 시 지렁이와의 최소 맨해튼 거리
  const OBSTACLE_SPAWN_SAFE_DIST = 3; // 레벨업 중 추가 배치 시 최소 거리

  const NORMAL_FOOD_SCORE = 10;
  const BONUS_FOOD_SCORE = 30;
  const BONUS_FOOD_CHANCE = 0.25;
  const BONUS_FOOD_DURATION_MS = 5000;

  const COUNTDOWN_STEPS = ["3", "2", "1", "GO!"];
  const COUNTDOWN_STEP_MS = 550;

  // ---------- DOM ----------
  const startScreen = document.getElementById("start-screen");
  const gameScreen = document.getElementById("game-screen");
  const gameoverScreen = document.getElementById("gameover-screen");

  const startBtn = document.getElementById("start-btn");
  const restartBtn = document.getElementById("restart-btn");
  const obstacleModeCheckbox = document.getElementById("obstacle-mode-checkbox");

  const canvas = document.getElementById("game-canvas");
  const ctx = canvas.getContext("2d");
  const canvasWrap = document.querySelector(".canvas-wrap");

  const scoreBoxEl = document.getElementById("score-box");
  const scoreEl = document.getElementById("score");
  const highScoreEl = document.getElementById("high-score");
  const highScoreBadge = document.getElementById("high-score-badge");
  const levelEl = document.getElementById("level");
  const finalScoreEl = document.getElementById("final-score");
  const finalLevelEl = document.getElementById("final-level");
  const finalLengthEl = document.getElementById("final-length");
  const newHighNoteEl = document.getElementById("new-high-note");
  const pauseOverlay = document.getElementById("pause-overlay");

  // ---------- 상태 ----------
  let snake = [];
  let prevSnake = [];
  let direction = { x: 1, y: 0 };
  let pendingDirection = { x: 1, y: 0 };
  let food = { x: 0, y: 0, isBonus: false, expiresAt: null };
  let obstacles = [];
  let obstaclesEnabled = false;
  let score = 0;
  let level = 1;
  let tickMs = BASE_TICK_MS;
  let tickStartTime = 0;
  let highScore = Number(localStorage.getItem(HIGH_SCORE_KEY)) || 0;
  let newHighScoreThisRun = false;
  let isPaused = false;
  let isGameOver = false;
  let isCountingDown = false;
  let countdownText = null;
  let countdownTimerId = null;
  let loopId = null;

  highScoreEl.textContent = highScore;

  // ---------- 화면 전환 ----------
  function showScreen(screen) {
    [startScreen, gameScreen, gameoverScreen].forEach((s) =>
      s.classList.add("hidden")
    );
    screen.classList.remove("hidden");
  }

  // ---------- 초기화 ----------
  function initGame() {
    const mid = Math.floor(GRID_SIZE / 2);
    snake = [
      { x: mid - 1, y: mid },
      { x: mid - 2, y: mid },
      { x: mid - 3, y: mid },
    ];
    prevSnake = snake.map((seg) => ({ ...seg }));
    direction = { x: 1, y: 0 };
    pendingDirection = { x: 1, y: 0 };
    score = 0;
    level = 1;
    tickMs = BASE_TICK_MS;
    tickStartTime = performance.now();
    isPaused = false;
    isGameOver = false;
    newHighScoreThisRun = false;
    obstaclesEnabled = obstacleModeCheckbox.checked;
    obstacles = [];

    scoreEl.textContent = score;
    levelEl.textContent = level;
    pauseOverlay.classList.add("hidden");
    highScoreBadge.classList.add("hidden");
    canvasWrap.classList.remove("shake", "flash");

    if (obstaclesEnabled) {
      for (let i = 0; i < BASE_OBSTACLE_COUNT; i++) {
        addObstacle(OBSTACLE_SAFE_DIST);
      }
    }
    placeFood();
  }

  function manhattanDistToSnake(cell) {
    return Math.min(
      ...snake.map((seg) => Math.abs(seg.x - cell.x) + Math.abs(seg.y - cell.y))
    );
  }

  function isCellOccupied(cell) {
    return (
      snake.some((seg) => seg.x === cell.x && seg.y === cell.y) ||
      obstacles.some((o) => o.x === cell.x && o.y === cell.y) ||
      (food && food.x === cell.x && food.y === cell.y)
    );
  }

  function addObstacle(safeDist) {
    if (obstacles.length >= MAX_OBSTACLES) return;
    let candidate;
    let attempts = 0;
    do {
      candidate = {
        x: Math.floor(Math.random() * GRID_SIZE),
        y: Math.floor(Math.random() * GRID_SIZE),
      };
      attempts++;
    } while (
      attempts < 200 &&
      (isCellOccupied(candidate) || manhattanDistToSnake(candidate) < safeDist)
    );
    if (attempts < 200) {
      obstacles.push(candidate);
    }
  }

  function placeFood() {
    let candidate;
    do {
      candidate = {
        x: Math.floor(Math.random() * GRID_SIZE),
        y: Math.floor(Math.random() * GRID_SIZE),
      };
    } while (
      snake.some((seg) => seg.x === candidate.x && seg.y === candidate.y) ||
      obstacles.some((o) => o.x === candidate.x && o.y === candidate.y)
    );
    const isBonus = Math.random() < BONUS_FOOD_CHANCE;
    food = {
      x: candidate.x,
      y: candidate.y,
      isBonus,
      expiresAt: isBonus ? Date.now() + BONUS_FOOD_DURATION_MS : null,
    };
  }

  // ---------- 난이도 ----------
  function applyLevel(newLevel) {
    const gained = newLevel - level;
    level = newLevel;
    levelEl.textContent = level;
    tickMs = Math.max(MIN_TICK_MS, BASE_TICK_MS - (level - 1) * SPEED_STEP_MS);
    startLoop(); // 새 속도로 루프 재시작

    if (obstaclesEnabled && gained > 0) {
      for (let i = 0; i < gained; i++) {
        addObstacle(OBSTACLE_SPAWN_SAFE_DIST);
      }
    }
  }

  function checkLevelUp() {
    const targetLevel = Math.floor(score / LEVEL_UP_SCORE) + 1;
    if (targetLevel > level) {
      applyLevel(targetLevel);
    }
  }

  function pulseScoreBox() {
    scoreBoxEl.classList.remove("pop");
    void scoreBoxEl.offsetWidth; // 리플로우를 강제해 애니메이션 재시작
    scoreBoxEl.classList.add("pop");
  }

  function updateLiveHighScore() {
    if (score > highScore) {
      highScore = score;
      localStorage.setItem(HIGH_SCORE_KEY, String(highScore));
      highScoreEl.textContent = highScore;
      if (!newHighScoreThisRun) {
        newHighScoreThisRun = true;
        highScoreBadge.classList.remove("hidden");
      }
    }
  }

  // ---------- 게임 루프 ----------
  function startLoop() {
    if (loopId) clearInterval(loopId);
    loopId = setInterval(tick, tickMs);
  }

  function stopLoop() {
    if (loopId) clearInterval(loopId);
    loopId = null;
  }

  function tick() {
    if (isPaused || isGameOver || isCountingDown) return;

    // 보너스 먹이 시간 초과 시 새로 배치
    if (food.isBonus && food.expiresAt && Date.now() > food.expiresAt) {
      placeFood();
    }

    prevSnake = snake.map((seg) => ({ ...seg }));
    tickStartTime = performance.now();

    direction = pendingDirection;
    const head = snake[0];
    const newHead = { x: head.x + direction.x, y: head.y + direction.y };

    // 벽 충돌
    if (
      newHead.x < 0 ||
      newHead.x >= GRID_SIZE ||
      newHead.y < 0 ||
      newHead.y >= GRID_SIZE
    ) {
      return gameOver();
    }

    // 자기 몸통 충돌
    if (snake.some((seg) => seg.x === newHead.x && seg.y === newHead.y)) {
      return gameOver();
    }

    // 장애물 충돌
    if (obstacles.some((o) => o.x === newHead.x && o.y === newHead.y)) {
      return gameOver();
    }

    snake.unshift(newHead);

    // 먹이 섭취
    if (newHead.x === food.x && newHead.y === food.y) {
      score += food.isBonus ? BONUS_FOOD_SCORE : NORMAL_FOOD_SCORE;
      scoreEl.textContent = score;
      pulseScoreBox();
      checkLevelUp();
      updateLiveHighScore();
      placeFood();
    } else {
      snake.pop();
    }
  }

  function gameOver() {
    isGameOver = true;
    stopLoop();

    finalScoreEl.textContent = score;
    finalLevelEl.textContent = level;
    finalLengthEl.textContent = snake.length;
    newHighNoteEl.classList.toggle("hidden", !newHighScoreThisRun);

    canvasWrap.classList.add("shake", "flash");
    setTimeout(() => {
      canvasWrap.classList.remove("shake", "flash");
      showScreen(gameoverScreen);
    }, 320);
  }

  // ---------- 카운트다운 ----------
  function startCountdown() {
    if (countdownTimerId) clearTimeout(countdownTimerId);
    isCountingDown = true;
    let idx = 0;
    countdownText = COUNTDOWN_STEPS[idx];

    function step() {
      idx++;
      if (idx >= COUNTDOWN_STEPS.length) {
        countdownText = null;
        isCountingDown = false;
        startLoop();
        return;
      }
      countdownText = COUNTDOWN_STEPS[idx];
      countdownTimerId = setTimeout(step, COUNTDOWN_STEP_MS);
    }
    countdownTimerId = setTimeout(step, COUNTDOWN_STEP_MS);
  }

  // ---------- 렌더링 ----------
  function roundedRectPath(x, y, w, h, r) {
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.arcTo(x + w, y, x + w, y + h, r);
    ctx.arcTo(x + w, y + h, x, y + h, r);
    ctx.arcTo(x, y + h, x, y, r);
    ctx.arcTo(x, y, x + w, y, r);
    ctx.closePath();
  }

  function drawGrid() {
    ctx.strokeStyle = "rgba(255, 255, 255, 0.04)";
    ctx.lineWidth = 1;
    for (let i = 1; i < GRID_SIZE; i++) {
      const p = i * CELL_SIZE + 0.5;
      ctx.beginPath();
      ctx.moveTo(p, 0);
      ctx.lineTo(p, canvas.height);
      ctx.stroke();
      ctx.beginPath();
      ctx.moveTo(0, p);
      ctx.lineTo(canvas.width, p);
      ctx.stroke();
    }
  }

  function drawObstacles() {
    obstacles.forEach((o) => {
      ctx.fillStyle = "#795548";
      roundedRectPath(o.x * CELL_SIZE + 1, o.y * CELL_SIZE + 1, CELL_SIZE - 2, CELL_SIZE - 2, 3);
      ctx.fill();
      ctx.strokeStyle = "#5d4037";
      ctx.lineWidth = 1;
      ctx.stroke();
    });
  }

  function drawFood() {
    const pulse = 0.82 + Math.sin(performance.now() / 180) * 0.12;
    const cx = food.x * CELL_SIZE + CELL_SIZE / 2;
    const cy = food.y * CELL_SIZE + CELL_SIZE / 2;
    const radius = Math.max(2, (CELL_SIZE / 2 - 2) * pulse);

    ctx.beginPath();
    ctx.fillStyle = food.isBonus ? "#ffd54f" : "#ff5252";
    ctx.arc(cx, cy, radius, 0, Math.PI * 2);
    ctx.fill();

    if (food.isBonus && food.expiresAt) {
      const remain = Math.max(0, (food.expiresAt - Date.now()) / BONUS_FOOD_DURATION_MS);
      ctx.beginPath();
      ctx.strokeStyle = "#fff3c4";
      ctx.lineWidth = 2;
      ctx.arc(cx, cy, CELL_SIZE / 2, -Math.PI / 2, -Math.PI / 2 + remain * Math.PI * 2);
      ctx.stroke();
    }
  }

  function drawEyes(px, py, dir) {
    ctx.fillStyle = "#10151d";
    const r = 2;
    let e1, e2;
    if (dir.x === 1) {
      e1 = { x: px + CELL_SIZE - 6, y: py + 5 };
      e2 = { x: px + CELL_SIZE - 6, y: py + CELL_SIZE - 7 };
    } else if (dir.x === -1) {
      e1 = { x: px + 6, y: py + 5 };
      e2 = { x: px + 6, y: py + CELL_SIZE - 7 };
    } else if (dir.y === 1) {
      e1 = { x: px + 5, y: py + CELL_SIZE - 6 };
      e2 = { x: px + CELL_SIZE - 7, y: py + CELL_SIZE - 6 };
    } else {
      e1 = { x: px + 5, y: py + 6 };
      e2 = { x: px + CELL_SIZE - 7, y: py + 6 };
    }
    ctx.beginPath();
    ctx.arc(e1.x, e1.y, r, 0, Math.PI * 2);
    ctx.fill();
    ctx.beginPath();
    ctx.arc(e2.x, e2.y, r, 0, Math.PI * 2);
    ctx.fill();
  }

  function drawSnake(t) {
    snake.forEach((seg, i) => {
      const prevSeg = prevSnake[i] || prevSnake[prevSnake.length - 1] || seg;
      const dx = prevSeg.x + (seg.x - prevSeg.x) * t;
      const dy = prevSeg.y + (seg.y - prevSeg.y) * t;
      const px = dx * CELL_SIZE;
      const py = dy * CELL_SIZE;

      ctx.fillStyle = i === 0 ? "#8bc34a" : "#4caf50";
      roundedRectPath(px + 1, py + 1, CELL_SIZE - 2, CELL_SIZE - 2, i === 0 ? 6 : 4);
      ctx.fill();

      if (i === 0) drawEyes(px, py, direction);
    });
  }

  function drawCountdownOverlay() {
    ctx.fillStyle = "rgba(16, 21, 29, 0.55)";
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    ctx.fillStyle = "#f0f0f0";
    ctx.font = "bold 64px 'Segoe UI', sans-serif";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText(countdownText, canvas.width / 2, canvas.height / 2);
    ctx.textAlign = "start";
    ctx.textBaseline = "alphabetic";
  }

  function draw(t) {
    ctx.fillStyle = "#10151d";
    ctx.fillRect(0, 0, canvas.width, canvas.height);
    drawGrid();
    drawObstacles();
    drawFood();
    drawSnake(t);
    if (countdownText) drawCountdownOverlay();
  }

  function renderLoop(now) {
    requestAnimationFrame(renderLoop);
    if (gameScreen.classList.contains("hidden")) return;

    let t = 1;
    if (!isPaused && !isGameOver && !isCountingDown) {
      t = Math.min(1, (now - tickStartTime) / tickMs);
    }
    draw(t);
  }
  requestAnimationFrame(renderLoop);

  // ---------- 입력 ----------
  const KEY_DIRECTIONS = {
    ArrowUp: { x: 0, y: -1 },
    ArrowDown: { x: 0, y: 1 },
    ArrowLeft: { x: -1, y: 0 },
    ArrowRight: { x: 1, y: 0 },
  };

  function isOpposite(a, b) {
    return a.x === -b.x && a.y === -b.y;
  }

  function togglePause() {
    if (isGameOver || isCountingDown) return;
    isPaused = !isPaused;
    pauseOverlay.classList.toggle("hidden", !isPaused);
    if (!isPaused) {
      // 재개 시 보간 기준점을 다시 잡아 순간이동처럼 보이지 않게 함
      tickStartTime = performance.now();
    }
  }

  document.addEventListener("keydown", (e) => {
    if (gameScreen.classList.contains("hidden")) {
      // 게임오버 화면에서 Enter로 재시작
      if (e.code === "Enter" && !gameoverScreen.classList.contains("hidden")) {
        e.preventDefault();
        beginGame();
      }
      return;
    }

    if (isCountingDown) return;

    if (e.code === "Space") {
      e.preventDefault();
      togglePause();
      return;
    }

    const newDir = KEY_DIRECTIONS[e.key];
    if (!newDir || isPaused || isGameOver) return;

    // 현재 진행 방향의 반대로는 즉시 전환 불가
    if (isOpposite(newDir, direction)) return;

    pendingDirection = newDir;
  });

  // ---------- 버튼 ----------
  startBtn.addEventListener("click", beginGame);
  restartBtn.addEventListener("click", beginGame);

  function beginGame() {
    stopLoop();
    initGame();
    showScreen(gameScreen);
    startCountdown();
  }
})();
