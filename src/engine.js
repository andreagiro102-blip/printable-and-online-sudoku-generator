/**
 * Sudoku Press — Core Sudoku Engine
 * Zero-dependency deterministic generator, bitmask MRV solver,
 * human-style logical difficulty grader, and smart hint engine.
 */

export const DIFFICULTIES = {
  easy: {
    id: 'easy',
    label: 'Easy',
    short: 'I',
    minClues: 38,
    maxClues: 43,
    minLevel: 1,
    maxLevel: 2,
    symmetric: true,
    description: 'Gentle warm-up solvable with basic singles.',
  },
  medium: {
    id: 'medium',
    label: 'Medium',
    short: 'II',
    minClues: 32,
    maxClues: 36,
    minLevel: 2,
    maxLevel: 3,
    symmetric: true,
    description: 'Balanced deduction with hidden singles and box-line logic.',
  },
  hard: {
    id: 'hard',
    label: 'Hard',
    short: 'III',
    minClues: 27,
    maxClues: 31,
    minLevel: 3,
    maxLevel: 6,
    symmetric: true,
    description: 'Requires locked candidates, naked pairs, and multi-step chains.',
  },
  expert: {
    id: 'expert',
    label: 'Expert',
    short: 'IV',
    minClues: 22,
    maxClues: 26,
    minLevel: 4,
    maxLevel: 7,
    symmetric: false,
    description: 'Sparse minimal grids demanding advanced elimination chains.',
  },
};

export const DIFFICULTY_ORDER = ['easy', 'medium', 'hard', 'expert'];

const ALL_MASK = 0x1ff; // bits 0..8 for digits 1..9
const SEED_ALPHABET = '23456789ABCDEFGHJKLMNPQRSTUVWXYZ';

// Precompute rows, cols, boxes, units, and peer lists
export const ROW_OF = new Uint8Array(81);
export const COL_OF = new Uint8Array(81);
export const BOX_OF = new Uint8Array(81);
export const UNITS = []; // 0..8 rows, 9..17 cols, 18..26 boxes
export const UNIT_NAMES = [];
export const PEERS = Array.from({ length: 81 }, () => []);

for (let i = 0; i < 81; i++) {
  const r = (i / 9) | 0;
  const c = i % 9;
  const b = ((r / 3) | 0) * 3 + ((c / 3) | 0);
  ROW_OF[i] = r;
  COL_OF[i] = c;
  BOX_OF[i] = b;
}

for (let r = 0; r < 9; r++) {
  const unit = [];
  for (let c = 0; c < 9; c++) unit.push(r * 9 + c);
  UNITS.push(unit);
  UNIT_NAMES.push(`Row ${r + 1}`);
}
for (let c = 0; c < 9; c++) {
  const unit = [];
  for (let r = 0; r < 9; r++) unit.push(r * 9 + c);
  UNITS.push(unit);
  UNIT_NAMES.push(`Column ${c + 1}`);
}
for (let b = 0; b < 9; b++) {
  const br = ((b / 3) | 0) * 3;
  const bc = (b % 3) * 3;
  const unit = [];
  for (let dr = 0; dr < 3; dr++) {
    for (let dc = 0; dc < 3; dc++) unit.push((br + dr) * 9 + (bc + dc));
  }
  UNITS.push(unit);
  UNIT_NAMES.push(`Box ${b + 1}`);
}

for (let i = 0; i < 81; i++) {
  const set = new Set();
  const r = ROW_OF[i];
  const c = COL_OF[i];
  const b = BOX_OF[i];
  for (const idx of UNITS[r]) if (idx !== i) set.add(idx);
  for (const idx of UNITS[9 + c]) if (idx !== i) set.add(idx);
  for (const idx of UNITS[18 + b]) if (idx !== i) set.add(idx);
  PEERS[i] = Array.from(set);
}

// Fast popcount and lowest bit helpers for 9-bit masks
const POPCOUNT = new Uint8Array(512);
const LOWEST_DIGIT = new Uint8Array(512);
for (let m = 1; m < 512; m++) {
  POPCOUNT[m] = POPCOUNT[m >> 1] + (m & 1);
  let d = 1;
  let x = m;
  while ((x & 1) === 0) {
    x >>= 1;
    d++;
  }
  LOWEST_DIGIT[m] = d;
}

export function maskToDigits(mask) {
  const out = [];
  for (let d = 1; d <= 9; d++) {
    if (mask & (1 << (d - 1))) out.push(d);
  }
  return out;
}

/** FNV-1a hash + Mulberry32 deterministic PRNG */
export function hashSeed(seedStr) {
  let h = 0x811c9dc5;
  const str = String(seedStr);
  for (let i = 0; i < str.length; i++) {
    h ^= str.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return h >>> 0;
}

export function createRng(seedStr) {
  let a = hashSeed(seedStr) || 0x9e3779b9;
  return function rng() {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function randomSeed(length = 6) {
  let out = '';
  const bytes = new Uint8Array(length);
  if (typeof globalThis.crypto !== 'undefined' && globalThis.crypto.getRandomValues) {
    globalThis.crypto.getRandomValues(bytes);
  } else {
    for (let i = 0; i < length; i++) bytes[i] = (Math.random() * 256) | 0;
  }
  for (let i = 0; i < length; i++) {
    out += SEED_ALPHABET[bytes[i] % SEED_ALPHABET.length];
  }
  return out;
}

export function dailySeed(date = new Date()) {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  const d = String(date.getDate()).padStart(2, '0');
  return `DAY-${y}${m}${d}`;
}

function shuffle(arr, rng) {
  for (let i = arr.length - 1; i > 0; i--) {
    const j = (rng() * (i + 1)) | 0;
    const tmp = arr[i];
    arr[i] = arr[j];
    arr[j] = tmp;
  }
  return arr;
}

/**
 * Initialize bitmasks from an 81-element board array.
 * Returns null if the board already contains a conflict.
 */
function initMasks(board) {
  const rowM = new Uint16Array(9);
  const colM = new Uint16Array(9);
  const boxM = new Uint16Array(9);
  const grid = new Uint8Array(81);

  for (let i = 0; i < 81; i++) {
    const v = board[i] | 0;
    if (v === 0) continue;
    if (v < 1 || v > 9) return null;
    const bit = 1 << (v - 1);
    const r = ROW_OF[i];
    const c = COL_OF[i];
    const b = BOX_OF[i];
    if ((rowM[r] & bit) || (colM[c] & bit) || (boxM[b] & bit)) return null;
    rowM[r] |= bit;
    colM[c] |= bit;
    boxM[b] |= bit;
    grid[i] = v;
  }
  return { grid, rowM, colM, boxM };
}

/**
 * Count solutions up to `limit` (default 2 for uniqueness verification).
 */
export function countSolutions(board, limit = 2) {
  const state = initMasks(board);
  if (!state) return 0;
  const { grid, rowM, colM, boxM } = state;
  let count = 0;

  function search() {
    let bestIdx = -1;
    let bestMask = 0;
    let bestCount = 10;

    for (let i = 0; i < 81; i++) {
      if (grid[i] !== 0) continue;
      const used = rowM[ROW_OF[i]] | colM[COL_OF[i]] | boxM[BOX_OF[i]];
      const cand = ALL_MASK & ~used;
      if (cand === 0) return;
      const cnt = POPCOUNT[cand];
      if (cnt < bestCount) {
        bestCount = cnt;
        bestIdx = i;
        bestMask = cand;
        if (cnt === 1) break;
      }
    }

    if (bestIdx === -1) {
      count++;
      return;
    }

    const r = ROW_OF[bestIdx];
    const c = COL_OF[bestIdx];
    const b = BOX_OF[bestIdx];
    let m = bestMask;
    while (m) {
      const bit = m & -m;
      m ^= bit;
      grid[bestIdx] = LOWEST_DIGIT[bit];
      rowM[r] |= bit;
      colM[c] |= bit;
      boxM[b] |= bit;
      search();
      rowM[r] ^= bit;
      colM[c] ^= bit;
      boxM[b] ^= bit;
      grid[bestIdx] = 0;
      if (count >= limit) return;
    }
  }

  search();
  return count;
}

/**
 * Solve a Sudoku board; returns an 81-element Array of digits 1..9, or null.
 * If rng is provided, explores candidates in random order (used to generate full boards).
 */
export function solveBoard(board, rng = null) {
  const state = initMasks(board);
  if (!state) return null;
  const { grid, rowM, colM, boxM } = state;

  function search() {
    let bestIdx = -1;
    let bestMask = 0;
    let bestCount = 10;

    for (let i = 0; i < 81; i++) {
      if (grid[i] !== 0) continue;
      const used = rowM[ROW_OF[i]] | colM[COL_OF[i]] | boxM[BOX_OF[i]];
      const cand = ALL_MASK & ~used;
      if (cand === 0) return false;
      const cnt = POPCOUNT[cand];
      if (cnt < bestCount) {
        bestCount = cnt;
        bestIdx = i;
        bestMask = cand;
        if (cnt === 1) break;
      }
    }

    if (bestIdx === -1) return true;

    const r = ROW_OF[bestIdx];
    const c = COL_OF[bestIdx];
    const b = BOX_OF[bestIdx];

    if (rng && bestCount > 1) {
      const digits = maskToDigits(bestMask);
      shuffle(digits, rng);
      for (let k = 0; k < digits.length; k++) {
        const d = digits[k];
        const bit = 1 << (d - 1);
        grid[bestIdx] = d;
        rowM[r] |= bit;
        colM[c] |= bit;
        boxM[b] |= bit;
        if (search()) return true;
        rowM[r] ^= bit;
        colM[c] ^= bit;
        boxM[b] ^= bit;
        grid[bestIdx] = 0;
      }
      return false;
    }

    let m = bestMask;
    while (m) {
      const bit = m & -m;
      m ^= bit;
      grid[bestIdx] = LOWEST_DIGIT[bit];
      rowM[r] |= bit;
      colM[c] |= bit;
      boxM[b] |= bit;
      if (search()) return true;
      rowM[r] ^= bit;
      colM[c] ^= bit;
      boxM[b] ^= bit;
      grid[bestIdx] = 0;
    }
    return false;
  }

  return search() ? Array.from(grid) : null;
}

/**
 * Generate a complete valid 9x9 Sudoku solution deterministically from rng.
 */
export function generateFullBoard(rng) {
  const board = new Array(81).fill(0);
  // Seed the 3 independent diagonal 3x3 boxes first
  for (let box = 0; box < 3; box++) {
    const digits = shuffle([1, 2, 3, 4, 5, 6, 7, 8, 9], rng);
    let k = 0;
    for (let dr = 0; dr < 3; dr++) {
      for (let dc = 0; dc < 3; dc++) {
        board[(box * 3 + dr) * 9 + (box * 3 + dc)] = digits[k++];
      }
    }
  }
  return solveBoard(board, rng);
}

/**
 * Compute valid candidate bitmasks for every empty cell on a board.
 */
export function computeCandidateMasks(board) {
  const rowM = new Uint16Array(9);
  const colM = new Uint16Array(9);
  const boxM = new Uint16Array(9);
  for (let i = 0; i < 81; i++) {
    const v = board[i] | 0;
    if (v >= 1 && v <= 9) {
      const bit = 1 << (v - 1);
      rowM[ROW_OF[i]] |= bit;
      colM[COL_OF[i]] |= bit;
      boxM[BOX_OF[i]] |= bit;
    }
  }
  const cand = new Uint16Array(81);
  for (let i = 0; i < 81; i++) {
    if (board[i] === 0) {
      cand[i] = ALL_MASK & ~(rowM[ROW_OF[i]] | colM[COL_OF[i]] | boxM[BOX_OF[i]]);
    }
  }
  return cand;
}

const TECHNIQUE_LABELS = {
  1: 'Naked Singles',
  2: 'Hidden Singles',
  3: 'Locked Candidates',
  4: 'Naked & Hidden Pairs',
  5: 'Naked Triples',
  6: 'X-Wing',
  7: 'Advanced Chains',
};

/**
 * Human-style logical solver and difficulty grader.
 * Steps through progressively stronger human techniques without guessing.
 */
export function gradePuzzle(board) {
  const grid = Uint8Array.from(board);
  const cand = computeCandidateMasks(grid);
  let remaining = 0;
  for (let i = 0; i < 81; i++) if (grid[i] === 0) remaining++;

  let maxLevel = 1;
  let score = 0;
  const counts = {
    nakedSingle: 0,
    hiddenSingle: 0,
    lockedCandidates: 0,
    pairs: 0,
    triples: 0,
    xWing: 0,
  };

  function place(idx, digit) {
    const bit = 1 << (digit - 1);
    grid[idx] = digit;
    cand[idx] = 0;
    remaining--;
    const peers = PEERS[idx];
    for (let k = 0; k < peers.length; k++) {
      cand[peers[k]] &= ~bit;
    }
  }

  while (remaining > 0) {
    let progress = false;

    // Level 1: Naked Singles
    for (let i = 0; i < 81; i++) {
      if (grid[i] === 0 && POPCOUNT[cand[i]] === 1) {
        place(i, LOWEST_DIGIT[cand[i]]);
        counts.nakedSingle++;
        score += 1;
        progress = true;
      }
    }
    if (progress) continue;

    // Level 2: Hidden Singles
    for (let u = 0; u < 27; u++) {
      const unit = UNITS[u];
      for (let d = 1; d <= 9; d++) {
        const bit = 1 << (d - 1);
        let found = -1;
        let cnt = 0;
        for (let k = 0; k < 9; k++) {
          const idx = unit[k];
          if (cand[idx] & bit) {
            found = idx;
            cnt++;
            if (cnt > 1) break;
          }
        }
        if (cnt === 1) {
          place(found, d);
          counts.hiddenSingle++;
          score += 3;
          if (maxLevel < 2) maxLevel = 2;
          progress = true;
          break;
        }
      }
      if (progress) break;
    }
    if (progress) continue;

    // Level 3: Locked Candidates (Pointing & Claiming)
    // 3a. Pointing: in each box, if all candidates for d are in one row or col
    for (let b = 0; b < 9 && !progress; b++) {
      const boxUnit = UNITS[18 + b];
      for (let d = 1; d <= 9 && !progress; d++) {
        const bit = 1 << (d - 1);
        let rowMask = 0;
        let colMask = 0;
        let cells = 0;
        let lastRow = -1;
        let lastCol = -1;
        for (let k = 0; k < 9; k++) {
          const idx = boxUnit[k];
          if (cand[idx] & bit) {
            cells++;
            lastRow = ROW_OF[idx];
            lastCol = COL_OF[idx];
            rowMask |= 1 << lastRow;
            colMask |= 1 << lastCol;
          }
        }
        if (cells < 2) continue;
        if (POPCOUNT[rowMask] === 1) {
          const rowUnit = UNITS[lastRow];
          for (let k = 0; k < 9; k++) {
            const idx = rowUnit[k];
            if (BOX_OF[idx] !== b && (cand[idx] & bit)) {
              cand[idx] &= ~bit;
              progress = true;
            }
          }
          if (progress) {
            counts.lockedCandidates++;
            score += 10;
            if (maxLevel < 3) maxLevel = 3;
          }
        } else if (POPCOUNT[colMask] === 1) {
          const colUnit = UNITS[9 + lastCol];
          for (let k = 0; k < 9; k++) {
            const idx = colUnit[k];
            if (BOX_OF[idx] !== b && (cand[idx] & bit)) {
              cand[idx] &= ~bit;
              progress = true;
            }
          }
          if (progress) {
            counts.lockedCandidates++;
            score += 10;
            if (maxLevel < 3) maxLevel = 3;
          }
        }
      }
    }
    if (progress) continue;

    // 3b. Claiming: in each row or col, if all candidates for d are in one box
    for (let u = 0; u < 18 && !progress; u++) {
      const unit = UNITS[u];
      for (let d = 1; d <= 9 && !progress; d++) {
        const bit = 1 << (d - 1);
        let boxMask = 0;
        let cells = 0;
        let lastBox = -1;
        for (let k = 0; k < 9; k++) {
          const idx = unit[k];
          if (cand[idx] & bit) {
            cells++;
            lastBox = BOX_OF[idx];
            boxMask |= 1 << lastBox;
          }
        }
        if (cells < 2 || POPCOUNT[boxMask] !== 1) continue;
        const boxUnit = UNITS[18 + lastBox];
        for (let k = 0; k < 9; k++) {
          const idx = boxUnit[k];
          const inLine = u < 9 ? ROW_OF[idx] === u : COL_OF[idx] === u - 9;
          if (!inLine && (cand[idx] & bit)) {
            cand[idx] &= ~bit;
            progress = true;
          }
        }
        if (progress) {
          counts.lockedCandidates++;
          score += 10;
          if (maxLevel < 3) maxLevel = 3;
        }
      }
    }
    if (progress) continue;

    // Level 4: Naked Pairs & Hidden Pairs
    for (let u = 0; u < 27 && !progress; u++) {
      const unit = UNITS[u];
      const biCells = [];
      for (let k = 0; k < 9; k++) {
        const idx = unit[k];
        if (POPCOUNT[cand[idx]] === 2) biCells.push(idx);
      }
      for (let a = 0; a < biCells.length && !progress; a++) {
        for (let b = a + 1; b < biCells.length && !progress; b++) {
          const m = cand[biCells[a]];
          if (m !== cand[biCells[b]]) continue;
          for (let k = 0; k < 9; k++) {
            const idx = unit[k];
            if (idx !== biCells[a] && idx !== biCells[b] && (cand[idx] & m)) {
              cand[idx] &= ~m;
              progress = true;
            }
          }
          if (progress) {
            counts.pairs++;
            score += 18;
            if (maxLevel < 4) maxLevel = 4;
          }
        }
      }
    }
    if (progress) continue;

    // Hidden Pairs
    for (let u = 0; u < 27 && !progress; u++) {
      const unit = UNITS[u];
      const posMask = new Uint16Array(10);
      for (let d = 1; d <= 9; d++) {
        const bit = 1 << (d - 1);
        for (let k = 0; k < 9; k++) {
          if (cand[unit[k]] & bit) posMask[d] |= 1 << k;
        }
      }
      for (let d1 = 1; d1 <= 8 && !progress; d1++) {
        if (POPCOUNT[posMask[d1]] !== 2) continue;
        for (let d2 = d1 + 1; d2 <= 9 && !progress; d2++) {
          if (posMask[d1] !== posMask[d2]) continue;
          const keepMask = (1 << (d1 - 1)) | (1 << (d2 - 1));
          for (let k = 0; k < 9; k++) {
            if (posMask[d1] & (1 << k)) {
              const idx = unit[k];
              if (cand[idx] & ~keepMask) {
                cand[idx] &= keepMask;
                progress = true;
              }
            }
          }
          if (progress) {
            counts.pairs++;
            score += 20;
            if (maxLevel < 4) maxLevel = 4;
          }
        }
      }
    }
    if (progress) continue;

    // Level 5: Naked Triples
    for (let u = 0; u < 27 && !progress; u++) {
      const unit = UNITS[u];
      const triCells = [];
      for (let k = 0; k < 9; k++) {
        const idx = unit[k];
        const pc = POPCOUNT[cand[idx]];
        if (pc >= 2 && pc <= 3) triCells.push(idx);
      }
      for (let a = 0; a < triCells.length && !progress; a++) {
        for (let b = a + 1; b < triCells.length && !progress; b++) {
          for (let c = b + 1; c < triCells.length && !progress; c++) {
            const union = cand[triCells[a]] | cand[triCells[b]] | cand[triCells[c]];
            if (POPCOUNT[union] !== 3) continue;
            for (let k = 0; k < 9; k++) {
              const idx = unit[k];
              if (idx !== triCells[a] && idx !== triCells[b] && idx !== triCells[c] && (cand[idx] & union)) {
                cand[idx] &= ~union;
                progress = true;
              }
            }
            if (progress) {
              counts.triples++;
              score += 28;
              if (maxLevel < 5) maxLevel = 5;
            }
          }
        }
      }
    }
    if (progress) continue;

    // Level 6: X-Wing (rows -> cols and cols -> rows)
    for (let d = 1; d <= 9 && !progress; d++) {
      const bit = 1 << (d - 1);
      // Row-based X-Wing
      const rowCols = [];
      for (let r = 0; r < 9; r++) {
        let mask = 0;
        for (let c = 0; c < 9; c++) {
          if (cand[r * 9 + c] & bit) mask |= 1 << c;
        }
        if (POPCOUNT[mask] === 2) rowCols.push([r, mask]);
      }
      for (let a = 0; a < rowCols.length && !progress; a++) {
        for (let b = a + 1; b < rowCols.length && !progress; b++) {
          if (rowCols[a][1] !== rowCols[b][1]) continue;
          const r1 = rowCols[a][0];
          const r2 = rowCols[b][0];
          const cMask = rowCols[a][1];
          for (let c = 0; c < 9; c++) {
            if (!(cMask & (1 << c))) continue;
            for (let r = 0; r < 9; r++) {
              if (r !== r1 && r !== r2 && (cand[r * 9 + c] & bit)) {
                cand[r * 9 + c] &= ~bit;
                progress = true;
              }
            }
          }
          if (progress) {
            counts.xWing++;
            score += 40;
            if (maxLevel < 6) maxLevel = 6;
          }
        }
      }
    }
    if (progress) continue;

    // No human rule made progress -> needs advanced chains
    break;
  }

  const solvedByLogic = remaining === 0;
  if (!solvedByLogic) {
    maxLevel = 7;
    score += remaining * 6;
  }

  return {
    solvedByLogic,
    maxLevel,
    score,
    technique: TECHNIQUE_LABELS[maxLevel],
    counts,
  };
}

/**
 * Carve clues out of a complete solution while preserving strict uniqueness.
 */
function carvePuzzle(solution, targetClues, symmetric, rng) {
  const puzzle = solution.slice();
  let clues = 81;

  if (symmetric) {
    // 180-degree rotational pairs (0..40)
    const pairs = [];
    for (let i = 0; i <= 40; i++) pairs.push(i);
    shuffle(pairs, rng);

    for (let k = 0; k < pairs.length && clues > targetClues; k++) {
      const i = pairs[k];
      const j = 80 - i;
      const removeCount = i === j ? 1 : 2;
      if (clues - removeCount < targetClues) continue;

      const savedI = puzzle[i];
      const savedJ = puzzle[j];
      puzzle[i] = 0;
      puzzle[j] = 0;

      if (countSolutions(puzzle, 2) === 1) {
        clues -= removeCount;
      } else {
        puzzle[i] = savedI;
        puzzle[j] = savedJ;
      }
    }
  } else {
    const indices = Array.from({ length: 81 }, (_, i) => i);
    shuffle(indices, rng);

    for (let k = 0; k < indices.length && clues > targetClues; k++) {
      const i = indices[k];
      const saved = puzzle[i];
      puzzle[i] = 0;

      if (countSolutions(puzzle, 2) === 1) {
        clues--;
      } else {
        puzzle[i] = saved;
      }
    }
  }

  return { puzzle, clues };
}

/**
 * Generate a verified unique-solution Sudoku puzzle for the given difficulty & optional seed.
 */
export function generatePuzzle(difficulty = 'medium', seed = null) {
  const cfg = DIFFICULTIES[difficulty] || DIFFICULTIES.medium;
  const finalSeed = seed ? String(seed).toUpperCase().trim() : randomSeed();
  const rng = createRng(`${cfg.id}:${finalSeed}`);

  const maxAttempts = cfg.id === 'expert' ? 28 : cfg.id === 'hard' ? 24 : 14;
  let best = null;
  let bestPenalty = Infinity;

  for (let attempt = 0; attempt < maxAttempts; attempt++) {
    const solution = generateFullBoard(rng);
    const targetClues =
      cfg.minClues + ((rng() * (cfg.maxClues - cfg.minClues + 1)) | 0);
    const { puzzle, clues } = carvePuzzle(solution, targetClues, cfg.symmetric, rng);
    const grade = gradePuzzle(puzzle);

    // Calculate how closely this puzzle fits the requested difficulty profile
    let penalty = 0;
    if (clues < cfg.minClues) penalty += (cfg.minClues - clues) * 15;
    if (clues > cfg.maxClues) penalty += (clues - cfg.maxClues) * 15;
    if (grade.maxLevel < cfg.minLevel) penalty += (cfg.minLevel - grade.maxLevel) * 60;
    if (grade.maxLevel > cfg.maxLevel) penalty += (grade.maxLevel - cfg.maxLevel) * 60;

    // For medium, reward having hidden singles / locked candidates rather than trivial naked singles
    if (cfg.id === 'medium' && grade.counts.hiddenSingle < 4 && grade.maxLevel < 3) {
      penalty += 20;
    }
    // For hard, reward deeper logic score
    if (cfg.id === 'hard' && grade.score < 85) {
      penalty += (85 - grade.score) * 0.5;
    }
    // For expert, strongly prefer puzzles requiring pairs/triples/chains and <= 26 clues
    if (cfg.id === 'expert' && grade.score < 120) {
      penalty += (120 - grade.score) * 0.6;
    }

    if (penalty < bestPenalty) {
      bestPenalty = penalty;
      best = {
        puzzle,
        solution,
        difficulty: cfg.id,
        label: cfg.label,
        clues,
        seed: finalSeed,
        code: `${cfg.id.toUpperCase()}-${finalSeed}`,
        symmetric: cfg.symmetric,
        grade,
      };
      if (penalty === 0) break;
    }
  }

  return best;
}

/**
 * Find all indices that violate Sudoku rules (duplicate digit in row, col, or box).
 */
export function getConflicts(board) {
  const conflicts = new Set();
  for (let u = 0; u < 27; u++) {
    const unit = UNITS[u];
    const seen = new Map();
    for (let k = 0; k < 9; k++) {
      const idx = unit[k];
      const v = board[idx];
      if (!v) continue;
      if (seen.has(v)) {
        conflicts.add(idx);
        conflicts.add(seen.get(v));
      } else {
        seen.set(v, idx);
      }
    }
  }
  return conflicts;
}

/**
 * Check whether an 81-cell board is completely and validly solved.
 */
export function isBoardSolved(board) {
  for (let i = 0; i < 81; i++) {
    if (board[i] < 1 || board[i] > 9) return false;
  }
  return getConflicts(board).size === 0;
}

/**
 * Return a helpful, human-readable logical hint for the current board state.
 */
export function getHint(board, solution) {
  // 1. Check if the player placed any incorrect value first
  for (let i = 0; i < 81; i++) {
    if (board[i] !== 0 && board[i] !== solution[i]) {
      return {
        type: 'mistake',
        index: i,
        value: solution[i],
        title: 'Check an earlier entry',
        message: `Row ${ROW_OF[i] + 1}, Column ${COL_OF[i] + 1} currently holds ${board[i]}, which conflicts with the unique solution.`,
      };
    }
  }

  const cand = computeCandidateMasks(board);

  // 2. Look for a Naked Single
  for (let i = 0; i < 81; i++) {
    if (board[i] === 0 && POPCOUNT[cand[i]] === 1) {
      const d = LOWEST_DIGIT[cand[i]];
      return {
        type: 'naked-single',
        index: i,
        value: d,
        title: 'Naked Single',
        message: `Row ${ROW_OF[i] + 1}, Column ${COL_OF[i] + 1} has only one legal candidate left: ${d}.`,
      };
    }
  }

  // 3. Look for a Hidden Single
  for (let u = 0; u < 27; u++) {
    const unit = UNITS[u];
    for (let d = 1; d <= 9; d++) {
      const bit = 1 << (d - 1);
      let found = -1;
      let cnt = 0;
      for (let k = 0; k < 9; k++) {
        const idx = unit[k];
        if (cand[idx] & bit) {
          found = idx;
          cnt++;
          if (cnt > 1) break;
        }
      }
      if (cnt === 1) {
        return {
          type: 'hidden-single',
          index: found,
          value: d,
          title: 'Hidden Single',
          message: `In ${UNIT_NAMES[u]}, the digit ${d} can only fit in Row ${ROW_OF[found] + 1}, Column ${COL_OF[found] + 1}.`,
        };
      }
    }
  }

  // 4. Fallback: pick the most constrained empty cell and reveal its solution digit
  let bestIdx = -1;
  let bestCount = 10;
  for (let i = 0; i < 81; i++) {
    if (board[i] === 0) {
      const cnt = POPCOUNT[cand[i]];
      if (cnt < bestCount) {
        bestCount = cnt;
        bestIdx = i;
      }
    }
  }

  if (bestIdx === -1) {
    return {
      type: 'complete',
      index: -1,
      value: 0,
      title: 'Already solved',
      message: 'Every cell on the board is filled.',
    };
  }

  const d = solution[bestIdx];
  const opts = maskToDigits(cand[bestIdx]).join(', ');
  return {
    type: 'deduction',
    index: bestIdx,
    value: d,
    title: 'Strategic Reveal',
    message: `Row ${ROW_OF[bestIdx] + 1}, Column ${COL_OF[bestIdx] + 1} (candidates: ${opts}) resolves to ${d} by deeper elimination.`,
  };
}
