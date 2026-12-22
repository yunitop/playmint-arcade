/*
 * PlayMint site configuration.
 * Everything a non-developer needs to touch lives in this one file.
 *
 * AdSense (do this after the site is approved):
 *   1. Set adsense.enabled = true
 *   2. Paste the numeric ad-unit IDs for each placement into adsense.slots
 *      (AdSense dashboard → Ads → By ad unit → create unit → copy data-ad-slot value).
 *   3. Keep ads.txt in the site root (already contains the account publisher ID).
 * Until enabled, every .ad-slot shows a subtle "reserved ad space" placeholder.
 * Ad slots live only outside the play area (header, page bottom, game-over card).
 */
window.PLAYMINT_CONFIG = {
  siteName: 'PlayMint',
  siteUrl: 'https://playmint-arcade.vercel.app',
  adsense: {
    enabled: false,
    client: 'ca-pub-8178038610908076', // Google AdSense publisher ID (account-wide)
    slots: {
      top: '',       // leaderboard under the header
      bottom: '',    // banner above the footer
      gameover: '',  // small card inside the game-over panel
    },
  },
};
