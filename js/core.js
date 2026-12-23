// PlayMint shared client core: prefs (theme / language / sound), i18n binding,
// Web Audio sound effects, localStorage helpers, ads mount and clipboard share.
import { LANGS, DEFAULT_LANG, isLang, translate } from './i18n.js';

const PREFS_KEY = 'pm:prefs';
const STATS_KEY = 'pm:stats';

const DEFAULT_PREFS = { theme: 'system', lang: DEFAULT_LANG, sound: false };

function safeParse(raw) {
  try {
    return JSON.parse(raw);
  } catch {
    return null;
  }
}

function loadPrefs() {
  let stored = null;
  try {
    stored = safeParse(localStorage.getItem(PREFS_KEY));
  } catch {
    stored = null;
  }
  const prefs = { ...DEFAULT_PREFS, ...(stored || {}) };
  if (!isLang(prefs.lang)) prefs.lang = DEFAULT_LANG;
  if (!['light', 'dark', 'system'].includes(prefs.theme)) prefs.theme = 'system';
  prefs.sound = !!prefs.sound;
  return prefs;
}

let prefs = typeof window !== 'undefined' ? loadPrefs() : { ...DEFAULT_PREFS };
const langListeners = new Set();

function savePrefs() {
  try {
    localStorage.setItem(PREFS_KEY, JSON.stringify(prefs));
  } catch {
    /* storage unavailable (private mode) — keep in-memory prefs */
  }
}

/* ---------------------------------- i18n --------------------------------- */

export function t(key, vars) {
  return translate(prefs.lang, key, vars);
}

export function getLang() {
  return prefs.lang;
}

export function setLang(code) {
  if (!isLang(code) || code === prefs.lang) return;
  prefs.lang = code;
  savePrefs();
  document.documentElement.lang = code;
  applyI18n(document);
  const select = document.getElementById('lang-select');
  if (select && select.value !== code) select.value = code;
  for (const fn of langListeners) {
    try {
      fn(code);
    } catch (err) {
      console.error(err);
    }
  }
  document.dispatchEvent(new CustomEvent('playmint:lang', { detail: { lang: code } }));
}

export function onLangChange(fn) {
  langListeners.add(fn);
  return () => langListeners.delete(fn);
}

/** Bind every [data-i18n] element under root to the current language. */
export function applyI18n(root = document) {
  root.querySelectorAll('[data-i18n]').forEach((el) => {
    el.textContent = t(el.dataset.i18n);
  });
  root.querySelectorAll('[data-i18n-aria]').forEach((el) => {
    el.setAttribute('aria-label', t(el.dataset.i18nAria));
  });
  root.querySelectorAll('[data-i18n-title]').forEach((el) => {
    el.setAttribute('title', t(el.dataset.i18nTitle));
  });
  root.querySelectorAll('[data-i18n-placeholder]').forEach((el) => {
    el.setAttribute('placeholder', t(el.dataset.i18nPlaceholder));
  });
}

/* --------------------------------- theme --------------------------------- */

const darkQuery = typeof window !== 'undefined' && window.matchMedia
  ? window.matchMedia('(prefers-color-scheme: dark)')
  : null;

export function resolvedTheme() {
  if (prefs.theme === 'dark') return 'dark';
  if (prefs.theme === 'light') return 'light';
  return darkQuery && darkQuery.matches ? 'dark' : 'light';
}

export function applyTheme() {
  const theme = resolvedTheme();
  document.documentElement.dataset.theme = theme;
  const meta = document.querySelector('meta[name="theme-color"]');
  if (meta) meta.setAttribute('content', theme === 'dark' ? '#0b1320' : '#f4f7f3');
  const btn = document.getElementById('theme-btn');
  if (btn) btn.setAttribute('aria-pressed', theme === 'dark' ? 'true' : 'false');
  document.dispatchEvent(new CustomEvent('playmint:theme', { detail: { theme } }));
}

export function toggleTheme() {
  prefs.theme = resolvedTheme() === 'dark' ? 'light' : 'dark';
  savePrefs();
  applyTheme();
  sfx.play('click');
}

/* --------------------------------- sound --------------------------------- */

class Sfx {
  constructor() {
    this.enabled = prefs.sound;
    this.ctx = null;
  }

  setEnabled(on) {
    this.enabled = !!on;
    prefs.sound = this.enabled;
    savePrefs();
    if (this.enabled) this.unlock();
  }

  unlock() {
    try {
      if (!this.ctx) {
        const AC = window.AudioContext || window.webkitAudioContext;
        if (!AC) return null;
        this.ctx = new AC();
      }
      if (this.ctx.state === 'suspended') this.ctx.resume();
    } catch {
      this.ctx = null;
    }
    return this.ctx;
  }

  tone({ freq = 440, freqEnd = null, dur = 0.08, type = 'sine', vol = 0.09, delay = 0 }) {
    if (!this.enabled) return;
    const ctx = this.unlock();
    if (!ctx) return;
    const now = ctx.currentTime + delay;
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(freq, now);
    if (freqEnd) osc.frequency.exponentialRampToValueAtTime(Math.max(30, freqEnd), now + dur);
    gain.gain.setValueAtTime(0.0001, now);
    gain.gain.exponentialRampToValueAtTime(vol, now + 0.008);
    gain.gain.exponentialRampToValueAtTime(0.0001, now + dur);
    osc.connect(gain).connect(ctx.destination);
    osc.start(now);
    osc.stop(now + dur + 0.02);
  }

  play(name, opts = {}) {
    if (!this.enabled) return;
    switch (name) {
      case 'click':
        this.tone({ freq: 560, freqEnd: 680, dur: 0.05, type: 'triangle' });
        break;
      case 'hit': {
        const step = Math.min(opts.combo || 1, 12);
        this.tone({ freq: 330 + step * 22, freqEnd: 520 + step * 26, dur: 0.07, type: 'triangle', vol: 0.1 });
        break;
      }
      case 'smash':
        this.tone({ freq: 240, freqEnd: 900, dur: 0.16, type: 'sawtooth', vol: 0.1 });
        this.tone({ freq: 900, freqEnd: 420, dur: 0.12, type: 'triangle', vol: 0.07, delay: 0.02 });
        break;
      case 'wall':
        this.tone({ freq: 240, dur: 0.035, type: 'sine', vol: 0.05 });
        break;
      case 'miss':
        this.tone({ freq: 220, freqEnd: 90, dur: 0.28, type: 'sawtooth', vol: 0.08 });
        break;
      case 'merge': {
        const step = Math.min(opts.step || 1, 10);
        this.tone({ freq: 300 + step * 48, freqEnd: 420 + step * 60, dur: 0.09, type: 'sine', vol: 0.08 });
        break;
      }
      case 'spawn':
        this.tone({ freq: 520, dur: 0.03, type: 'sine', vol: 0.04 });
        break;
      case 'flip':
        this.tone({ freq: 620, freqEnd: 700, dur: 0.05, type: 'triangle', vol: 0.06 });
        break;
      case 'match':
        this.tone({ freq: 660, dur: 0.09, type: 'sine', vol: 0.08 });
        this.tone({ freq: 990, dur: 0.12, type: 'sine', vol: 0.08, delay: 0.08 });
        break;
      case 'error':
        this.tone({ freq: 170, freqEnd: 130, dur: 0.12, type: 'square', vol: 0.05 });
        break;
      case 'tick':
        this.tone({ freq: 880, dur: 0.03, type: 'sine', vol: 0.05 });
        break;
      case 'go':
        this.tone({ freq: 520, freqEnd: 1040, dur: 0.22, type: 'triangle', vol: 0.09 });
        break;
      case 'win':
        [523, 659, 784, 1047].forEach((f, i) => this.tone({ freq: f, dur: 0.14, type: 'triangle', vol: 0.08, delay: i * 0.09 }));
        break;
      case 'lose':
        [392, 330, 262].forEach((f, i) => this.tone({ freq: f, dur: 0.18, type: 'sine', vol: 0.07, delay: i * 0.13 }));
        break;
      case 'bmMove':
        this.tone({ freq: 260, dur: 0.03, type: 'square', vol: 0.025 });
        break;
      case 'bmRotate':
        this.tone({ freq: 420, freqEnd: 520, dur: 0.05, type: 'triangle', vol: 0.05 });
        break;
      case 'bmHold':
        this.tone({ freq: 480, freqEnd: 640, dur: 0.06, type: 'sine', vol: 0.05 });
        break;
      case 'bmDrop':
        this.tone({ freq: 210, freqEnd: 90, dur: 0.08, type: 'triangle', vol: 0.09 });
        break;
      case 'bmLock':
        this.tone({ freq: 150, dur: 0.05, type: 'sine', vol: 0.06 });
        break;
      case 'bmClear': {
        const lines = Math.min(opts.lines || 1, 3);
        [523, 659, 784].slice(0, lines + 1).forEach((f, i) =>
          this.tone({ freq: f, dur: 0.09, type: 'triangle', vol: 0.08, delay: i * 0.05 })
        );
        break;
      }
      case 'bmQuad':
        [523, 659, 784, 1047, 1319].forEach((f, i) =>
          this.tone({ freq: f, dur: 0.12, type: 'triangle', vol: 0.09, delay: i * 0.05 })
        );
        this.tone({ freq: 1047, freqEnd: 1568, dur: 0.22, type: 'sawtooth', vol: 0.05, delay: 0.26 });
        break;
      case 'bmLevelUp':
        this.tone({ freq: 660, freqEnd: 990, dur: 0.16, type: 'sine', vol: 0.07 });
        break;
      case 'bmGameOver':
        [440, 370, 294, 220].forEach((f, i) => this.tone({ freq: f, dur: 0.2, type: 'sine', vol: 0.07, delay: i * 0.14 }));
        break;
      default:
        break;
    }
  }
}

export const sfx = new Sfx();

function updateSoundButton() {
  const btn = document.getElementById('sound-btn');
  if (!btn) return;
  btn.setAttribute('aria-pressed', prefs.sound ? 'true' : 'false');
  btn.classList.toggle('is-on', prefs.sound);
}

export function setSound(on) {
  sfx.setEnabled(on);
  updateSoundButton();
  if (on) sfx.play('click');
}

export function toggleSound() {
  setSound(!prefs.sound);
}

/* ------------------------------- storage -------------------------------- */

export function storeGet(key, fallback = null) {
  try {
    const raw = localStorage.getItem(`pm:${key}`);
    if (raw == null) return fallback;
    const val = safeParse(raw);
    return val == null ? fallback : val;
  } catch {
    return fallback;
  }
}

export function storeSet(key, value) {
  try {
    localStorage.setItem(`pm:${key}`, JSON.stringify(value));
    return true;
  } catch {
    return false;
  }
}

export function getStats() {
  return { totalPlays: 0, plays: {}, ...(storeGet('stats', {}) || {}) };
}

/** Count one finished (or started) play of a game. */
export function recordPlay(gameId) {
  const stats = getStats();
  stats.totalPlays = (stats.totalPlays || 0) + 1;
  stats.plays = stats.plays || {};
  stats.plays[gameId] = (stats.plays[gameId] || 0) + 1;
  stats.lastPlayed = gameId;
  storeSet('stats', stats);
  return stats;
}

/** High score per game: number for rally60/merge, object for holomatch. */
export function getBest(gameId, fallback = null) {
  return storeGet(`best:${gameId}`, fallback);
}

export function setBest(gameId, value) {
  storeSet(`best:${gameId}`, value);
  return value;
}

/* --------------------------------- share --------------------------------- */

export async function copyText(text) {
  try {
    if (navigator.clipboard && window.isSecureContext) {
      await navigator.clipboard.writeText(text);
      return true;
    }
  } catch {
    /* fall through to legacy copy */
  }
  try {
    const area = document.createElement('textarea');
    area.value = text;
    area.setAttribute('readonly', '');
    area.style.position = 'fixed';
    area.style.top = '-1000px';
    area.style.opacity = '0';
    document.body.appendChild(area);
    area.select();
    area.setSelectionRange(0, text.length);
    const ok = document.execCommand('copy');
    area.remove();
    return ok;
  } catch {
    return false;
  }
}

let toastTimer = null;
export function toast(message, ms = 2400) {
  const el = document.getElementById('toast');
  if (!el) return;
  el.textContent = message;
  el.classList.add('is-visible');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => el.classList.remove('is-visible'), ms);
}

/** One-click result share: copies the text to the clipboard and confirms with a toast. */
export async function shareResult(text, okMessage) {
  const ok = await copyText(text);
  toast(ok ? okMessage || t('share.copied') : t('share.failed'), 2600);
  return ok;
}

export function siteUrl(path = '') {
  const base = (window.PLAYMINT_CONFIG && window.PLAYMINT_CONFIG.siteUrl) || window.location.origin;
  return `${String(base).replace(/\/$/, '')}${path}`;
}

export function formatNumber(n) {
  try {
    return Number(n).toLocaleString(prefs.lang === 'en' ? 'en-US' : prefs.lang);
  } catch {
    return String(n);
  }
}

/* ---------------------------------- ads ---------------------------------- */

function loadAdsenseScript(client) {
  if (document.querySelector('script[data-playmint-adsense]')) return;
  const script = document.createElement('script');
  script.async = true;
  script.dataset.playmintAdsense = '1';
  script.crossOrigin = 'anonymous';
  script.src = `https://pagead2.googlesyndication.com/pagead/js/adsbygoogle.js?client=${encodeURIComponent(client)}`;
  document.head.appendChild(script);
}

/**
 * Paint every .ad-slot under root. When config.js has adsense.enabled + client + slot id,
 * a real AdSense unit is rendered; otherwise a subtle placeholder marks the reserved space.
 * Slots always live outside the gameplay area.
 */
export function mountAds(root = document) {
  const ads = (window.PLAYMINT_CONFIG && window.PLAYMINT_CONFIG.adsense) || {};
  root.querySelectorAll('.ad-slot:not([data-ad-mounted])').forEach((el) => {
    el.dataset.adMounted = '1';
    el.innerHTML = '';
    const tag = document.createElement('span');
    tag.className = 'ad-tag';
    tag.dataset.i18n = 'ad.label';
    tag.textContent = t('ad.label');
    el.appendChild(tag);

    const key = el.dataset.slot || 'default';
    const slotId = ads.slots ? ads.slots[key] : '';
    if (ads.enabled && ads.client && slotId) {
      loadAdsenseScript(ads.client);
      el.classList.add('is-live');
      const ins = document.createElement('ins');
      ins.className = 'adsbygoogle';
      ins.style.display = 'block';
      ins.dataset.adClient = ads.client;
      ins.dataset.adSlot = slotId;
      ins.dataset.adFormat = 'auto';
      ins.dataset.fullWidthResponsive = 'true';
      el.appendChild(ins);
      try {
        (window.adsbygoogle = window.adsbygoogle || []).push({});
      } catch (err) {
        console.warn('AdSense push failed', err);
      }
    } else {
      el.classList.add('is-placeholder');
      const text = document.createElement('span');
      text.className = 'ad-placeholder-text';
      text.dataset.i18n = 'ad.placeholder';
      text.textContent = t('ad.placeholder');
      el.appendChild(text);
    }
  });
}

/* ---------------------------------- init --------------------------------- */

export function initCore() {
  document.documentElement.lang = prefs.lang;
  applyTheme();
  applyI18n(document);

  const langSelect = document.getElementById('lang-select');
  if (langSelect) {
    langSelect.innerHTML = '';
    for (const { code, label } of LANGS) {
      const opt = document.createElement('option');
      opt.value = code;
      opt.textContent = label;
      langSelect.appendChild(opt);
    }
    langSelect.value = prefs.lang;
    langSelect.addEventListener('change', () => {
      setLang(langSelect.value);
      langSelect.blur();
    });
  }

  const themeBtn = document.getElementById('theme-btn');
  if (themeBtn) themeBtn.addEventListener('click', toggleTheme);

  const soundBtn = document.getElementById('sound-btn');
  if (soundBtn) {
    updateSoundButton();
    soundBtn.addEventListener('click', toggleSound);
  }

  if (darkQuery) {
    const onChange = () => {
      if (prefs.theme === 'system') applyTheme();
    };
    if (darkQuery.addEventListener) darkQuery.addEventListener('change', onChange);
    else if (darkQuery.addListener) darkQuery.addListener(onChange);
  }

  // Unlock audio on the first gesture so later SFX can play instantly.
  const unlock = () => {
    if (prefs.sound) sfx.unlock();
    window.removeEventListener('pointerdown', unlock);
    window.removeEventListener('keydown', unlock);
  };
  window.addEventListener('pointerdown', unlock, { passive: true });
  window.addEventListener('keydown', unlock);

  mountAds(document);
}

export function prefersReducedMotion() {
  return !!(window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches);
}
