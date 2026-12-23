/**
 * Build-time flag for the Soccer-only production release on Cloudflare Pages
 * (`VITE_SOCCER_ONLY=true`). Default builds (GitHub Pages / local dev) keep all 3 arenas.
 */
export const IS_SOCCER_ONLY = import.meta.env.VITE_SOCCER_ONLY === 'true';
