// Основные элементы
const app = document.querySelector(".app");
const board = document.getElementById("board");
const movesEl = document.getElementById("moves");
const roundText = document.getElementById("roundText");
const timeText = document.getElementById("timeText");
const timeBar = document.getElementById("timeBar");
const timebarWrap = document.getElementById("timebar");
const timerStat = document.getElementById("timerStat");

// Экраны
const screens = {
  menu: document.getElementById("menuScreen"),
  difficulty: document.getElementById("difficultyScreen"),
  game: document.getElementById("gameScreen")
};

// Модалки и кнопки
const backBtn = document.getElementById("backBtn");
const playBtn = document.getElementById("playBtn");
const winOverlay = document.getElementById("winOverlay");
const toast = document.getElementById("toast");

// Конфигурация игры
const modes = {
  easy: { pairs: 6, cols: 3, rounds: Infinity, timer: false },
  medium: { 
    pairs: 8, 
    cols: 4, 
    rounds: 5, 
    timer: true, 
    baseTime: 300 // 5 минут
  },
  hard: { 
    pairs: 10, 
    cols: 4, 
    rounds: 3, 
    timer: true, 
    baseTime: 180 // 3 минуты
  }
};

const symbols = ["🍕", "🚀", "🦄", "🐱", "🌵", "🎸", "🍦", "🎈", "💎", "🧩", "🎁", "🍄", "🐙", "🔥", "⭐", "🥑"];

// Состояние игры (firstCard, secondCard, lockBoard — только логика карт)
let state = {
  mode: null,
  round: 1,
  moves: 0,
  matchedPairs: 0,
  lockBoard: false,
  firstCard: null,
  secondCard: null,
  timerId: null,
  timeLeft: 0,
  totalTime: 0
};

// --- АУДИО (Синтезатор, без файлов) ---
const audioCtx = new (window.AudioContext || window.webkitAudioContext)();
function playTone(freq, type, duration) {
  if (audioCtx.state === 'suspended') audioCtx.resume();
  const osc = audioCtx.createOscillator();
  const gain = audioCtx.createGain();
  osc.type = type;
  osc.frequency.value = freq;
  osc.connect(gain);
  gain.connect(audioCtx.destination);
  osc.start();
  gain.gain.exponentialRampToValueAtTime(0.00001, audioCtx.currentTime + duration);
  osc.stop(audioCtx.currentTime + duration);
}

const sounds = {
  flip: () => playTone(400, 'sine', 0.1),
  match: () => { playTone(600, 'sine', 0.1); setTimeout(() => playTone(800, 'triangle', 0.2), 100); },
  error: () => playTone(200, 'sawtooth', 0.3),
  win: () => { playTone(500, 'sine', 0.2); setTimeout(() => playTone(700, 'sine', 0.2), 200); setTimeout(() => playTone(900, 'triangle', 0.4), 400); }
};

// --- УПРАВЛЕНИЕ ЭКРАНАМИ ---
function showScreen(name) {
  Object.values(screens).forEach(s => s.classList.remove('is-active'));
  screens[name].classList.add('is-active');
  
  if (name === 'menu') {
    backBtn.style.opacity = '0';
    backBtn.style.pointerEvents = 'none';
  } else {
    backBtn.style.opacity = '1';
    backBtn.style.pointerEvents = 'all';
  }
}

// --- ИГРОВАЯ ЛОГИКА ---

function initGame(modeKey) {
  state.mode = modeKey;
  state.round = 1;
  state.moves = 0;
  startRound();
  showScreen('game');
}

function startRound() {
  state.matchedPairs = 0;
  state.firstCard = null;
  state.secondCard = null;
  state.lockBoard = false;
  
  // Обновляем UI
  movesEl.textContent = state.moves;
  const config = modes[state.mode];
  roundText.textContent = config.rounds === Infinity ? state.round : `${state.round}/${config.rounds}`;
  
  // Таймер
  stopTimer();
  if (config.timer) {
    timerStat.style.display = 'flex';
    timebarWrap.style.display = 'block';
    startTimer();
  } else {
    timerStat.style.display = 'none';
    timebarWrap.style.display = 'none';
  }

  generateBoard();
}

function generateBoard() {
  board.innerHTML = '';
  const config = modes[state.mode];
  board.style.setProperty('--cols', config.cols);

  // Выбираем иконки и дублируем
  let deck = symbols.slice(0, config.pairs);
  deck = [...deck, ...deck];
  deck.sort(() => Math.random() - 0.5);

  deck.forEach((symbol, index) => {
    const card = document.createElement('div');
    card.classList.add('card');
    card.dataset.symbol = symbol;
    // Staggered animation: каждая карта появляется чуть позже предыдущей
    card.style.animationDelay = `${index * 0.05}s`; 

    card.innerHTML = `
      <div class="card-inner">
        <div class="card-face card-front"></div>
        <div class="card-face card-back">${symbol}</div>
      </div>
    `;
    
    card.addEventListener('click', () => handleCardClick(card));
    board.appendChild(card);
  });
}

function handleCardClick(card) {
  if (state.lockBoard || card.classList.contains('is-flipped') || card.classList.contains('matched')) return;

  card.classList.add('is-flipped');
  sounds.flip();

  if (!state.firstCard) {
    state.firstCard = card;
  } else {
    state.secondCard = card;
    state.lockBoard = true;
    state.moves++;
    movesEl.textContent = state.moves;
    checkForMatch();
  }
}

function checkForMatch() {
  const isMatch = state.firstCard.dataset.symbol === state.secondCard.dataset.symbol;

  if (isMatch) {
    disableCards();
  } else {
    unflipCards();
  }
}

function disableCards() {
  // Карты остаются в DOM, на месте; только добавляем состояние matched и отключаем клик
  const card1 = state.firstCard;
  const card2 = state.secondCard;
  setTimeout(() => {
    card1.classList.add('matched');
    card2.classList.add('matched');
    sounds.match();
    showToast("Отлично! 👍");
    state.matchedPairs++;
    resetBoard();
    if (state.matchedPairs === modes[state.mode].pairs) {
      setTimeout(endRound, 1000);
    }
  }, 320);
}

// Тайминг несовпадения: сначала вторая карта дооткрывается, потом 900–1100 ms просмотра
const FLIP_DURATION_MS = 550;
const VIEW_AFTER_FLIP_MS = 1000;
const MISMATCH_CLOSE_DELAY_MS = FLIP_DURATION_MS + VIEW_AFTER_FLIP_MS;

function unflipCards() {
  const card1 = state.firstCard;
  const card2 = state.secondCard;

  // Сообщение и звук — только когда закрываем, после того как игрок увидел обе карты
  setTimeout(() => {
    sounds.error();
    showToast("Не совпало! 😕");
    card1.classList.remove('is-flipped');
    card2.classList.remove('is-flipped');
    resetBoard();
  }, MISMATCH_CLOSE_DELAY_MS);
}

function resetBoard() {
  state.firstCard = null;
  state.secondCard = null;
  state.lockBoard = false;
}

function endRound() {
  stopTimer();
  const config = modes[state.mode];
  
  if (state.round >= config.rounds && config.rounds !== Infinity) {
    gameWin();
  } else {
    state.round++;
    showToast(`Раунд ${state.round} начинается! 🚀`);
    setTimeout(startRound, 1000);
  }
}

// --- ТАЙМЕР ---
function startTimer() {
  const config = modes[state.mode];
  
  // Берем базовое время из конфига. 
  // Если это не первый раунд, можем немного уменьшать время (на 10 сек за раунд), 
  // чтобы игроку не было слишком скучно, но не меньше 1 минуты.
  let calculatedTime = config.baseTime - ((state.round - 1) * 10);
  
  state.totalTime = Math.max(calculatedTime, 60); 
  state.timeLeft = state.totalTime;
  
  updateTimerUI();
  
  // Очистим старый интервал перед запуском нового
  if (state.timerId) clearInterval(state.timerId);
  
  state.timerId = setInterval(() => {
    state.timeLeft--;
    updateTimerUI();
    
    if (state.timeLeft <= 0) {
      clearInterval(state.timerId);
      haptic("warning"); // Виброотклик, если доступен
      showToast("Время вышло! 😱");
      setTimeout(goToMenu, 1500);
    }
  }, 1000);
}

function updateTimerUI() {
  const min = Math.floor(state.timeLeft / 60);
  const sec = state.timeLeft % 60;
  timeText.textContent = `${min}:${sec < 10 ? '0'+sec : sec}`;
  
  const pct = (state.timeLeft / state.totalTime) * 100;
  timeBar.style.width = `${pct}%`;
  
  if (pct < 30) timebarWrap.classList.add('low');
  else timebarWrap.classList.remove('low');
}

function stopTimer() {
  clearInterval(state.timerId);
}

// --- UI HELPERS ---
function showToast(msg) {
  toast.textContent = msg;
  toast.classList.add('show');
  setTimeout(() => toast.classList.remove('show'), 1500);
}

function gameWin() {
  document.getElementById('winMoves').textContent = state.moves;
  document.getElementById('winTime').textContent = timeText.textContent;
  winOverlay.classList.add('active');
  sounds.win();
}

function goToMenu() {
  stopTimer();
  winOverlay.classList.remove('active');
  showScreen('menu');
}

// --- LISTENERS ---
playBtn.addEventListener('click', () => showScreen('difficulty'));
backBtn.addEventListener('click', goToMenu);

document.querySelectorAll('[data-mode]').forEach(btn => {
  btn.addEventListener('click', () => initGame(btn.dataset.mode));
});

// Запуск
showScreen('menu');