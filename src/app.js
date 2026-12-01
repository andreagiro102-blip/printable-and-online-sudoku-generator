/**
 * Sudoku Press — Interactive Play & Print Studio Controller
 */

import {
  DIFFICULTIES,
  DIFFICULTY_ORDER,
  ROW_OF,
  COL_OF,
  BOX_OF,
  PEERS,
  computeCandidateMasks,
  dailySeed,
  generatePuzzle,
  getConflicts,
  getHint,
  isBoardSolved,
  maskToDigits,
} from './engine.js';
import {
  buildPrintDeck,
  renderPrintPagesHtml,
  renderSinglePuzzlePrintHtml,
} from './print.js';

const STORAGE_STATS_KEY = 'sudoku_press_stats_v1';

// DOM references
const $ = (id) => document.getElementById(id);

const els = {
  tabPlay: $('tab-play'),
  tabPrint: $('tab-print'),
  viewPlay: $('view-play'),
  viewPrint: $('view-print'),
  btnHeaderPrint: $('btn-header-print'),
  diffBtns: Array.from(document.querySelectorAll('.diff-btn[data-diff]')),
  btnDaily: $('btn-daily'),
  btnNewPuzzle: $('btn-new-puzzle'),
  btnCopyCode: $('btn-copy-code'),
  metaCode: $('meta-code'),
  metaGrade: $('meta-grade'),
  btnPause: $('btn-pause'),
  metaTimer: $('meta-timer'),
  grid: $('sudoku-grid'),
  overlayPause: $('overlay-pause'),
  btnResume: $('btn-resume'),
  overlayVictory: $('overlay-victory'),
  victorySub: $('victory-sub'),
  vicTime: $('vic-time'),
  vicMistakes: $('vic-mistakes'),
  vicHints: $('vic-hints'),
  btnVictoryNext: $('btn-victory-next'),
  btnVictoryReview: $('btn-victory-review'),
  progressLabel: $('progress-label'),
  progressBar: $('progress-bar'),
  mistakesText: $('mistakes-text'),
  toggleLiveCheck: $('toggle-live-check'),
  numpad: $('numpad'),
  btnUndo: $('btn-undo'),
  btnRedo: $('btn-redo'),
  btnErase: $('btn-erase'),
  btnNotes: $('btn-notes'),
  btnHint: $('btn-hint'),
  btnAutoNotes: $('btn-autonotes'),
  btnCheck: $('btn-check'),
  btnPrintCurrent: $('btn-print-current'),
  inspectorCard: $('inspector-card'),
  inspectorKicker: $('inspector-kicker'),
  inspectorTitle: $('inspector-title'),
  inspectorBody: $('inspector-body'),
  btnApplyHint: $('btn-apply-hint'),
  btnRevealSolution: $('btn-reveal-solution'),
  btnResetBoard: $('btn-reset-board'),
  statSolved: $('stat-solved'),
  statBest: $('stat-best'),
  statStreak: $('stat-streak'),
  statClean: $('stat-clean'),
  ledgerMeters: $('ledger-meters'),
  // Print studio
  printPerPage: $('print-per-page'),
  printDifficulty: $('print-difficulty'),
  printPages: $('print-pages'),
  printTitle: $('print-title'),
  printAnswers: $('print-answers'),
  printShowMeta: $('print-show-meta'),
  printShowSeeds: $('print-show-seeds'),
  btnRegenSheet: $('btn-regen-sheet'),
  btnPrintSheet: $('btn-print-sheet'),
  sheetPreview: $('sheet-preview'),
  printRoot: $('print-root'),
  toast: $('toast'),
};

// Application state
const state = {
  mode: 'play', // 'play' | 'print'
  difficulty: 'medium',
  isDaily: false,
  puzzleData: null,
  board: new Array(81).fill(0),
  notes: new Uint16Array(81),
  selected: 40, // center cell
  notesMode: false,
  liveCheck: true,
  paused: false,
  completed: false,
  revealed: false,
  mistakes: 0,
  hintsUsed: 0,
  elapsedSec: 0,
  timerId: null,
  history: [],
  future: [],
  activeHint: null,
  lastPlacedIdx: -1,
  printDeck: [],
};

// =========================================================
// Local Stats Ledger
// =========================================================
function loadStats() {
  const fallback = {
    solved: 0,
    cleanSolves: 0,
    streak: 0,
    bestSec: null,
    byDiff: {
      easy: { solved: 0, bestSec: null },
      medium: { solved: 0, bestSec: null },
      hard: { solved: 0, bestSec: null },
      expert: { solved: 0, bestSec: null },
    },
  };
  try {
    const raw = localStorage.getItem(STORAGE_STATS_KEY);
    if (!raw) return fallback;
    const parsed = JSON.parse(raw);
    return {
      ...fallback,
      ...parsed,
      byDiff: { ...fallback.byDiff, ...(parsed.byDiff || {}) },
    };
  } catch {
    return fallback;
  }
}

function saveStats(stats) {
  try {
    localStorage.setItem(STORAGE_STATS_KEY, JSON.stringify(stats));
  } catch {
    // Ignore storage quota errors
  }
}

function recordCompletion() {
  if (state.revealed) return;
  const stats = loadStats();
  stats.solved += 1;
  stats.streak += 1;
  if (state.mistakes === 0) stats.cleanSolves += 1;
  if (stats.bestSec === null || state.elapsedSec < stats.bestSec) {
    stats.bestSec = state.elapsedSec;
  }
  const bucket = stats.byDiff[state.difficulty];
  if (bucket) {
    bucket.solved += 1;
    if (bucket.bestSec === null || state.elapsedSec < bucket.bestSec) {
      bucket.bestSec = state.elapsedSec;
    }
  }
  saveStats(stats);
  renderLedger();
}

function renderLedger() {
  const stats = loadStats();
  els.statSolved.textContent = String(stats.solved);
  els.statBest.textContent = stats.bestSec === null ? '—' : formatTime(stats.bestSec);
  els.statStreak.textContent = String(stats.streak);
  els.statClean.textContent =
    stats.solved === 0 ? '—' : `${Math.round((stats.cleanSolves / stats.solved) * 100)}%`;

  const maxCount = Math.max(
    1,
    ...DIFFICULTY_ORDER.map((d) => stats.byDiff[d]?.solved || 0)
  );

  els.ledgerMeters.innerHTML = DIFFICULTY_ORDER.map((d) => {
    const cfg = DIFFICULTIES[d];
    const b = stats.byDiff[d] || { solved: 0, bestSec: null };
    const share = b.solved > 0 ? Math.max(0.04, b.solved / maxCount) : 0.015;
    const bestLabel = b.bestSec === null ? 'no best' : `best ${formatTime(b.bestSec)}`;
    return `
      <div class="mrow">
        <span class="mn">${cfg.label}</span>
        <span class="mbar"><i style="width:${(share * 100).toFixed(1)}%"></i></span>
        <span class="mv">${b.solved} solved</span>
        <span class="mt">${bestLabel}</span>
      </div>
    `;
  }).join('');
}

// =========================================================
// Helpers
// =========================================================
function formatTime(sec) {
  const m = Math.floor(sec / 60);
  const s = sec % 60;
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

let toastTimer = null;
function showToast(msg) {
  els.toast.textContent = msg;
  els.toast.classList.add('show');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => els.toast.classList.remove('show'), 2200);
}

function snapshotState() {
  return {
    board: state.board.slice(),
    notes: Uint16Array.from(state.notes),
  };
}

function pushHistory() {
  state.history.push(snapshotState());
  if (state.history.length > 150) state.history.shift();
  state.future.length = 0;
}

function syncUrl() {
  if (!state.puzzleData) return;
  try {
    const url = new URL(window.location.href);
    url.searchParams.set('d', state.puzzleData.difficulty);
    url.searchParams.set('seed', state.puzzleData.seed);
    window.history.replaceState(null, '', url.toString());
  } catch {
    // Ignore file:// URL history restriction
  }
}

// =========================================================
// Timer
// =========================================================
function startTimer() {
  stopTimer();
  state.timerId = setInterval(() => {
    if (!state.paused && !state.completed && state.mode === 'play') {
      state.elapsedSec += 1;
      els.metaTimer.textContent = formatTime(state.elapsedSec);
    }
  }, 1000);
}

function stopTimer() {
  if (state.timerId) {
    clearInterval(state.timerId);
    state.timerId = null;
  }
}

function togglePause(forceState = null) {
  if (state.completed) return;
  state.paused = forceState !== null ? Boolean(forceState) : !state.paused;
  els.overlayPause.hidden = !state.paused;
  els.btnPause.setAttribute('aria-pressed', String(state.paused));
}

// =========================================================
// Inspector Card
// =========================================================
function setInspector({ kicker = 'Logical Inspector', title, body, tone = '', showApply = false }) {
  els.inspectorCard.classList.remove('warn', 'ok');
  if (tone) els.inspectorCard.classList.add(tone);
  els.inspectorKicker.textContent = kicker;
  els.inspectorTitle.textContent = title;
  els.inspectorBody.innerHTML = body;
  els.btnApplyHint.hidden = !showApply;
}

function resetInspectorDefault() {
  state.activeHint = null;
  const d = state.puzzleData;
  const symNote = d?.symmetric ? '180° rotational symmetry' : 'Minimal sparse layout';
  setInspector({
    kicker: 'Logical Inspector',
    title: `${d.label} · ${d.grade.technique}`,
    body: `Verified single unique solution (${symNote}). Press <code>N</code> for pencil notes, <code>H</code> for a logical hint, or <code>Save as PDF</code> to print.`,
    showApply: false,
  });
}

// =========================================================
// Game Lifecycle
// =========================================================
function startPuzzle(difficulty, seed = null, isDaily = false) {
  state.difficulty = DIFFICULTIES[difficulty] ? difficulty : 'medium';
  state.isDaily = isDaily;
  state.puzzleData = generatePuzzle(state.difficulty, seed);
  state.board = state.puzzleData.puzzle.slice();
  state.notes = new Uint16Array(81);
  state.history = [];
  state.future = [];
  state.mistakes = 0;
  state.hintsUsed = 0;
  state.elapsedSec = 0;
  state.paused = false;
  state.completed = false;
  state.revealed = false;
  state.activeHint = null;
  state.lastPlacedIdx = -1;

  // Select first empty cell near center
  let pick = 40;
  if (state.board[pick] !== 0) {
    const emptyIdx = state.board.findIndex((v) => v === 0);
    pick = emptyIdx >= 0 ? emptyIdx : 0;
  }
  state.selected = pick;

  // Update active difficulty button
  els.diffBtns.forEach((btn) => {
    btn.classList.toggle('active', !isDaily && btn.dataset.diff === state.difficulty);
  });
  els.btnDaily.classList.toggle('active', isDaily);

  els.overlayPause.hidden = true;
  els.overlayVictory.hidden = true;
  els.metaCode.textContent = `#${state.puzzleData.code}`;
  els.metaGrade.textContent = `${state.puzzleData.clues} clues · ${state.puzzleData.grade.technique}`;
  els.metaTimer.textContent = '00:00';

  resetInspectorDefault();
  renderAll();
  syncUrl();
  startTimer();
}

function restartCurrentPuzzle() {
  if (!state.puzzleData) return;
  pushHistory();
  state.board = state.puzzleData.puzzle.slice();
  state.notes = new Uint16Array(81);
  state.mistakes = 0;
  state.hintsUsed = 0;
  state.elapsedSec = 0;
  state.completed = false;
  state.revealed = false;
  state.paused = false;
  state.activeHint = null;
  els.overlayPause.hidden = true;
  els.overlayVictory.hidden = true;
  els.metaTimer.textContent = '00:00';
  resetInspectorDefault();
  renderAll();
  showToast('Board reset to starting clues');
}

// =========================================================
// Board Interaction & Rendering
// =========================================================
function buildGridDom() {
  const frag = document.createDocumentFragment();
  for (let i = 0; i < 81; i++) {
    const r = ROW_OF[i];
    const c = COL_OF[i];
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'cell';
    btn.dataset.idx = String(i);
    btn.dataset.row = String(r);
    btn.dataset.col = String(c);
    btn.setAttribute('role', 'gridcell');
    btn.setAttribute('aria-label', `Row ${r + 1}, Column ${c + 1}`);
    btn.innerHTML =
      '<span class="cell-value"></span>' +
      '<span class="cell-notes">' +
      Array.from({ length: 9 }, (_, k) => `<i class="note-digit" data-n="${k + 1}">${k + 1}</i>`).join('') +
      '</span>';
    frag.appendChild(btn);
  }
  els.grid.innerHTML = '';
  els.grid.appendChild(frag);
}

function buildNumpadDom() {
  const frag = document.createDocumentFragment();
  for (let d = 1; d <= 9; d++) {
    const btn = document.createElement('button');
    btn.type = 'button';
    btn.className = 'num-btn';
    btn.dataset.digit = String(d);
    btn.innerHTML = `<span class="digit">${d}</span><span class="left">9 left</span>`;
    frag.appendChild(btn);
  }
  els.numpad.innerHTML = '';
  els.numpad.appendChild(frag);
}

function renderAll() {
  renderBoard();
  renderNumpad();
  renderProgress();
  renderTools();
}

function renderBoard() {
  const given = state.puzzleData.puzzle;
  const solution = state.puzzleData.solution;
  const sel = state.selected;
  const selRow = ROW_OF[sel];
  const selCol = COL_OF[sel];
  const selBox = BOX_OF[sel];
  const selVal = state.board[sel];
  const conflicts = getConflicts(state.board);
  const cells = els.grid.children;

  for (let i = 0; i < 81; i++) {
    const cell = cells[i];
    const v = state.board[i];
    const isGiven = given[i] !== 0;
    const isSelected = i === sel;
    const isPeer =
      !isSelected &&
      (ROW_OF[i] === selRow || COL_OF[i] === selCol || BOX_OF[i] === selBox);
    const isSame = selVal !== 0 && v === selVal && !isSelected;
    const isRuleConflict = conflicts.has(i);
    const isWrongEntry =
      state.liveCheck && !isGiven && v !== 0 && v !== solution[i];
    const isHintFocus = state.activeHint && state.activeHint.index === i;

    cell.className = 'cell';
    if (isGiven) cell.classList.add('given');
    else if (v !== 0) cell.classList.add('user');
    if (isPeer) cell.classList.add('peer');
    if (isSame) cell.classList.add('same-num');
    if (isRuleConflict || isWrongEntry) cell.classList.add('conflict');
    if (isHintFocus) cell.classList.add('hint-focus');
    if (isSelected) cell.classList.add('selected');
    if (i === state.lastPlacedIdx) cell.classList.add('just-placed');

    const valSpan = cell.firstElementChild;
    const notesSpan = cell.lastElementChild;

    if (v !== 0) {
      valSpan.textContent = String(v);
      valSpan.hidden = false;
      notesSpan.hidden = true;
    } else {
      valSpan.textContent = '';
      valSpan.hidden = true;
      notesSpan.hidden = false;
      const mask = state.notes[i];
      const noteEls = notesSpan.children;
      for (let d = 1; d <= 9; d++) {
        const bit = 1 << (d - 1);
        const on = (mask & bit) !== 0;
        const nEl = noteEls[d - 1];
        nEl.classList.toggle('on', on);
        nEl.classList.toggle('hl', on && selVal === d);
      }
    }
  }
  state.lastPlacedIdx = -1;
}

function renderNumpad() {
  const counts = new Uint8Array(10);
  for (let i = 0; i < 81; i++) {
    const v = state.board[i];
    if (v >= 1 && v <= 9) counts[v]++;
  }
  const selVal = state.board[state.selected];
  const btns = els.numpad.children;
  for (let d = 1; d <= 9; d++) {
    const left = Math.max(0, 9 - counts[d]);
    const btn = btns[d - 1];
    btn.classList.toggle('done', left === 0);
    btn.classList.toggle('active-num', selVal === d);
    btn.lastElementChild.textContent = left === 0 ? 'done' : `${left} left`;
  }
}

function renderProgress() {
  let filled = 0;
  for (let i = 0; i < 81; i++) if (state.board[i] !== 0) filled++;
  const pct = (filled / 81) * 100;
  els.progressLabel.textContent = `${filled} / 81`;
  els.progressBar.style.width = `${pct.toFixed(1)}%`;

  els.mistakesText.innerHTML = `Mistakes: <b>${state.mistakes}</b>`;
  els.mistakesText.classList.toggle('has-err', state.mistakes > 0);
}

function renderTools() {
  els.btnUndo.disabled = state.history.length === 0 || state.completed;
  els.btnRedo.disabled = state.future.length === 0 || state.completed;
  els.btnNotes.classList.toggle('active', state.notesMode);
  els.btnNotes.setAttribute('aria-pressed', String(state.notesMode));
}

// =========================================================
// Player Actions
// =========================================================
function inputDigit(d) {
  if (state.paused || state.completed) return;
  const idx = state.selected;
  if (state.puzzleData.puzzle[idx] !== 0) return;

  pushHistory();

  if (state.notesMode) {
    if (state.board[idx] !== 0) {
      state.board[idx] = 0;
    }
    const bit = 1 << (d - 1);
    state.notes[idx] ^= bit;
    renderAll();
    return;
  }

  // Toggle off if pressing the same digit already placed
  if (state.board[idx] === d) {
    state.board[idx] = 0;
    renderAll();
    return;
  }

  state.board[idx] = d;
  state.notes[idx] = 0;
  state.lastPlacedIdx = idx;

  // Auto-prune matching pencil note from peers
  const bit = 1 << (d - 1);
  for (const peer of PEERS[idx]) {
    state.notes[peer] &= ~bit;
  }

  // Count mistake if incorrect and live check enabled
  if (d !== state.puzzleData.solution[idx]) {
    state.mistakes += 1;
  }

  if (state.activeHint && state.activeHint.index === idx) {
    resetInspectorDefault();
  }

  renderAll();
  checkCompletion();
}

function eraseCell() {
  if (state.paused || state.completed) return;
  const idx = state.selected;
  if (state.puzzleData.puzzle[idx] !== 0) return;
  if (state.board[idx] === 0 && state.notes[idx] === 0) return;

  pushHistory();
  state.board[idx] = 0;
  state.notes[idx] = 0;
  renderAll();
}

function undo() {
  if (state.history.length === 0 || state.completed) return;
  state.future.push(snapshotState());
  const prev = state.history.pop();
  state.board = prev.board;
  state.notes = prev.notes;
  renderAll();
}

function redo() {
  if (state.future.length === 0 || state.completed) return;
  state.history.push(snapshotState());
  const next = state.future.pop();
  state.board = next.board;
  state.notes = next.notes;
  renderAll();
}

function fillAutoNotes() {
  if (state.paused || state.completed) return;
  pushHistory();
  const masks = computeCandidateMasks(state.board);
  for (let i = 0; i < 81; i++) {
    if (state.board[i] === 0) state.notes[i] = masks[i];
  }
  renderAll();
  showToast('Valid pencil candidates filled');
}

function requestHint() {
  if (state.paused || state.completed) return;
  const hint = getHint(state.board, state.puzzleData.solution);
  state.activeHint = hint;

  if (hint.index >= 0) {
    state.selected = hint.index;
  }

  if (hint.type === 'mistake') {
    setInspector({
      kicker: 'Hint · Conflict Found',
      title: hint.title,
      body: hint.message,
      tone: 'warn',
      showApply: true,
    });
  } else if (hint.type === 'complete') {
    setInspector({
      kicker: 'Hint',
      title: hint.title,
      body: hint.message,
      tone: 'ok',
      showApply: false,
    });
  } else {
    state.hintsUsed += 1;
    setInspector({
      kicker: `Hint · ${hint.title}`,
      title: `Place ${hint.value} at R${ROW_OF[hint.index] + 1}C${COL_OF[hint.index] + 1}`,
      body: hint.message,
      showApply: true,
    });
  }

  renderAll();
}

function applyActiveHint() {
  if (!state.activeHint || state.activeHint.index < 0 || state.completed) return;
  const { index, value } = state.activeHint;
  pushHistory();
  state.board[index] = value;
  state.notes[index] = 0;
  state.selected = index;
  state.lastPlacedIdx = index;

  const bit = 1 << (value - 1);
  for (const peer of PEERS[index]) {
    state.notes[peer] &= ~bit;
  }

  resetInspectorDefault();
  renderAll();
  checkCompletion();
}

function checkBoard() {
  if (state.paused || state.completed) return;
  let wrong = 0;
  let firstWrong = -1;
  for (let i = 0; i < 81; i++) {
    if (state.board[i] !== 0 && state.board[i] !== state.puzzleData.solution[i]) {
      wrong++;
      if (firstWrong === -1) firstWrong = i;
    }
  }
  if (wrong === 0) {
    setInspector({
      kicker: 'Board Check',
      title: 'Everything matches so far',
      body: 'Every digit placed on the grid aligns with the unique solution. Keep going!',
      tone: 'ok',
      showApply: false,
    });
    showToast('No errors found');
  } else {
    state.selected = firstWrong;
    setInspector({
      kicker: 'Board Check',
      title: `${wrong} cell${wrong === 1 ? '' : 's'} need attention`,
      body: `Highlighted Row ${ROW_OF[firstWrong] + 1}, Column ${COL_OF[firstWrong] + 1}. Enable Live conflict check or use Hint to fix.`,
      tone: 'warn',
      showApply: false,
    });
    renderBoard();
  }
}

function revealSolution() {
  if (state.completed) return;
  pushHistory();
  state.board = state.puzzleData.solution.slice();
  state.notes = new Uint16Array(81);
  state.revealed = true;
  state.completed = true;
  stopTimer();
  setInspector({
    kicker: 'Solution Revealed',
    title: 'Full unique solution displayed',
    body: 'Solved via reveal (not counted in your personal ledger). Start a new puzzle whenever you are ready.',
    showApply: false,
  });
  renderAll();
}

function checkCompletion() {
  if (!isBoardSolved(state.board)) return;
  state.completed = true;
  stopTimer();
  recordCompletion();

  els.vicTime.textContent = formatTime(state.elapsedSec);
  els.vicMistakes.textContent = String(state.mistakes);
  els.vicHints.textContent = String(state.hintsUsed);
  els.victorySub.textContent = `${state.puzzleData.label} grid (#${state.puzzleData.code}) solved in ${formatTime(state.elapsedSec)}.`;
  els.overlayVictory.hidden = false;
}

// =========================================================
// Mode Switching & Print Studio
// =========================================================
function getPrintOptions() {
  return {
    perPage: Number(els.printPerPage.value),
    difficulty: els.printDifficulty.value,
    pages: Number(els.printPages.value),
    title: els.printTitle.value,
    includeAnswers: els.printAnswers.checked,
    showMeta: els.printShowMeta.checked,
    showSeeds: els.printShowSeeds.checked,
  };
}

function regeneratePrintSheet() {
  const opts = getPrintOptions();
  state.printDeck = buildPrintDeck(opts);
  renderPrintPreview();
}

function renderPrintPreview() {
  const opts = getPrintOptions();
  if (state.printDeck.length !== opts.perPage * opts.pages) {
    state.printDeck = buildPrintDeck(opts);
  }
  els.sheetPreview.innerHTML = renderPrintPagesHtml(state.printDeck, opts);
}

function triggerPrint(htmlContent) {
  els.printRoot.innerHTML = htmlContent;
  window.print();
}

function setMode(mode) {
  state.mode = mode;
  const isPlay = mode === 'play';
  els.viewPlay.hidden = !isPlay;
  els.viewPrint.hidden = isPlay;
  els.tabPlay.classList.toggle('active', isPlay);
  els.tabPrint.classList.toggle('active', !isPlay);
  els.tabPlay.setAttribute('aria-selected', String(isPlay));
  els.tabPrint.setAttribute('aria-selected', String(!isPlay));

  if (!isPlay && state.printDeck.length === 0) {
    regeneratePrintSheet();
  }
}

// =========================================================
// Event Listeners
// =========================================================
function bindEvents() {
  // Mode tabs
  els.tabPlay.addEventListener('click', () => setMode('play'));
  els.tabPrint.addEventListener('click', () => setMode('print'));

  // Header Save as PDF / Print button
  els.btnHeaderPrint.addEventListener('click', () => {
    if (state.mode === 'print') {
      if (state.printDeck.length === 0) regeneratePrintSheet();
      triggerPrint(renderPrintPagesHtml(state.printDeck, getPrintOptions()));
    } else if (state.puzzleData) {
      triggerPrint(renderSinglePuzzlePrintHtml(state.puzzleData));
    }
  });

  // Difficulty buttons
  els.diffBtns.forEach((btn) => {
    btn.addEventListener('click', () => startPuzzle(btn.dataset.diff, null, false));
  });

  els.btnDaily.addEventListener('click', () => {
    startPuzzle('hard', dailySeed(), true);
    showToast(`Daily Edition · ${dailySeed()}`);
  });

  els.btnNewPuzzle.addEventListener('click', () => {
    startPuzzle(state.difficulty, null, false);
  });

  // Copy shareable link
  els.btnCopyCode.addEventListener('click', async () => {
    const url = window.location.href;
    try {
      await navigator.clipboard.writeText(url);
      showToast(`Copied link for #${state.puzzleData.code}`);
    } catch {
      showToast(`Puzzle code: #${state.puzzleData.code}`);
    }
  });

  // Pause / Resume
  els.btnPause.addEventListener('click', () => togglePause());
  els.btnResume.addEventListener('click', () => togglePause(false));

  // Victory buttons
  els.btnVictoryNext.addEventListener('click', () => {
    startPuzzle(state.difficulty, null, false);
  });
  els.btnVictoryReview.addEventListener('click', () => {
    els.overlayVictory.hidden = true;
  });

  // Grid cell selection
  els.grid.addEventListener('click', (e) => {
    const cell = e.target.closest('.cell');
    if (!cell || state.paused) return;
    state.selected = Number(cell.dataset.idx);
    renderBoard();
    renderNumpad();
  });

  // Numpad
  els.numpad.addEventListener('click', (e) => {
    const btn = e.target.closest('.num-btn');
    if (!btn) return;
    inputDigit(Number(btn.dataset.digit));
  });

  // Tools
  els.btnUndo.addEventListener('click', undo);
  els.btnRedo.addEventListener('click', redo);
  els.btnErase.addEventListener('click', eraseCell);
  els.btnNotes.addEventListener('click', () => {
    state.notesMode = !state.notesMode;
    renderTools();
  });
  els.btnHint.addEventListener('click', requestHint);
  els.btnApplyHint.addEventListener('click', applyActiveHint);
  els.btnAutoNotes.addEventListener('click', fillAutoNotes);
  els.btnCheck.addEventListener('click', checkBoard);
  els.btnPrintCurrent.addEventListener('click', () => {
    if (state.puzzleData) triggerPrint(renderSinglePuzzlePrintHtml(state.puzzleData));
  });
  els.btnRevealSolution.addEventListener('click', revealSolution);
  els.btnResetBoard.addEventListener('click', restartCurrentPuzzle);

  els.toggleLiveCheck.addEventListener('change', () => {
    state.liveCheck = els.toggleLiveCheck.checked;
    renderBoard();
  });

  // Print studio controls
  [els.printPerPage, els.printDifficulty, els.printPages].forEach((el) => {
    el.addEventListener('change', regeneratePrintSheet);
  });
  [els.printTitle, els.printAnswers, els.printShowMeta, els.printShowSeeds].forEach((el) => {
    el.addEventListener('input', renderPrintPreview);
    el.addEventListener('change', renderPrintPreview);
  });
  els.btnRegenSheet.addEventListener('click', () => {
    regeneratePrintSheet();
    showToast('Fresh unique puzzles generated');
  });
  els.btnPrintSheet.addEventListener('click', () => {
    triggerPrint(renderPrintPagesHtml(state.printDeck, getPrintOptions()));
  });

  // Ensure native Ctrl+P prints the appropriate sheet cleanly
  window.addEventListener('beforeprint', () => {
    if (els.printRoot.innerHTML.trim() === '') {
      if (state.mode === 'print') {
        if (state.printDeck.length === 0) regeneratePrintSheet();
        els.printRoot.innerHTML = renderPrintPagesHtml(state.printDeck, getPrintOptions());
      } else if (state.puzzleData) {
        els.printRoot.innerHTML = renderSinglePuzzlePrintHtml(state.puzzleData);
      }
    }
  });
  window.addEventListener('afterprint', () => {
    els.printRoot.innerHTML = '';
  });

  // Keyboard navigation & shortcuts
  window.addEventListener('keydown', (e) => {
    if (state.mode !== 'play') return;
    if (e.target && ['INPUT', 'TEXTAREA', 'SELECT'].includes(e.target.tagName)) return;

    const key = e.key;
    if ((e.ctrlKey || e.metaKey) && key.toLowerCase() === 'z') {
      e.preventDefault();
      if (e.shiftKey) redo();
      else undo();
      return;
    }
    if ((e.ctrlKey || e.metaKey) && key.toLowerCase() === 'y') {
      e.preventDefault();
      redo();
      return;
    }
    if (e.ctrlKey || e.metaKey || e.altKey) return;

    if (key >= '1' && key <= '9') {
      e.preventDefault();
      inputDigit(Number(key));
    } else if (key === 'Backspace' || key === 'Delete' || key === '0') {
      e.preventDefault();
      eraseCell();
    } else if (key === 'ArrowUp' || key === 'w' || key === 'W') {
      e.preventDefault();
      state.selected = (state.selected + 72) % 81;
      renderBoard();
      renderNumpad();
    } else if (key === 'ArrowDown' || key === 's' || key === 'S') {
      e.preventDefault();
      state.selected = (state.selected + 9) % 81;
      renderBoard();
      renderNumpad();
    } else if (key === 'ArrowLeft' || key === 'a' || key === 'A') {
      e.preventDefault();
      const r = ROW_OF[state.selected];
      const c = (COL_OF[state.selected] + 8) % 9;
      state.selected = r * 9 + c;
      renderBoard();
      renderNumpad();
    } else if (key === 'ArrowRight' || key === 'd' || key === 'D') {
      e.preventDefault();
      const r = ROW_OF[state.selected];
      const c = (COL_OF[state.selected] + 1) % 9;
      state.selected = r * 9 + c;
      renderBoard();
      renderNumpad();
    } else if (key === 'n' || key === 'N') {
      e.preventDefault();
      state.notesMode = !state.notesMode;
      renderTools();
    } else if (key === 'h' || key === 'H') {
      e.preventDefault();
      requestHint();
    } else if (key === 'z' || key === 'Z') {
      e.preventDefault();
      undo();
    } else if (key === 'y' || key === 'Y') {
      e.preventDefault();
      redo();
    } else if (key === ' ') {
      e.preventDefault();
      togglePause();
    }
  });
}

// =========================================================
// Bootstrap
// =========================================================
function init() {
  buildGridDom();
  buildNumpadDom();
  bindEvents();
  renderLedger();

  // Check URL query params for deep-linked puzzle or print mode
  const params = new URLSearchParams(window.location.search);
  const urlDiff = params.get('d');
  const urlSeed = params.get('seed');
  const urlMode = params.get('mode');

  startPuzzle(
    DIFFICULTIES[urlDiff] ? urlDiff : 'medium',
    urlSeed || null,
    Boolean(urlSeed && urlSeed.startsWith('DAY-'))
  );

  if (urlMode === 'print') {
    setMode('print');
  }
}

init();
