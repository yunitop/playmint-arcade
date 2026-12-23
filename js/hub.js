// PlayMint hub page: live stats and per-game best lines from localStorage.
import { initCore, t, onLangChange, getStats, getBest, formatNumber, storeGet } from './core.js';
import { utcDateString, dayNumber } from './logic/wordmint.js';
import { formatTime } from './logic/holomatch.js';

initCore();

function yesterdayUtc() {
  const now = new Date();
  return utcDateString(new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() - 1)));
}

function activeWordStreak() {
  const s = storeGet('wordmint:stats', null) || {};
  const today = utcDateString();
  if (!s.lastDaily) return 0;
  if (s.lastDaily === today || s.lastDaily === yesterdayUtc()) return s.streak || 0;
  return 0;
}

function render() {
  const stats = getStats();
  const playsEl = document.getElementById('stat-plays');
  if (playsEl) {
    playsEl.textContent = formatNumber(stats.totalPlays || 0);
  }

  const streakEl = document.getElementById('stat-streak');
  if (streakEl) {
    streakEl.textContent = `${activeWordStreak()} 🔥`;
  }

  const rallyEl = document.getElementById('stat-rally');
  if (rallyEl) {
    const best = Number(getBest('rally60', 0)) || 0;
    rallyEl.textContent = `${formatNumber(best)} ${t('common.points')}`;
  }

  document.querySelectorAll('[data-best]').forEach((el) => {
    const game = el.dataset.best;
    if (game === 'rally60' || game === 'merge' || game === 'blockmint') {
      const best = Number(getBest(game, 0)) || 0;
      el.textContent = best > 0 ? t('card.bestScore', { v: formatNumber(best) }) : t('common.notPlayed');
    } else if (game === 'holomatch') {
      const best = getBest('holomatch', null);
      if (best && best.moves) {
        el.textContent = t('card.bestHolo', {
          moves: best.moves,
          time: formatTime(best.timeMs || 0),
        });
      } else {
        el.textContent = t('common.notPlayed');
      }
    } else if (game === 'wordmint') {
      const day = dayNumber(utcDateString());
      const streak = activeWordStreak();
      el.textContent = streak > 0
        ? t('card.wordStreak', { day, streak })
        : t('card.wordMeta', { day });
    }
  });
}

render();
onLangChange(render);
document.addEventListener('playmint:lang', render);
