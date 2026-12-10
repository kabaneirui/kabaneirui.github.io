/* Read-only pre-paint hint. The main store later validates the ENTIRE save and is authoritative.
   Never repair or write a backup here; malformed/private storage must not block the page. */
(() => {
  let preference = 'day';
  try {
    const text = window.localStorage.getItem('march-rabbit:save:v1');
    if (text && text.length <= 2 * 1024 * 1024) {
      const save = JSON.parse(text);
      if (save?.schema === 'march-rabbit-save' && save.version === 1 && ['day', 'night', 'system'].includes(save.settings?.theme)) preference = save.settings.theme;
    }
  } catch { /* Keep the original data untouched. */ }
  let dark = false;
  try { dark = preference === 'system' && window.matchMedia?.('(prefers-color-scheme: dark)').matches === true; } catch { /* No system query support. */ }
  const theme = preference === 'night' || dark ? 'night' : 'day';
  document.documentElement.dataset.theme = theme;
  document.documentElement.style.colorScheme = theme === 'night' ? 'dark' : 'light';
  document.querySelector('meta[name="theme-color"]')?.setAttribute('content', theme === 'night' ? '#18251f' : '#f7f6ef');
})();
