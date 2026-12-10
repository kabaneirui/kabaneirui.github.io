import { store } from './store.js';
import { createThemeController, THEME_LABELS } from './theme.js';

const select = document.getElementById('theme-preference');
const icon = document.getElementById('theme-icon');
const status = document.getElementById('theme-status');
const colorMeta = document.querySelector('meta[name="theme-color"]');
let media = null;
try { media = window.matchMedia?.('(prefers-color-scheme: dark)') ?? null; } catch { /* Day is the safe system fallback. */ }
let initialized = false;
const controller = createThemeController(store, media, ({ preference, theme, colorScheme, color }) => {
  document.documentElement.dataset.theme = theme;
  document.documentElement.style.colorScheme = colorScheme;
  colorMeta?.setAttribute('content', color);
  if (select) select.value = preference;
  if (icon) icon.textContent = theme === 'night' ? '☾' : '☼';
  if (status && initialized) status.textContent = preference === 'system' ? `跟随系统，当前为${THEME_LABELS[theme]}主题。` : `已切换为${THEME_LABELS[theme]}主题。`;
  initialized = true;
});
select?.addEventListener('change', () => controller.setPreference(select.value));
