import test from 'node:test';
import assert from 'node:assert/strict';
import {
  DIFFICULTY_ORDER,
  DIFFICULTIES,
  generatePuzzle,
  countSolutions,
  solveBoard,
  isBoardSolved,
  getConflicts,
  getHint,
  gradePuzzle,
  dailySeed,
} from '../src/engine.js';

test('deterministic generation produces identical puzzles for the same seed', () => {
  const a = generatePuzzle('hard', '7K4M9P');
  const b = generatePuzzle('hard', '7K4M9P');
  assert.deepEqual(a.puzzle, b.puzzle);
  assert.deepEqual(a.solution, b.solution);
  assert.equal(a.code, 'HARD-7K4M9P');
});

test('all four difficulties generate valid, strictly unique-solution puzzles', () => {
  for (const diff of DIFFICULTY_ORDER) {
    const cfg = DIFFICULTIES[diff];
    for (let k = 0; k < 5; k++) {
      const seed = `TEST${diff.toUpperCase()}${k}`;
      const start = performance.now();
      const res = generatePuzzle(diff, seed);
      const elapsed = performance.now() - start;

      assert.equal(res.puzzle.length, 81);
      assert.equal(res.solution.length, 81);
      assert.equal(isBoardSolved(res.solution), true, `${diff} solution must be valid`);
      assert.equal(countSolutions(res.puzzle, 2), 1, `${diff} puzzle must have strictly 1 solution`);

      const solved = solveBoard(res.puzzle);
      assert.deepEqual(solved, res.solution, `${diff} solver must recover exact unique solution`);

      const actualClues = res.puzzle.filter((v) => v !== 0).length;
      assert.equal(actualClues, res.clues);
      assert.ok(
        actualClues >= cfg.minClues - 2 && actualClues <= cfg.maxClues + 2,
        `${diff} clues (${actualClues}) should stay close to [${cfg.minClues}, ${cfg.maxClues}]`
      );
      assert.ok(elapsed < 1500, `${diff} generation took too long: ${elapsed.toFixed(1)}ms`);
    }
  }
});

test('difficulty clue counts decrease monotonically from Easy to Expert', () => {
  const avgClues = {};
  for (const diff of DIFFICULTY_ORDER) {
    let sum = 0;
    for (let i = 0; i < 6; i++) {
      sum += generatePuzzle(diff, `BENCH${i}`).clues;
    }
    avgClues[diff] = sum / 6;
  }
  assert.ok(avgClues.easy > avgClues.medium, `easy (${avgClues.easy}) > medium (${avgClues.medium})`);
  assert.ok(avgClues.medium > avgClues.hard, `medium (${avgClues.medium}) > hard (${avgClues.hard})`);
  assert.ok(avgClues.hard > avgClues.expert, `hard (${avgClues.hard}) > expert (${avgClues.expert})`);
});

test('easy puzzles are solvable purely by human singles without guessing', () => {
  for (let i = 0; i < 5; i++) {
    const res = generatePuzzle('easy', `EASY${i}`);
    const grade = gradePuzzle(res.puzzle);
    assert.equal(grade.solvedByLogic, true);
    assert.ok(grade.maxLevel <= 2, `Easy puzzle should not require level ${grade.maxLevel}`);
  }
});

test('getConflicts detects row, column, and box duplicates accurately', () => {
  const res = generatePuzzle('easy', 'CONF01');
  const board = res.puzzle.slice();
  assert.equal(getConflicts(board).size, 0);

  // Place a duplicate of the first non-zero cell in the same row
  const firstGiven = board.findIndex((v) => v !== 0);
  const row = Math.floor(firstGiven / 9);
  const emptyInRow = Array.from({ length: 9 }, (_, c) => row * 9 + c).find((idx) => board[idx] === 0);
  board[emptyInRow] = board[firstGiven];

  const conflicts = getConflicts(board);
  assert.ok(conflicts.has(firstGiven));
  assert.ok(conflicts.has(emptyInRow));
});

test('getHint returns valid logical hint and catches player mistakes first', () => {
  const res = generatePuzzle('easy', 'HINT01');
  const board = res.puzzle.slice();
  const hint = getHint(board, res.solution);

  assert.ok(hint.index >= 0 && hint.index < 81);
  assert.equal(hint.value, res.solution[hint.index]);
  assert.notEqual(hint.type, 'mistake');

  // Introduce a deliberate mistake
  const wrongDigit = (res.solution[hint.index] % 9) + 1;
  board[hint.index] = wrongDigit;
  const mistakeHint = getHint(board, res.solution);
  assert.equal(mistakeHint.type, 'mistake');
  assert.equal(mistakeHint.index, hint.index);
  assert.equal(mistakeHint.value, res.solution[hint.index]);
});

test('dailySeed formats YYYYMMDD consistently', () => {
  const seed = dailySeed(new Date(2026, 11, 1));
  assert.equal(seed, 'DAY-20261201');
});
