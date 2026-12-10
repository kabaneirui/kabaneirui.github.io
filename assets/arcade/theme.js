/** Stored preference is separate from the currently resolved screen palette. */
export const THEME_LABELS = Object.freeze({ day: '白天', night: '夜晚', system: '跟随系统' });
export const THEME_COLORS = Object.freeze({ day: '#f7f6ef', night: '#18251f' });
export function validateTheme(value) {
  if (value === undefined) return 'day'; // Additive version-1 migration, never infer an old preference.
  if (typeof value !== 'string' || !Object.hasOwn(THEME_LABELS, value)) throw new Error('显示主题不正确。');
  return value;
}
export function resolveTheme(preference, systemDark = false) {
  const theme = validateTheme(preference);
  return theme === 'system' ? (systemDark ? 'night' : 'day') : theme;
}

/** Injectable media/store keeps automatic changes read-only and testable without a browser. */
export function createThemeController(store, media, render) {
  let disposed = false;
  let last = '';
  function sync() {
    if (disposed) return;
    const preference = validateTheme(store.get().settings.theme);
    const theme = resolveTheme(preference, media?.matches === true);
    const signature = `${preference}:${theme}`;
    if (signature === last) return;
    last = signature;
    render({ preference, theme, colorScheme: theme === 'night' ? 'dark' : 'light', color: THEME_COLORS[theme] });
  }
  const unsubscribe = store.subscribe(sync);
  if (media?.addEventListener) media.addEventListener('change', sync);
  else media?.addListener?.(sync);
  sync();
  return {
    setPreference(value) {
      if (disposed) return;
      const preference = validateTheme(value);
      if (preference !== validateTheme(store.get().settings.theme)) {
        store.update((save) => { save.settings.theme = preference; }, 'theme');
      }
    },
    dispose() {
      if (disposed) return;
      disposed = true;
      unsubscribe();
      if (media?.removeEventListener) media.removeEventListener('change', sync);
      else media?.removeListener?.(sync);
    },
  };
}
