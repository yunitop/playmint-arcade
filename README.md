# 🎮 PlayMint — One-Minute Browser Games

**Live:** https://playmint-arcade.vercel.app/
**Repo:** https://github.com/yunitop/playmint-arcade

PlayMint is a tiny arcade of five free, bite-sized browser games. 100% static HTML/CSS/JS — **no build step, no framework, zero serverless functions** (so it costs $0 and uses 0 Fluid CPU on Vercel Hobby).

| # | Game | Folder | What it is |
|---|------|--------|------------|
| 01 | **Rally 60** | `/games/rally60` | 60-second arcade tennis — canvas physics, combos, smashes, 3-step ball speed-up |
| 02 | **Merge Pulse** | `/games/merge-pulse` | 4×4 mini 2048 with smooth tile slide animations and one Undo per game |
| 03 | **WordMint Daily** | `/games/wordmint` | Daily five-letter word puzzle (UTC date seed) + unlimited practice + emoji grid share |
| 04 | **Holo Match** | `/games/holo-match` | 4×4 holographic memory card match — fewest moves & fastest time records |
| 05 | **BlockMint** | `/games/blockmint` | Classic falling-block puzzle — 10×20 board, 7-bag, SRS wall kicks, Hold, Next-3, ghost piece, combos & QUADs |

## Feature checklist

- **Light / dark theme** — one-tap toggle, remembers choice, respects `prefers-color-scheme` by default (no flash on load: inline pre-paint script).
- **5 languages** — English (default), 한국어, 日本語, 繁體中文, Tiếng Việt via the header selector. Every visible string lives in `js/i18n.js`.
- **Mobile + desktop controls** — pointer/touch and keyboard (arrow keys, WASD, Enter, Backspace, P pause, Z undo). BlockMint adds a thumb-sized touch pad, canvas swipe/tap gestures, Hold, ghost piece and Next-3 preview.
- **Sound effects** — generated live with the Web Audio API (0 KB of audio files). Off by default; toggle in header.
- **localStorage only** — best scores, stats, daily progress, settings: nothing leaves the browser.
- **One-click result sharing** — copies a localized text/emoji grid + game link to the clipboard (Rally 60, Merge Pulse, WordMint, Holo Match, BlockMint).
- **Non-intrusive ad slots** — header, page bottom, and inside the game-over card. They never cover the play area. Placeholders are shown until AdSense is switched on in `config.js`.
- **SEO & social** — per-page titles/descriptions, canonical URLs, Open Graph + Twitter card, `og-image.png`, `sitemap.xml`, `robots.txt`, JSON-LD, PWA manifest + PNG icons.
- **Legal pages** — `/privacy`, `/terms` (5 languages), plus `ads.txt` with the account publisher ID.

## Project structure

```
playmint-arcade/
├── index.html                  # Hub: hero, stats, 5 game cards, why/FAQ/about, ad slots
├── games/
│   ├── rally60.html
│   ├── merge-pulse.html
│   ├── wordmint.html
│   ├── holo-match.html
│   └── blockmint.html
├── privacy.html · terms.html
├── styles.css                  # Full design system (light + dark), responsive
├── config.js                   # siteUrl + AdSense switches (the only file to edit)
├── js/
│   ├── core.js                 # prefs, theme, i18n binding, Web Audio SFX, storage, ads, share
│   ├── i18n.js                 # en · ko · ja · zh-TW · vi dictionaries
│   ├── hub.js · static-page.js
│   ├── games/                  # rally60.js · merge-pulse.js · wordmint.js · holo-match.js · blockmint.js
│   └── logic/                  # pure, DOM-free game logic (unit tested)
│       ├── rally.js
│       ├── merge.js
│       ├── holomatch.js
│       ├── blockmint.js        # 7-bag, SRS rotation + wall kicks, line clear, score/combo
│       ├── wordmint.js
│       └── words.js            # 2,302 curated answers + ~14.9k accepted guesses
├── tests/                      # node:test unit tests (77 tests)
├── ads.txt · robots.txt · sitemap.xml · site.webmanifest
├── og-image.png · icon-192.png · icon-512.png · apple-touch-icon.png · favicon.svg
├── vercel.json                 # cleanUrls, security headers, cache headers
├── POKISUBMISSION.md           # Guide for Poki / CrazyGames portals
└── package.json                # "type": "module" (no dependencies)
```

## Local development

```bash
# ES modules need an HTTP server (opening index.html via file:// will not work)
python3 -m http.server 4173
# → http://localhost:4173/index.html   (python server has no clean-URL rewrite;
#   use /games/rally60.html etc. locally. On Vercel, cleanUrls serves /games/rally60.)
```

## Tests

```bash
node --test tests/
```

77 unit tests cover:

- **WordMint** — UTC date string, launch day numbering (2026-12-22 = Daily #1), deterministic daily seed, duplicate-letter scoring (greens first, counts for answer and guess), keyboard state merge, share grid format, countdown helpers.
- **BlockMint** — 7-bag randomizer (every 7 dealt pieces = one bag), SRS rotation states and wall kicks (T, I, floor kick, blocked 1-wide well), movement/collision, soft/hard drop points, ghost piece, line clear (single/triple/non-adjacent), scoring (single→QUAD × level, combo, back-to-back ×1.5), level-up & gravity curve, hold slot, game over (blocked spawn + stacking simulation).
- **Merge Pulse** — slide/merge rules, no double-merge per move (`[4,4,8] → [8,8]`), all four directions, no-op detection, random tile spawn, `canMove` / `hasWon` / `maxTile`, a 400-step randomized game simulation.
- **Holo Match** — 16-card deck = 8 pairs, deterministic Fisher–Yates shuffle, pair checks, flip reducer (first / match / mismatch / locked / ignored), mismatch resolution, completion in exactly 8 moves, star rating, time format.
- **Rally 60** — serve, wall bounces, misses, hit window, return angle from racket offset, smash threshold and bonus, speed cap, combo multiplier cap, racket clamping, timer, ball-approach detector.
- **i18n** — every language has exactly the same keys as English, no empty strings, placeholders (`{score}` …) match.

### QA hooks (automated E2E)

Each game exposes a tiny debug object used by the end-to-end verification script (`window.__playmintRally`, `__playmintMerge`, `__playmintWord`, `__playmintHolo`, `__playmintBlock`). They only read state / drive deterministic setups — they hold no secrets (the daily answer is already part of the client bundle).

## Monetization setup (Google AdSense)

1. After the site is approved, open `config.js`:

   ```js
   adsense: {
     enabled: true,
     client: 'ca-pub-8178038610908076',
     slots: { top: '1234567890', bottom: '0987654321', gameover: '1122334455' },
   }
   ```

2. `js/core.js` then loads the AdSense script once and renders a responsive `<ins class="adsbygoogle">` unit in every `.ad-slot` (header, page bottom, game-over card). Until `enabled` is `true`, subtle dashed placeholders are shown instead.
3. `ads.txt` already contains `google.com, pub-8178038610908076, DIRECT, f08c47fec0942fa0`.
4. Ad slots are placed **outside** the gameplay area by design.

## Adding a language

1. Add the code + label to `LANGS` in `js/i18n.js`.
2. Copy the `en` object, translate the values, and export it in `MESSAGES`.
3. Run `node --test tests/` — the parity test will tell you if a key or placeholder is missing.

## Notes & credits

- Word lists were generated from public five-letter word lists (tabatkins/wordle-list allowed guesses, cfreshman Wordle answer list) and filtered for a family-friendly arcade. The app ships its own single-file copy in `js/logic/words.js`; no runtime network request is made for words.
- Fonts: Space Grotesk + Inter via Google Fonts (falls back to system fonts offline; self-host or drop the `<link>` for portal builds).
- All code, artwork and game concepts are original to PlayMint.
