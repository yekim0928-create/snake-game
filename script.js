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

  // ---------- DOM ----------
  const startScreen = document.getElementById("start-screen");
  const gameScreen = document.getElementById("game-screen");
  const gameoverScreen = document.getElementById("gameover-screen");

  const startBtn = document.getElementById("start-btn");
  const restartBtn = document.getElementById("restart-btn");
  const obstacleModeCheckbox = document.getElementById("obstacle-mode-checkbox");

  const canvas = document.getElementById("game-canvas");
  const ctx = canvas.getContext("2d");

  const scoreEl = document.getElementById("score");
  const highScoreEl = document.getElementById("high-score");
  const levelEl = document.getElementById("level");
  const finalScoreEl = document.getElementById("final-score");
  const newHighNoteEl = document.getElementById("new-high-note");
  const pauseOverlay = document.getElementById("pause-overlay");

  // ---------- 상태 ----------
  let snake = [];
  let direction = { x: 1, y: 0 };
  let pendingDirection = { x: 1, y: 0 };
  let food = { x: 0, y: 0 };
  let obstacles = [];
  let obstaclesEnabled = false;
  let score = 0;
  let level = 1;
  let tickMs = BASE_TICK_MS;
  let highScore = Number(localStorage.getItem(HIGH_SCORE_KEY)) || 0;
  let isPaused = false;
  let isGameOver = false;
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
    direction = { x: 1, y: 0 };
    pendingDirection = { x: 1, y: 0 };
    score = 0;
    level = 1;
    tickMs = BASE_TICK_MS;
    isPaused = false;
    isGameOver = false;
    obstaclesEnabled = obstacleModeCheckbox.checked;
    obstacles = [];

    scoreEl.textContent = score;
    levelEl.textContent = level;
    pauseOverlay.classList.add("hidden");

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
    food = candidate;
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
    if (isPaused || isGameOver) return;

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
      score += 10;
      scoreEl.textContent = score;
      checkLevelUp();
      placeFood();
    } else {
      snake.pop();
    }

    draw();
  }

  function gameOver() {
    isGameOver = true;
    stopLoop();

    if (score > highScore) {
      highScore = score;
      localStorage.setItem(HIGH_SCORE_KEY, String(highScore));
      highScoreEl.textContent = highScore;
      newHighNoteEl.classList.remove("hidden");
    } else {
      newHighNoteEl.classList.add("hidden");
    }

    finalScoreEl.textContent = score;
    showScreen(gameoverScreen);
  }

  // ---------- 렌더링 ----------
  function draw() {
    ctx.fillStyle = "#10151d";
    ctx.fillRect(0, 0, canvas.width, canvas.height);

    // 장애물
    ctx.fillStyle = "#795548";
    obstacles.forEach((o) => {
      ctx.fillRect(
        o.x * CELL_SIZE + 1,
        o.y * CELL_SIZE + 1,
        CELL_SIZE - 2,
        CELL_SIZE - 2
      );
    });

    // 먹이
    ctx.fillStyle = "#ff5252";
    ctx.fillRect(
      food.x * CELL_SIZE + 1,
      food.y * CELL_SIZE + 1,
      CELL_SIZE - 2,
      CELL_SIZE - 2
    );

    // 지렁이
    snake.forEach((seg, i) => {
      ctx.fillStyle = i === 0 ? "#8bc34a" : "#4caf50";
      ctx.fillRect(
        seg.x * CELL_SIZE + 1,
        seg.y * CELL_SIZE + 1,
        CELL_SIZE - 2,
        CELL_SIZE - 2
      );
    });
  }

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
    if (isGameOver) return;
    isPaused = !isPaused;
    pauseOverlay.classList.toggle("hidden", !isPaused);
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
    initGame();
    showScreen(gameScreen);
    draw();
    startLoop();
  }
})();
