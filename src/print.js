/**
 * Sudoku Press — A4 Printable Broadsheet & Answer Key Builder
 */

import { DIFFICULTY_ORDER, generatePuzzle } from './engine.js';

function esc(str) {
  return String(str)
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;');
}

function formatDate() {
  return new Date().toLocaleDateString('en-US', {
    month: 'short',
    day: 'numeric',
    year: 'numeric',
  });
}

function renderPuzzleGridHtml(puzzle) {
  let cells = '';
  for (let i = 0; i < 81; i++) {
    const r = (i / 9) | 0;
    const c = i % 9;
    const v = puzzle[i];
    cells += `<div class="pcell" data-r="${r}" data-c="${c}">${v ? v : ''}</div>`;
  }
  return `<div class="print-sudoku">${cells}</div>`;
}

function renderSolutionMiniHtml(puzzle, solution) {
  let cells = '';
  for (let i = 0; i < 81; i++) {
    const r = (i / 9) | 0;
    const c = i % 9;
    const isGiven = puzzle[i] !== 0;
    cells += `<div class="sol-cell${isGiven ? ' given' : ''}" data-r="${r}" data-c="${c}">${solution[i]}</div>`;
  }
  return `<div class="sol-grid">${cells}</div>`;
}

/**
 * Generate an array of verified unique-solution puzzles for a print edition.
 */
export function buildPrintDeck(options) {
  const perPage = Number(options.perPage) || 4;
  const pages = Number(options.pages) || 1;
  const total = perPage * pages;
  const mode = options.difficulty || 'mixed';
  const deck = [];

  for (let i = 0; i < total; i++) {
    const diff =
      mode === 'mixed'
        ? DIFFICULTY_ORDER[i % DIFFICULTY_ORDER.length]
        : mode;
    deck.push({
      index: i + 1,
      ...generatePuzzle(diff),
    });
  }
  return deck;
}

/**
 * Render an array of A4 pages (puzzles + optional compact answer key) as HTML.
 */
export function renderPrintPagesHtml(deck, options) {
  const perPage = Number(options.perPage) || 4;
  const title = (options.title || 'Sudoku Press · A4 Edition').trim() || 'Sudoku Press · A4 Edition';
  const includeAnswers = Boolean(options.includeAnswers);
  const showMeta = options.showMeta !== false;
  const showSeeds = options.showSeeds !== false;
  const today = formatDate();

  const puzzlePageCount = Math.ceil(deck.length / perPage);
  const totalPages = puzzlePageCount + (includeAnswers ? 1 : 0);
  const pagesHtml = [];

  for (let p = 0; p < puzzlePageCount; p++) {
    const slice = deck.slice(p * perPage, (p + 1) * perPage);
    const cardsHtml = slice
      .map((item) => {
        const metaParts = [];
        if (showMeta) metaParts.push(`${item.label} · ${item.clues} clues`);
        if (showSeeds) metaParts.push(`#${item.code}`);
        const notesBox =
          perPage === 1
            ? `<div class="print-notes-box">Margin Notes · ${esc(item.grade.technique)}</div>`
            : '';

        return `
          <article class="print-puzzle-card">
            <div class="print-puzzle-head">
              <span class="num">No. ${String(item.index).padStart(2, '0')}</span>
              <span class="tag">${esc(metaParts.join(' · ') || item.label)}</span>
            </div>
            ${renderPuzzleGridHtml(item.puzzle)}
            ${notesBox}
          </article>
        `;
      })
      .join('');

    pagesHtml.push(`
      <div class="a4-page">
        <header class="a4-header">
          <div>
            <p class="a4-kicker">Sudoku Press · Printable Edition</p>
            <h3>${esc(title)}</h3>
          </div>
          <div class="a4-page-meta">
            <div>${esc(today)}</div>
            <div>Page ${p + 1} of ${totalPages}</div>
          </div>
        </header>
        <div class="a4-grid-wrap layout-${perPage}">
          ${cardsHtml}
        </div>
        <footer class="a4-footer">
          <span>Every grid is verified for a single unique solution.</span>
          <span>sudoku-press · A4</span>
        </footer>
      </div>
    `);
  }

  if (includeAnswers && deck.length > 0) {
    const colClass = deck.length <= 4 ? 'cols-2' : deck.length >= 13 ? 'cols-4' : '';
    const solCards = deck
      .map(
        (item) => `
        <div class="sol-card">
          <div class="print-puzzle-head">
            <span class="num">No. ${String(item.index).padStart(2, '0')}</span>
            <span class="tag">${esc(item.label)}</span>
          </div>
          ${renderSolutionMiniHtml(item.puzzle, item.solution)}
        </div>
      `
      )
      .join('');

    pagesHtml.push(`
      <div class="a4-page">
        <header class="a4-header">
          <div>
            <p class="a4-kicker">Sudoku Press · Answer Key</p>
            <h3>Solutions — ${esc(title)}</h3>
          </div>
          <div class="a4-page-meta">
            <div>${deck.length} solution${deck.length === 1 ? '' : 's'}</div>
            <div>Page ${totalPages} of ${totalPages}</div>
          </div>
        </header>
        <div class="solutions-grid ${colClass}">
          ${solCards}
        </div>
        <footer class="a4-footer">
          <span>Shaded cells mark the original given clues.</span>
          <span>sudoku-press · Answer Key</span>
        </footer>
      </div>
    `);
  }

  return pagesHtml.join('');
}

/**
 * Render a single currently active online puzzle as a clean A4 page + compact answer key.
 */
export function renderSinglePuzzlePrintHtml(puzzleData) {
  return renderPrintPagesHtml(
    [{ index: 1, ...puzzleData }],
    {
      perPage: 1,
      pages: 1,
      title: `${puzzleData.label} Edition`,
      includeAnswers: false,
      showMeta: true,
      showSeeds: true,
    }
  );
}
