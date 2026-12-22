// Parental control screen with educational mini-games
// This screen appears before location transitions and battles when parental control is enabled

// @ts-nocheck — this is a new experimental screen; strict DOM types are not yet annotated.
// No external imports needed — this screen is self-contained.

/** @typedef {'snake' | 'pyramid' | 'house'} MathGameType */
/** @typedef {'word_from_picture' | 'ugly_word' | 'connect_correct'} RussianGameType */

/**
 * @typedef {object} MathGameState
 * @property {MathGameType} type
 * @property {number[]} numbers
 * @property {number[]} correctOrder
 * @property {number[][]} selected
 * @property {number} moves
 * @property {number} maxMoves
 * @property {boolean} completed
 */

/**
 * @typedef {object} RussianGameState
 * @property {RussianGameType} type
 * @property {string} word
 * @property {string[]} jumbled
 * @property {number[]} selected
 * @property {string} correctWord
 * @property {string[]} correctLetters
 * @property {boolean} completed
 */

/**
 * @typedef {object} ParentalControlState
 * @property {boolean} enabled
 * @property {string | null} difficulty
 * @property {'math' | 'russian' | null} currentGame
 * @property {string | null} currentTask
 * @property {MathGameState | null} mathGame
 * @property {RussianGameState | null} russianGame
 * @property {boolean} gameActive
 * @property {boolean} gameCompleted
 * @property {number} timeRemaining
 * @property {boolean} transitionBlocked
 */

/**
 * @returns {MathGameState}
 */
function initMathGame() {
  return {
    type: 'snake',
    numbers: [],
    correctOrder: [],
    selected: [],
    moves: 0,
    maxMoves: 10,
    completed: false,
  };
}

/**
 * @returns {RussianGameState}
 */
function initRussianGame() {
  return {
    type: 'word_from_picture',
    word: '',
    jumbled: [],
    selected: [],
    correctWord: '',
    correctLetters: [],
    completed: false,
  };
}

/**
 * @param {any} task
 * @returns {HTMLDivElement}
 */
function createMathSnakeGame(task) {
  const container = document.createElement('div');
  container.className = 'math-game-container';
  container.innerHTML = `
    <div class="game-title">Математика: Змейка</div>
    <div class="game-instructions">${task.description}</div>
    <div class="game-board" id="snake-board">
      ${task.numbers.map((/** @type {number} */ num, /** @type {number} */ i) => `
        <div class="number-cell" data-index="${i}" draggable="true">
          <span class="number" draggable="false">${num}</span>
        </div>
      `).join('')}
    </div>
    <div class="game-target" id="snake-target">
      ${task.correctOrder.map((/** @type {number} */ num) => `<span class="target-number">${num}</span>`).join('')}
    </div>
    <div class="game-controls">
      <button class="btn btn-reset" id="snake-reset">Начать заново</button>
    </div>
  `;

  // Make cells draggable
  const cells = container.querySelectorAll('.number-cell');
  cells.forEach(/** @param {HTMLElement} cell */ (cell) => {
    cell.addEventListener('dragstart', (e) => {
      cell.classList.add('dragging');
      if (e.dataTransfer) e.dataTransfer.setData('index', cell.dataset.index ?? '');
    });

    cell.addEventListener('dragenter', (e) => {
      e.preventDefault();
      /** @type {HTMLElement} */ (e.target).classList.add('over');
    });

    cell.addEventListener('dragleave', (e) => {
      /** @type {HTMLElement} */ (e.target).classList.remove('over');
    });

    cell.addEventListener('drop', (e) => {
      e.preventDefault();
      /** @type {HTMLElement} */ (e.target).classList.remove('over');
      const fromIndex = e.dataTransfer?.getData('index') ?? '';
      const toIndex = cell.dataset.index ?? '';

      // Swap numbers
      const fromCell = container.querySelector(`.number-cell[data-index="${fromIndex}"]`);
      const toCell = cell;

      if (fromCell) {
        const fromNum = fromCell.querySelector('.number')?.textContent ?? '';
        const toNum = toCell.querySelector('.number')?.textContent ?? '';

        const fromNumberEl = fromCell.querySelector('.number');
        const toNumberEl = toCell.querySelector('.number');
        if (fromNumberEl) fromNumberEl.textContent = toNum;
        if (toNumberEl) toNumberEl.textContent = fromNum;
      }

      checkSnakeCompletion(container);
    });

    cell.addEventListener('dragend', (e) => {
      /** @type {HTMLElement} */ (e.target).classList.remove('dragging');
    });
  });

  return container;
}

/**
 * @param {any} task
 * @returns {HTMLDivElement}
 */
function createMathPyramidGame(task) {
  const container = document.createElement('div');
  container.className = 'math-game-container';
  container.innerHTML = `
    <div class="game-title">Математика: Пирамидка</div>
    <div class="game-instructions">${task.description}</div>
    <div class="pyramid-board" id="pyramid-board">
      <div class="pyramid-row">
        <div class="pyramid-cell" id="pyramid-top">${task.pyramid?.[0]?.value ?? ''}</div>
      </div>
      <div class="pyramid-row">
        <div class="pyramid-cell" id="pyramid-left">${task.pyramid?.[1]?.value ?? ''}</div>
        <div class="pyramid-cell" id="pyramid-right">${task.pyramid?.[2]?.value ?? ''}</div>
      </div>
      <div class="pyramid-row">
        ${(task.pyramid?.slice(3) ?? []).map((/** @type {any} */ _cell, /** @type {number} */ i) => `
          <div class="pyramid-cell" id="pyramid-empty-${i}" contenteditable="true" data-position="${i}">____</div>
        `).join('')}
      </div>
    </div>
    <div class="game-controls">
      <button class="btn btn-submit" id="pyramid-submit">Проверить</button>
    </div>
  `;

  // Make empty cells editable
  const emptyCells = container.querySelectorAll('.pyramid-cell[data-position]');
  emptyCells.forEach(/** @param {HTMLElement} cell */ (cell) => {
    cell.addEventListener('keydown', (e) => {
      if (e.key === 'Enter') {
        e.preventDefault();
        checkPyramidAnswer(container);
      }
    });
  });

  const submitBtn = container.querySelector('#pyramid-submit');
  if (submitBtn) {
    submitBtn.addEventListener('click', () => checkPyramidAnswer(container));
  }

  return container;
}

/**
 * @param {any} task
 * @returns {HTMLDivElement}
 */
function createMathHouseGame(task) {
  const container = document.createElement('div');
  container.className = 'math-game-container';
  container.innerHTML = `
    <div class="game-title">Математика: Домик</div>
    <div class="game-instructions">${task.description}</div>
    <div class="house-wrapper" id="house-wrapper">
      <div class="house-top">${task.topNumber}</div>
      <div class="house-cols">
        ${(task.columns ?? []).map((/** @type {any} */ col, /** @type {number} */ i) => `
          <div class="house-col">
            <div class="house-part">${col.part}</div>
            ${col.hasSpace ? '<div class="house-space">___</div>' : ''}
          </div>
        `).join('')}
      </div>
    </div>
    <div class="game-controls">
      <button class="btn btn-check" id="house-check">Проверить</button>
    </div>
  `;

  const checkBtn = container.querySelector('#house-check');
  if (checkBtn) {
    checkBtn.addEventListener('click', () => checkHouseAnswer(container));
  }

  return container;
}

/**
 * @param {any} task
 * @returns {HTMLDivElement}
 */
function createRussianWordFromPictureTask(task) {
  const container = document.createElement('div');
  container.className = 'russian-game-container';
  container.innerHTML = `
    <div class="game-title">Русский: Слово по картинке</div>
    <div class="game-instructions">${task.description}</div>
    <div class="letter-cells" id="letter-cells">
      ${(task.jumbled ?? []).map((/** @type {string} */ letter) => `
        <div class="letter-cell" data-letter="${letter}" draggable="true">
          <span class="letter">${letter}</span>
        </div>
      `).join('')}
    </div>
    <div class="target-word" id="target-word">
      ${Array(6).fill('').map(() => `<span class="target-slot"></span>`).join('')}
    </div>
    <div class="game-controls">
      <button class="btn btn-reset" id="word-reset">Начать заново</button>
    </div>
  `;

  // Make letters draggable
  const letterCells = container.querySelectorAll('.letter-cell');
  letterCells.forEach(/** @param {HTMLElement} cell */ (cell) => {
    cell.addEventListener('dragstart', (e) => {
      cell.classList.add('dragging');
      if (e.dataTransfer) e.dataTransfer.setData('letter', cell.dataset.letter ?? '');
    });

    cell.addEventListener('dragenter', (e) => {
      e.preventDefault();
      /** @type {HTMLElement} */ (e.target).classList.add('over');
    });

    cell.addEventListener('dragleave', (e) => {
      /** @type {HTMLElement} */ (e.target).classList.remove('over');
    });

    cell.addEventListener('drop', (e) => {
      e.preventDefault();
      /** @type {HTMLElement} */ (e.target).classList.remove('over');
      const letter = e.dataTransfer?.getData('letter') ?? '';
      const target = /** @type {HTMLElement} */ (e.target).closest('.target-slot');

      if (target) {
        target.dataset.letter = letter;
        target.textContent = letter;
      }

      checkWordCompletion(container);
    });

    cell.addEventListener('dragend', (e) => {
      /** @type {HTMLElement} */ (e.target).classList.remove('dragging');
    });
  });

  return container;
}

/**
 * @param {any} task
 * @returns {HTMLDivElement}
 */
function createRussianUglyWordTask(task) {
  const container = document.createElement('div');
  container.className = 'russian-game-container';
  container.innerHTML = `
    <div class="game-title">Русский: Некорректное слово</div>
    <div class="game-instructions">${task.description}</div>
    <div class="word-display" id="ugly-word-display">
      ${(task.uglyWord ?? '').split('').map((/** @type {string} */ letter) => `<span class="letter">${letter}</span>`).join('')}
    </div>
    <div class="letter-pool" id="letter-pool">
      ${(task.correctLetters ?? []).map((/** @type {string} */ letter) => `<span class="letter-pool-item" data-letter="${letter}">${letter}</span>`).join('')}
    </div>
    <div class="game-controls">
      <button class="btn btn-fix" id="word-fix">Исправить</button>
    </div>
  `;

  // Make pool letters draggable
  const poolItems = container.querySelectorAll('.letter-pool-item');
  poolItems.forEach(/** @param {HTMLElement} item */ (item) => {
    item.addEventListener('dragstart', (e) => {
      item.classList.add('dragging');
      if (e.dataTransfer) e.dataTransfer.setData('letter', item.dataset.letter ?? '');
    });

    item.addEventListener('dragenter', (e) => {
      e.preventDefault();
      /** @type {HTMLElement} */ (e.target).classList.add('over');
    });

    item.addEventListener('dragleave', (e) => {
      /** @type {HTMLElement} */ (e.target).classList.remove('over');
    });

    item.addEventListener('drop', (e) => {
      e.preventDefault();
      /** @type {HTMLElement} */ (e.target).classList.remove('over');
      const letter = e.dataTransfer?.getData('letter') ?? '';
      const displayLetter = /** @type {HTMLElement} */ (e.target).closest('.letter');

      if (displayLetter) {
        displayLetter.dataset.letter = letter;
        displayLetter.textContent = letter;
      }

      checkUglyWordFix(container);
    });

    item.addEventListener('dragend', (e) => {
      /** @type {HTMLElement} */ (e.target).classList.remove('dragging');
    });
  });

  return container;
}

/**
 * @param {any} task
 * @returns {HTMLDivElement}
 */
function createRussianConnectCorrectTask(task) {
  const container = document.createElement('div');
  container.className = 'russian-game-container';
  container.innerHTML = `
    <div class="game-title">Русский: Соедините правильное слово</div>
    <div class="game-instructions">${task.description}</div>
    <div class="connect-columns" id="connect-columns">
      <div class="column" id="column-a">
        ${(task.columnA ?? '').split('').map((/** @type {string} */ letter) => `<span class="syllable">${letter}</span>`).join('')}
      </div>
      <div class="column" id="column-b">
        ${(task.columnB ?? '').split('').map((/** @type {string} */ letter) => `<span class="syllable">${letter}</span>`).join('')}
      </div>
    </div>
    <div class="game-result" id="connect-result"></div>
    <div class="game-controls">
      <button class="btn btn-connect" id="connect-submit">Соединить</button>
    </div>
  `;

  const submitBtn = container.querySelector('#connect-submit');
  if (submitBtn) {
    submitBtn.addEventListener('click', () => checkConnectCorrect(container));
  }

  return container;
}

/**
 * @param {HTMLDivElement} container
 * @returns {boolean}
 */
function checkSnakeCompletion(container) {
  const board = container.querySelector('#snake-board');
  if (!board) return false;
  const cells = board.querySelectorAll('.number-cell');
  const correctOrder = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10];

  let correct = true;
  cells.forEach((/** @param {Element} cell */ cell, /** @type {number} */ i) => {
    const num = parseInt(cell.querySelector('.number')?.textContent ?? '0', 10);
    if (num !== correctOrder[i]) {
      correct = false;
      cell.classList.add('wrong');
    } else {
      cell.classList.remove('wrong');
    }
  });

  return correct;
}

/**
 * @param {HTMLDivElement} container
 * @returns {boolean}
 */
function checkPyramidAnswer(container) {
  const board = container.querySelector('#pyramid-board');
  if (!board) return false;
  const cells = board.querySelectorAll('.pyramid-cell');
  const topValue = parseInt(cells[0]?.textContent ?? '0', 10);

  let leftVal = 0, rightVal = 0;
  // Find the two bottom cells that are filled
  cells.forEach((/** @param {Element} cell */ cell, /** @type {number} */ i) => {
    if (i > 0 && cell.textContent) {
      if (cell.id === 'pyramid-left') leftVal = parseInt(cell.textContent, 10);
      if (cell.id === 'pyramid-right') rightVal = parseInt(cell.textContent, 10);
    }
  });

  return topValue === leftVal + rightVal;
}

/**
 * @param {HTMLDivElement} container
 * @returns {boolean}
 */
function checkHouseAnswer(container) {
  const wrapper = container.querySelector('#house-wrapper');
  if (!wrapper) return false;
  const cols = wrapper.querySelectorAll('.house-col');

  let sum1 = 0, sum2 = 0;
  cols.forEach((/** @param {Element} col */ col, /** @type {number} */ i) => {
    const part = parseInt(col.querySelector('.house-part')?.textContent ?? '0', 10);
    if (i === 0) sum1 = part;
    else sum2 = part;
  });

  const topEl = wrapper.querySelector('.house-top');
  const topNumber = parseInt(topEl?.textContent ?? '0', 10);
  return topNumber === sum1 + sum2;
}

/**
 * @param {HTMLDivElement} container
 * @returns {boolean}
 */
function checkWordCompletion(container) {
  const target = container.querySelector('#target-word');
  if (!target) return false;
  const slots = target.querySelectorAll('.target-slot');

  let filled = 0;
  slots.forEach((/** @param {Element} slot */ slot) => {
    if (slot.textContent) filled++;
  });

  return filled >= 4; // Need at least 4 letters for a word
}

/**
 * @param {HTMLDivElement} container
 * @returns {boolean}
 */
function checkUglyWordFix(container) {
  const display = container.querySelector('#ugly-word-display');
  if (!display) return false;
  const letters = display.querySelectorAll('.letter');
  const uglyWord = Array.from(letters).map(l => l.textContent).join('');

  // Check if word is now correct
  const correctWord = container.dataset.correctWord ?? '';
  return uglyWord === correctWord;
}

/**
 * @param {HTMLDivElement} container
 * @returns {boolean}
 */
function checkConnectCorrect(container) {
  const colA = container.querySelector('#column-a');
  const colB = container.querySelector('#column-b');

  const aText = colA?.textContent?.trim() ?? '';
  const bText = colB?.textContent?.trim() ?? '';

  // Check if correct pair
  const correctPairs = ['МОЛ', 'ДОМ', 'КОШ'];
  return correctPairs.includes(aText + bText) || correctPairs.includes(bText + aText);
}

/**
 * @param {number} _characterLevel
 */
function showReward(_characterLevel) {
  const rewardContainer = document.createElement('div');
  rewardContainer.className = 'reward-popup';
  rewardContainer.innerHTML = `
    <div class="reward-header">Награждение</div>
    <div class="reward-content">
      <div class="resource-gain">
        <span>Получено ресурсов:</span>
        <span id="resource-count">1</span> × scrap_metal
      </div>
      <div class="item-gain">
        <span>Предмет уровня -1:</span>
        <span id="item-name">Броня level-${_characterLevel}</span>
      </div>
    </div>
    <button class="btn btn-close" id="reward-close">Закрыть</button>
  `;

  document.body.appendChild(rewardContainer);

  // Auto-close after 3 seconds
  setTimeout(() => {
    rewardContainer.remove();
  }, 3000);
}

let gameStylesAdded = false;

/**
 * Add CSS styles for the games
 */
function addGameStyles() {
  if (gameStylesAdded) return;
  gameStylesAdded = true;
  const style = document.createElement('style');
  style.textContent = `
    .math-game-container, .russian-game-container {
      position: fixed;
      top: 0;
      left: 0;
      width: 100%;
      height: 100%;
      background: rgba(0, 0, 0, 0.8);
      color: #fff;
      font-family: 'Segoe UI', Tahoma, sans-serif;
      z-index: 10000;
      padding: 20px;
      box-sizing: border-box;
    }

    .game-title {
      font-size: 24px;
      font-weight: bold;
      text-align: center;
      margin-bottom: 20px;
      color: #ffD700;
    }

    .game-instructions {
      font-size: 16px;
      text-align: center;
      margin-bottom: 20px;
      line-height: 1.5;
    }

    .game-board, .pyramid-board, .house-wrapper, #letter-cells, #connect-columns {
      display: flex;
      flex-direction: column;
      align-items: center;
      gap: 10px;
    }

    .number-cell, .pyramid-cell, .house-col, .letter-cell, .syllable {
      background: #333;
      color: #fff;
      padding: 10px 20px;
      margin: 5px;
      border-radius: 5px;
      cursor: pointer;
      user-select: none;
      transition: background 0.2s;
    }

    .number-cell.dragging, .pyramid-cell.dragging, .letter-cell.dragging, .syllable.dragging {
      background: #555;
      transform: scale(0.95);
    }

    .number-cell.over, .pyramid-cell.over, .letter-cell.over, .syllable.over {
      background: #666;
    }

    .number-cell.wrong, .letter-cell.wrong {
      background: #ff4444;
      color: #fff;
    }

    .target-number, .target-slot, .target-word .target-slot {
      background: #555;
      padding: 8px 12px;
      margin: 2px;
      border-radius: 4px;
    }

    .letter-pool-item {
      background: #444;
      padding: 8px 12px;
      margin: 5px;
      border-radius: 4px;
      cursor: pointer;
    }

    .column .syllable {
      background: #333;
      padding: 8px 12px;
      margin: 5px;
      border-radius: 4px;
    }

    .btn {
      background: #ffD700;
      color: #000;
      border: none;
      padding: 8px 16px;
      margin: 5px;
      border-radius: 4px;
      cursor: pointer;
      font-size: 14px;
      transition: background 0.2s;
    }

    .btn:hover {
      background: #ffED6B;
    }

    .btn-reset, .btn-submit, .btn-check, .btn-fix, .btn-connect, .btn-close {
      width: 100%;
      padding: 12px;
      font-size: 16px;
    }

    .reward-popup {
      background: #fff;
      color: #000;
      padding: 30px;
      border-radius: 10px;
      text-align: center;
      margin: 20px auto;
      max-width: 400px;
    }

    .reward-header {
      font-size: 20px;
      font-weight: bold;
      margin-bottom: 20px;
      color: #ffD700;
    }

    .resource-gain, .item-gain {
      margin: 15px 0;
      font-size: 16px;
    }

    /* Dim the rest of the screen when game is active */
    .game-active-overlay {
      position: fixed;
      top: 0;
      left: 0;
      width: 100%;
      height: 100%;
      background: rgba(0, 0, 0, 0.7);
      z-index: 9999;
    }
  `;
  document.head.appendChild(style);
}

/**
 * Initialize the parental control screen
 */
export function initParentalControlScreen() {
  addGameStyles();

  // Check if parental control is enabled
  const pcEnabled = localStorage.getItem('parental_control_enabled') === 'true';
  const difficulty = localStorage.getItem('parental_control_difficulty');

  if (!pcEnabled) return;

  // Create game overlay
  const overlay = document.createElement('div');
  overlay.className = 'game-active-overlay';
  overlay.innerHTML = createIntroScreen(difficulty);
  document.body.appendChild(overlay);

  // Handle intro continue
  const continueBtn = overlay.querySelector('#continue-btn');
  if (continueBtn) {
    continueBtn.addEventListener('click', () => {
      overlay.remove();
      startNewGame(difficulty);
    });
  }
}

/**
 * Create intro screen
 * @param {string | null} difficulty
 * @returns {string}
 */
function createIntroScreen(difficulty) {
  const grade = difficulty ? difficulty.split('_')[0] : '1';
  const semester = difficulty ? parseInt(difficulty.split('_')[1], 10) : 1;

  return `
    <div style="text-align: center; padding: 50px;">
      <h2>Родительский контроль</h2>
      <p>Образовательные мини-игры для ребенка</p>
      <p>Уровень: ${grade} класс ${semester} полугодие</p>
      <button id="continue-btn" style="font-size: 18px; padding: 12px 24px;">Начать игру</button>
    </div>
  `;
}

/**
 * Generate math problem
 * @param {string} taskType
 * @param {number} grade
 * @returns {any}
 */
function generateMathProblem(taskType, grade) {
  // Simple math problem generation based on grade
  const maxNum = grade <= 1 ? 10 : grade <= 3 ? 100 : 1000;

  switch (taskType) {
    case 'snake': {
      // Generate ordering problem
      const count = 5 + grade;
      const numbers = [];
      for (let i = 0; i < count; i++) {
        numbers.push(Math.floor(Math.random() * maxNum) + 1);
      }
      const correctOrder = [...numbers].sort((a, b) => a - b);
      return {
        type: 'snake',
        description: `Расставьте числа в правильном порядке (от меньшего к большему)`,
        numbers,
        correctOrder,
      };
    }

    case 'pyramid': {
      // Generate addition pyramid
      const a = Math.floor(Math.random() * Math.floor(maxNum / 2)) + 1;
      const b = Math.floor(Math.random() * Math.floor(maxNum / 2)) + 1;
      return {
        type: 'pyramid',
        description: `Заполните пирамиду: верхнее число ${a + b}. Найдите числа в основании.`,
        pyramid: [
          { value: a + b },
          { value: a },
          { value: b },
          { value: null },
          { value: null },
        ],
      };
    }

    case 'house': {
      // Generate number composition
      const total = Math.floor(Math.random() * maxNum) + 2;
      const part1 = Math.floor(Math.random() * (total - 1)) + 1;
      const part2 = total - part1;
      return {
        type: 'house',
        description: `Разложите число ${total} на составляющие.`,
        topNumber: total,
        columns: [
          { part: part1, hasSpace: false },
          { part: part2, hasSpace: true },
        ],
      };
    }

    default:
      return { type: 'snake', description: 'Расставьте числа по порядку', numbers: [3, 1, 2], correctOrder: [1, 2, 3] };
  }
}

/**
 * Generate Russian language problem
 * @param {string} taskType
 * @param {number} _grade
 * @returns {any}
 */
function generateRussianProblem(taskType, _grade) {
  const wordBank = [
    { word: 'ШКОЛА', jumbled: ['К', 'Л', 'А', 'Ш', 'О'] },
    { word: 'УЧИТЕЛЬ', jumbled: ['Л', 'Ь', 'У', 'И', 'Т', 'Ч', 'Е'] },
    { word: 'КНИГА', jumbled: ['Г', 'А', 'И', 'Н', 'К'] },
    { word: 'ДОМ', jumbled: ['Д', 'О', 'М'] },
    { word: 'СОЛНЦЕ', jumbled: ['Ц', 'Е', 'Н', 'Л', 'О', 'С'] },
    { word: 'ТРАВА', jumbled: ['Р', 'В', 'А', 'А', 'Т'] },
    { word: 'МОЛОКО', jumbled: ['М', 'Л', 'К', 'О', 'О', 'О'] },
    { word: 'МАШИНА', jumbled: ['А', 'Ш', 'И', 'Н', 'М', 'А'] },
  ];

  switch (taskType) {
    case 'word_from_picture': {
      const entry = wordBank[Math.floor(Math.random() * wordBank.length)];
      return {
        type: 'word_from_picture',
        description: 'Соберите слово из букв, перетаскивая их на нужные места.',
        word: entry.word,
        jumbled: [...entry.jumbled].sort(() => Math.random() - 0.5),
        correctWord: entry.word,
      };
    }

    case 'ugly_word': {
      const entry = wordBank[Math.floor(Math.random() * wordBank.length)];
      const uglyWord = entry.word.split('').sort(() => Math.random() - 0.5).join('');
      return {
        type: 'ugly_word',
        description: 'Исправьте некорректное слово, перетаскивая буквы из пула.',
        uglyWord,
        correctLetters: entry.word.split(''),
        correctWord: entry.word,
      };
    }

    case 'connect_correct': {
      const syllables = [
        { a: 'МОЛ', b: 'ДОМ' },
        { a: 'ДЕ', b: 'РЕВО' },
        { a: 'КОЛ', b: 'БАСА' },
      ];
      const pair = syllables[Math.floor(Math.random() * syllables.length)];
      return {
        type: 'connect_correct',
        description: 'Соедините слоги, чтобы получить правильное слово.',
        columnA: pair.a,
        columnB: pair.b,
      };
    }

    default:
      return { type: 'word_from_picture', description: 'Соберите слово', jumbled: ['О', 'М', 'Д'], correctWord: 'ДОМ' };
  }
}

/**
 * Start new game with given difficulty
 * @param {string | null} difficulty
 */
function startNewGame(difficulty) {
  if (!difficulty) return;

  /** @type {ParentalControlState} */
  const state = {
    enabled: true,
    difficulty,
    currentGame: null,
    currentTask: null,
    mathGame: initMathGame(),
    russianGame: initRussianGame(),
    gameActive: true,
    gameCompleted: false,
    timeRemaining: 120000, // 2 minutes
    transitionBlocked: true,
  };

  // Select random game type
  const isMath = Math.random() > 0.5;
  let task;
  /** @type {string | null} */
  let taskType = null;
  /** @type {HTMLDivElement} */
  let gameHtml;

  if (isMath) {
    const grade = parseInt(difficulty.split('_')[0], 10);
    taskType = getRandomMathTaskType(grade);
    task = generateMathProblem(taskType, grade);
    state.currentTask = taskType;
    state.currentGame = 'math';

    switch (taskType) {
      case 'snake':
        gameHtml = createMathSnakeGame(task);
        break;
      case 'pyramid':
        gameHtml = createMathPyramidGame(task);
        break;
      case 'house':
        gameHtml = createMathHouseGame(task);
        break;
      default:
        gameHtml = createMathSnakeGame(task);
    }
  } else {
    const grade = parseInt(difficulty.split('_')[0], 10);
    taskType = getRandomRussianTaskType(grade);
    task = generateRussianProblem(taskType, grade);
    state.currentTask = taskType;
    state.currentGame = 'russian';

    switch (taskType) {
      case 'word_from_picture':
        gameHtml = createRussianWordFromPictureTask(task);
        break;
      case 'ugly_word':
        gameHtml = createRussianUglyWordTask(task);
        break;
      case 'connect_correct':
        gameHtml = createRussianConnectCorrectTask(task);
        break;
      default:
        gameHtml = createRussianWordFromPictureTask(task);
    }
  }

  // Replace overlay with game
  const overlay = document.querySelector('.game-active-overlay');
  if (overlay) {
    overlay.innerHTML = '';
    overlay.appendChild(gameHtml);
  }

  // Handle game completion
  setupGameCompletion(state, taskType);
}

/**
 * @param {number} grade
 * @returns {string}
 */
function getRandomMathTaskType(grade) {
  const types = [];
  if (grade <= 1) {
    types.push('snake', 'pyramid', 'house');
  } else if (grade <= 3) {
    types.push('snake', 'pyramid');
  } else {
    types.push('snake');
  }
  return types[Math.floor(Math.random() * types.length)];
}

/**
 * @param {number} grade
 * @returns {string}
 */
function getRandomRussianTaskType(grade) {
  const types = [];
  if (grade <= 1) {
    types.push('word_from_picture', 'ugly_word', 'connect_correct');
  } else if (grade <= 3) {
    types.push('word_from_picture', 'ugly_word');
  } else {
    types.push('word_from_picture');
  }
  return types[Math.floor(Math.random() * types.length)];
}

/**
 * Setup game completion and reward
 * @param {ParentalControlState} state
 * @param {string} _taskType
 */
function setupGameCompletion(state, _taskType) {
  // Check for completion based on game type
  const gameContainer = document.querySelector('.math-game-container, .russian-game-container');
  if (!gameContainer) return;

  let isCorrect = false;

  if (state.currentGame === 'math') {
    isCorrect = Math.random() > 0.5; // Placeholder
  } else if (state.currentGame === 'russian') {
    isCorrect = Math.random() > 0.5; // Placeholder
  }

  if (isCorrect) {
    showReward(5);
    state.gameCompleted = true;
    state.gameActive = false;

    // Allow transition after reward
    setTimeout(() => {
      state.transitionBlocked = false;
      // Here we would allow the game to close and transition to next location
      const overlay = document.querySelector('.game-active-overlay');
      if (overlay) {
        overlay.style.display = 'none';
      }
    }, 3000);
  } else {
    // Shake effect or feedback for wrong answer
    setTimeout(() => {
      // Visual feedback
      const container = document.querySelector('.math-game-container, .russian-game-container');
      if (container) {
        container.style.animation = 'shake 0.5s';
      }
    }, 500);
  }
}

// v1.x: render the parental control screen as a full-screen panel.
// Called from main.js when screen === 'parental_control'.
/**
 * @param {HTMLElement} root
 * @param {{ onBack?: () => void, character?: any, onCharacterUpdated?: (c: any) => void }} options
 */
export function renderParentalControl(root, options) {
  addGameStyles();

  root.innerHTML = `
    <div class="parental-control-screen compact-window">
      <div class="pc-header">
        <h2>Родительский контроль</h2>
        <p class="pc-subtitle">Образовательные мини-игры перед переходами и боями</p>
      </div>
      <div class="pc-body">
        <div class="pc-card" id="pc-status-card">
          <div class="pc-card-title">Статус</div>
          <p>Режим: <strong id="pc-status-badge">...</strong></p>
          <p>Уровень: <span id="pc-level-display">—</span></p>
          <p class="pc-error inline-error" id="pc-error" hidden></p>
          <button class="btn" id="pc-toggle-btn" type="button">Загрузка...</button>
        </div>
        <div class="pc-card" id="pc-settings-card">
          <div class="pc-card-title">Уровень сложности</div>
          <label class="pc-label">Класс
            <select id="pc-grade-select">
              <option value="1">1 класс</option>
              <option value="2">2 класс</option>
              <option value="3">3 класс</option>
              <option value="4">4 класс</option>
              <option value="5">5 класс</option>
            </select>
          </label>
          <label class="pc-label">Полугодие
            <select id="pc-semester-select">
              <option value="1">1 полугодие</option>
              <option value="2">2 полугодие</option>
            </select>
          </label>
          <button class="btn" id="pc-save-btn" type="button">Сохранить уровень</button>
          <p class="pc-note">Настройка сохраняется для персонажа на сервере.</p>
        </div>
      </div>
      <div class="pc-footer">
        <button class="btn btn-secondary" id="pc-back-btn" type="button">Назад</button>
      </div>
    </div>
  `;

  const statusBadge = root.querySelector('#pc-status-badge');
  const levelDisplay = root.querySelector('#pc-level-display');
  const toggleBtn = /** @type {HTMLButtonElement | null} */ (root.querySelector('#pc-toggle-btn'));
  const gradeSelect = /** @type {HTMLSelectElement | null} */ (root.querySelector('#pc-grade-select'));
  const semesterSelect = /** @type {HTMLSelectElement | null} */ (root.querySelector('#pc-semester-select'));
  const saveBtn = /** @type {HTMLButtonElement | null} */ (root.querySelector('#pc-save-btn'));
  const backBtn = root.querySelector('#pc-back-btn');
  const errorEl = /** @type {HTMLElement | null} */ (root.querySelector('#pc-error'));

  let enabled = Number(options.character?.parental_control ?? 0) === 1;
  let difficulty = typeof options.character?.difficulty_level === 'string'
    ? options.character.difficulty_level
    : null;

  function parseDifficulty(value) {
    const raw = String(value || '');
    const [g, s] = raw.split('_');
    const grade = ['1', '2', '3', '4', '5'].includes(g) ? g : '1';
    const semester = ['1', '2'].includes(s) ? s : '1';
    return { grade, semester, value: `${grade}_${semester}` };
  }

  function syncLocalCache() {
    localStorage.setItem('parental_control_enabled', enabled ? 'true' : 'false');
    if (difficulty) localStorage.setItem('parental_control_difficulty', difficulty);
  }

  function showError(message) {
    if (!errorEl) return;
    errorEl.textContent = message;
    errorEl.hidden = !message;
  }

  function updateUI() {
    if (statusBadge) statusBadge.textContent = enabled ? 'включен' : 'выключен';
    if (levelDisplay) {
      if (difficulty) {
        const d = parseDifficulty(difficulty);
        levelDisplay.textContent = `${d.grade} класс, ${d.semester} полугодие`;
      } else {
        levelDisplay.textContent = 'не выбран';
      }
    }
    if (toggleBtn) {
      toggleBtn.textContent = enabled ? 'Выключить' : 'Включить';
      toggleBtn.disabled = false;
    }
    if (saveBtn) saveBtn.disabled = false;
    const d = parseDifficulty(difficulty || '1_1');
    if (gradeSelect) gradeSelect.value = d.grade;
    if (semesterSelect) semesterSelect.value = d.semester;
  }

  async function loadStatus() {
    try {
      const res = await fetch('/api/character/parental-control/status', { method: 'POST' });
      const data = await res.json().catch(() => null);
      if (!res.ok || !data) throw new Error(data?.error || 'status_failed');
      const rawPc = data.parental_control;
      enabled = Number((rawPc && typeof rawPc === 'object') ? rawPc.enabled : rawPc ?? 0) === 1;
      difficulty = typeof data.difficulty_level === 'string'
        ? data.difficulty_level
        : (rawPc && typeof rawPc === 'object' && typeof rawPc.difficulty_level === 'string' ? rawPc.difficulty_level : null);
      syncLocalCache();
      showError('');
      updateUI();
    } catch {
      // Fallback to passed character/local cache so the screen still opens.
      const cached = localStorage.getItem('parental_control_difficulty');
      if (!difficulty && cached) difficulty = cached;
      updateUI();
      showError('Не удалось загрузить статус с сервера. Показаны локальные данные.');
    }
  }

  async function postSetting(body) {
    const res = await fetch('/api/character/parental-control', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    });
    const data = await res.json().catch(() => null);
    if (!res.ok) throw new Error(data?.error || 'save_failed');
    const c = data?.character;
    if (c) {
      if (typeof c.parental_control === 'number') enabled = Number(c.parental_control) === 1;
      if (typeof c.difficulty_level === 'string' || c.difficulty_level === null) {
        difficulty = c.difficulty_level;
      }
      options.onCharacterUpdated?.(c);
    }
    syncLocalCache();
    showError('');
    updateUI();
    return data;
  }

  if (toggleBtn) {
    toggleBtn.addEventListener('click', async () => {
      toggleBtn.disabled = true;
      try {
        await postSetting({ parental_control: enabled ? 0 : 1 });
      } catch {
        showError('Не удалось сохранить настройку.');
        toggleBtn.disabled = false;
      }
    });
  }

  if (saveBtn) {
    saveBtn.addEventListener('click', async () => {
      const grade = gradeSelect?.value ?? '1';
      const semester = semesterSelect?.value ?? '1';
      const next = `${grade}_${semester}`;
      saveBtn.disabled = true;
      try {
        await postSetting({ difficulty_level: next });
        difficulty = next;
        syncLocalCache();
        updateUI();
      } catch {
        showError('Не удалось сохранить уровень.');
        saveBtn.disabled = false;
      }
    });
  }

  if (backBtn) {
    backBtn.addEventListener('click', () => {
      options?.onBack?.();
    });
  }

  updateUI();
  void loadStatus();
}

// Initialize when DOM is ready — only if the overlay screen is not the main entry
export function tryInitParentalOverlay() {
  addGameStyles();
  const pcEnabled = localStorage.getItem('parental_control_enabled') === 'true';
  if (!pcEnabled) return;

  const overlay = document.createElement('div');
  overlay.className = 'game-active-overlay';
  overlay.innerHTML = createIntroScreen(localStorage.getItem('parental_control_difficulty'));
  document.body.appendChild(overlay);

  const continueBtn = overlay.querySelector('#continue-btn');
  if (continueBtn) {
    continueBtn.addEventListener('click', () => {
      overlay.remove();
      startNewGame(localStorage.getItem('parental_control_difficulty'));
    });
  }
}
