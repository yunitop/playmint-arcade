// WordMint Daily — daily five-letter word puzzle + unlimited practice mode.
import {
  initCore, t, onLangChange, sfx, shareResult, siteUrl, formatNumber,
  storeGet, storeSet, toast, recordPlay, prefersReducedMotion,
} from '../core.js';
import {
  MAX_GUESSES, WORD_LENGTH, utcDateString, dayNumber, dailyAnswer, randomAnswer,
  isValidWord, evaluateGuess, keyboardState, shareText, msUntilNextUtcMidnight,
  formatCountdown, normalizeGuess,
} from '../logic/wordmint.js';

initCore();

const boardEl = document.getElementById('word-board');
const keyboardEl = document.getElementById('word-keyboard');
const tabDaily = document.getElementById('word-tab-daily');
const tabPractice = document.getElementById('word-tab-practice');
const titleEl = document.getElementById('word-title');
const countdownEl = document.getElementById('word-countdown');
const resultEl = document.getElementById('word-result');
const resultTitleEl = document.getElementById('word-result-title');
const answerLineEl = document.getElementById('word-answer-line');
const shareBtn = document.getElementById('word-share-btn');
const nextBtn = document.getElementById('word-next-btn');
const nextDailyEl = document.getElementById('word-next-daily');
const nextCountdownEl = document.getElementById('word-next-countdown');
const wsPlayed = document.getElementById('ws-played');
const wsWin = document.getElementById('ws-win');
const wsStreak = document.getElementById('ws-streak');
const wsMax = document.getElementById('ws-max');

const KEY_ROWS = ['qwertyuiop', 'asdfghjkl', 'zxcvbnm'];
const DEFAULT_STATS = { played: 0, wins: 0, streak: 0, maxStreak: 0, lastDaily: '', lastWon: false };

let mode = 'daily'; // 'daily' | 'practice'
let answer = '';
let guesses = [];
let current = '';
let status = 'playing'; // 'playing' | 'won' | 'lost'
let busy = false;
let dayNum = 1;
let dailyDate = utcDateString();

const cellEls = [];
const keyEls = new Map();

/* ------------------------------- DOM build ------------------------------- */

function buildBoard() {
  boardEl.innerHTML = '';
  cellEls.length = 0;
  for (let r = 0; r < MAX_GUESSES; r++) {
    const row = document.createElement('div');
    row.className = 'word-row';
    row.setAttribute('role', 'row');
    row.dataset.row = String(r);
    const cells = [];
    for (let c = 0; c < WORD_LENGTH; c++) {
      const cell = document.createElement('div');
      cell.className = 'word-cell';
      cell.setAttribute('role', 'gridcell');
      cell.dataset.col = String(c);
      row.appendChild(cell);
      cells.push(cell);
    }
    boardEl.appendChild(row);
    cellEls.push(cells);
  }
}

function makeKey(key, label, extraClass = '', i18nKey = null) {
  const btn = document.createElement('button');
  btn.type = 'button';
  btn.className = `key${extraClass ? ` ${extraClass}` : ''}`;
  btn.dataset.key = key;
  if (i18nKey) {
    const span = document.createElement('span');
    span.dataset.i18n = i18nKey;
    span.textContent = label;
    btn.appendChild(span);
  } else {
    btn.textContent = label;
  }
  btn.addEventListener('click', () => onKey(key));
  keyEls.set(key, btn);
  return btn;
}

function buildKeyboard() {
  keyboardEl.innerHTML = '';
  keyEls.clear();
  KEY_ROWS.forEach((letters, idx) => {
    const row = document.createElement('div');
    row.className = 'key-row';
    if (idx === 2) row.appendChild(makeKey('enter', t('word.enter'), 'wide', 'word.enter'));
    for (const ch of letters) row.appendChild(makeKey(ch, ch));
    if (idx === 2) row.appendChild(makeKey('del', t('word.del'), 'wide', 'word.del'));
    keyboardEl.appendChild(row);
  });
}

/* ------------------------------- rendering ------------------------------- */

function renderBoard() {
  for (let r = 0; r < MAX_GUESSES; r++) {
    const guess = guesses[r];
    const letters = guess || (r === guesses.length && status === 'playing' ? current : '');
    const pattern = guess ? evaluateGuess(guess, answer) : null;
    for (let c = 0; c < WORD_LENGTH; c++) {
      const cell = cellEls[r][c];
      const ch = letters[c] || '';
      cell.textContent = ch ? ch.toUpperCase() : '';
      cell.classList.remove('flip', 'is-correct', 'is-present', 'is-absent');
      cell.style.removeProperty('--flip-delay');
      if (guess) {
        cell.classList.remove('is-filled');
        cell.classList.add(`is-${pattern[c]}`);
      } else {
        cell.classList.toggle('is-filled', !!ch);
        delete cell.dataset.status;
      }
    }
  }
}

function renderCurrentRow() {
  const r = guesses.length;
  if (r >= MAX_GUESSES || !cellEls[r]) return;
  for (let c = 0; c < WORD_LENGTH; c++) {
    const cell = cellEls[r][c];
    const ch = current[c] || '';
    cell.textContent = ch ? ch.toUpperCase() : '';
    cell.classList.toggle('is-filled', !!ch);
  }
}

function updateKeyboard() {
  const map = keyboardState(guesses, answer);
  for (const [key, el] of keyEls.entries()) {
    if (key.length !== 1) continue;
    el.classList.remove('is-correct', 'is-present', 'is-absent');
    if (map[key]) el.classList.add(`is-${map[key]}`);
  }
}

function shakeRow(r) {
  const row = boardEl.children[r];
  if (!row) return;
  row.classList.remove('shake');
  void row.offsetWidth;
  row.classList.add('shake');
  setTimeout(() => row.classList.remove('shake'), 420);
}

/* --------------------------------- stats --------------------------------- */

function yesterdayUtc() {
  const now = new Date();
  return utcDateString(new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() - 1)));
}

function getStats() {
  return { ...DEFAULT_STATS, ...(storeGet('wordmint:stats', {}) || {}) };
}

function activeStreak(s) {
  if (!s.lastDaily) return 0;
  if (s.lastDaily === utcDateString() || s.lastDaily === yesterdayUtc()) return s.streak || 0;
  return 0;
}

function recordDailyResult(won) {
  const s = getStats();
  if (s.lastDaily === dailyDate) return s;
  s.played += 1;
  if (won) {
    s.wins += 1;
    s.streak = s.lastDaily === yesterdayUtc() ? (s.streak || 0) + 1 : 1;
    s.maxStreak = Math.max(s.maxStreak || 0, s.streak);
  } else {
    s.streak = 0;
  }
  s.lastDaily = dailyDate;
  s.lastWon = !!won;
  storeSet('wordmint:stats', s);
  return s;
}

function updateStatsUi() {
  const s = getStats();
  wsPlayed.textContent = formatNumber(s.played || 0);
  wsWin.textContent = `${s.played ? Math.round(((s.wins || 0) / s.played) * 100) : 0}%`;
  wsStreak.textContent = formatNumber(activeStreak(s));
  wsMax.textContent = formatNumber(s.maxStreak || 0);
}

/* --------------------------------- modes --------------------------------- */

function loadDaily() {
  dailyDate = utcDateString();
  dayNum = dayNumber(dailyDate);
  answer = dailyAnswer(dailyDate);
  const saved = storeGet(`wordmint:daily:${dailyDate}`, null);
  guesses = saved && Array.isArray(saved.guesses)
    ? saved.guesses.map((g) => normalizeGuess(g)).filter((g) => g.length === WORD_LENGTH).slice(0, MAX_GUESSES)
    : [];
  current = '';
  busy = false;
  if (guesses.includes(answer)) status = 'won';
  else if (guesses.length >= MAX_GUESSES) status = 'lost';
  else status = 'playing';
  if (saved && saved.status === 'lost' && guesses.length >= MAX_GUESSES) status = 'lost';
}

function saveDaily() {
  storeSet(`wordmint:daily:${dailyDate}`, { guesses: [...guesses], status });
}

function startPractice() {
  mode = 'practice';
  answer = randomAnswer(Math.random, dailyAnswer(utcDateString()));
  guesses = [];
  current = '';
  status = 'playing';
  busy = false;
}

function updateTabs() {
  const isDaily = mode === 'daily';
  tabDaily.classList.toggle('is-active', isDaily);
  tabPractice.classList.toggle('is-active', !isDaily);
  tabDaily.setAttribute('aria-pressed', String(isDaily));
  tabPractice.setAttribute('aria-pressed', String(!isDaily));
  tabDaily.setAttribute('aria-selected', String(isDaily));
  tabPractice.setAttribute('aria-selected', String(!isDaily));
}

function updateMeta() {
  if (mode === 'daily') {
    titleEl.textContent = t('word.day', { n: dayNum });
    countdownEl.hidden = false;
  } else {
    titleEl.textContent = t('word.practiceName');
    countdownEl.hidden = true;
  }
}

function refreshAll() {
  updateTabs();
  updateMeta();
  renderBoard();
  updateKeyboard();
  if (status === 'playing') {
    resultEl.hidden = true;
  } else {
    showResult();
  }
}

function switchMode(next) {
  if (next === mode) return;
  mode = next;
  if (mode === 'daily') loadDaily();
  else startPractice();
  refreshAll();
  sfx.play('click');
}

/* --------------------------------- result -------------------------------- */

function showResult() {
  const won = status === 'won';
  resultEl.hidden = false;
  resultTitleEl.textContent = won ? t(`word.win${guesses.length}`) : t('word.lost');

  const full = t('word.wordWas', { word: '§WORD§' });
  const parts = full.split('§WORD§');
  answerLineEl.textContent = '';
  answerLineEl.append(document.createTextNode(parts[0] || ''));
  const strong = document.createElement('strong');
  strong.textContent = answer.toUpperCase();
  answerLineEl.appendChild(strong);
  if (parts[1]) answerLineEl.append(document.createTextNode(parts[1]));

  nextBtn.hidden = mode !== 'practice';
  nextDailyEl.hidden = mode !== 'daily';
  updateStatsUi();
}

/* --------------------------------- input --------------------------------- */

function addLetter(ch) {
  if (busy || status !== 'playing') return;
  const letter = String(ch || '').toLowerCase();
  if (!/^[a-z]$/.test(letter) || current.length >= WORD_LENGTH) return;
  current += letter;
  renderCurrentRow();
  sfx.play('click');
}

function removeLetter() {
  if (busy || status !== 'playing' || current.length === 0) return;
  current = current.slice(0, -1);
  renderCurrentRow();
}

function submitGuess() {
  if (busy || status !== 'playing') return;
  if (current.length < WORD_LENGTH) {
    shakeRow(guesses.length);
    toast(t('word.notEnough'));
    sfx.play('error');
    return;
  }
  const guess = current;
  if (!isValidWord(guess)) {
    shakeRow(guesses.length);
    toast(t('word.notInList'));
    sfx.play('error');
    return;
  }

  current = '';
  const rowIndex = guesses.length;
  guesses.push(guess);
  const pattern = evaluateGuess(guess, answer);
  const won = guess === answer;
  const lost = !won && guesses.length >= MAX_GUESSES;
  busy = true;

  for (let c = 0; c < WORD_LENGTH; c++) {
    const cell = cellEls[rowIndex][c];
    cell.textContent = guess[c].toUpperCase();
    cell.classList.remove('is-filled', 'is-correct', 'is-present', 'is-absent', 'flip');
    cell.style.setProperty('--flip-delay', `${c * 90}ms`);
    void cell.offsetWidth;
    cell.classList.add('flip', `is-${pattern[c]}`);
    cell.dataset.status = pattern[c];
  }

  const totalMs = prefersReducedMotion() ? 0 : 90 * WORD_LENGTH + 300;
  setTimeout(() => {
    for (let c = 0; c < WORD_LENGTH; c++) {
      const cell = cellEls[rowIndex][c];
      cell.classList.remove('flip');
      cell.style.removeProperty('--flip-delay');
    }
    updateKeyboard();
    busy = false;
    if (won || lost) {
      status = won ? 'won' : 'lost';
      if (mode === 'daily') {
        saveDaily();
        recordDailyResult(won);
      }
      recordPlay('wordmint');
      showResult();
      sfx.play(won ? 'win' : 'lose');
      // scroll the result into view on small screens
      if (resultEl.scrollIntoView) {
        resultEl.scrollIntoView({ behavior: prefersReducedMotion() ? 'auto' : 'smooth', block: 'nearest' });
      }
    } else if (mode === 'daily') {
      saveDaily();
    }
  }, totalMs);
}

function onKey(key) {
  if (key === 'enter') submitGuess();
  else if (key === 'del') removeLetter();
  else addLetter(key);
}

function isTypingTarget(target) {
  if (!target) return false;
  const tag = target.tagName;
  return tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || target.isContentEditable;
}

window.addEventListener('keydown', (evt) => {
  if (evt.metaKey || evt.ctrlKey || evt.altKey) return;
  if (isTypingTarget(evt.target)) return;
  if (evt.key === 'Enter') {
    evt.preventDefault();
    submitGuess();
  } else if (evt.key === 'Backspace') {
    evt.preventDefault();
    removeLetter();
  } else if (/^[a-zA-Z]$/.test(evt.key)) {
    addLetter(evt.key);
  }
});

tabDaily.addEventListener('click', () => switchMode('daily'));
tabPractice.addEventListener('click', () => switchMode('practice'));

nextBtn.addEventListener('click', () => {
  if (mode !== 'practice') return;
  startPractice();
  refreshAll();
  sfx.play('click');
});

shareBtn.addEventListener('click', () => {
  if (status === 'playing') return;
  const text = shareText({
    day: dayNum,
    guesses,
    answer,
    won: status === 'won',
    mode,
    url: siteUrl('/games/wordmint'),
  });
  shareResult(text, t('word.shareCopied'));
});

/* ------------------------------- countdown ------------------------------- */

function tick() {
  const now = new Date();
  const text = formatCountdown(msUntilNextUtcMidnight(now));
  if (!countdownEl.hidden) countdownEl.textContent = text;
  if (!nextDailyEl.hidden) nextCountdownEl.textContent = text;

  const today = utcDateString(now);
  if (mode === 'daily' && today !== dailyDate) {
    loadDaily();
    refreshAll();
  }
}
setInterval(tick, 1000);

onLangChange(() => {
  updateMeta();
  updateStatsUi();
  if (status !== 'playing') showResult();
});
document.addEventListener('playmint:lang', () => {
  updateMeta();
  updateStatsUi();
  if (status !== 'playing') showResult();
});

/* ---------------------------------- boot --------------------------------- */

buildBoard();
buildKeyboard();
loadDaily();
refreshAll();
tick();

// Small debug/QA hook used by the automated end-to-end verification.
window.__playmintWord = {
  getState: () => ({
    mode,
    answer,
    guesses: [...guesses],
    current,
    status,
    dayNum,
    busy,
  }),
  addLetter,
  removeLetter,
  submit: submitGuess,
  setMode: switchMode,
};
