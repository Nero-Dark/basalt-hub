/** Renderer-only UI theme preference.
 *
 *  Deliberately kept out of the electron settings store: the theme is a pure
 *  presentation concern, persisted in localStorage next to the rest of the
 *  renderer's ephemeral UI state (see the 'update-dismissed' key in App.tsx).
 *  Dark is the brand default — anything that is not exactly 'light' resolves
 *  to dark. */

export type Theme = 'dark' | 'light';

/** localStorage key holding the persisted theme preference. */
export const THEME_KEY = 'basalt-theme';

/** Narrow a stored value to a Theme; unknown/missing values fall back to 'dark'. */
export function resolveTheme(stored: string | null | undefined): Theme {
  return stored === 'light' ? 'light' : 'dark';
}
