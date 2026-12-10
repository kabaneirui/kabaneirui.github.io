/** Decorative CRT preference is session-only; never changes game or pet saves. */
const toggle = document.getElementById('crt-toggle');
const state = document.getElementById('crt-toggle-state');
if (toggle && state) toggle.addEventListener('click', () => {
  const enabled = toggle.getAttribute('aria-pressed') !== 'true';
  toggle.setAttribute('aria-pressed', String(enabled));
  document.documentElement.dataset.crt = enabled ? 'on' : 'off';
  state.textContent = enabled ? 'ON' : 'OFF';
});
