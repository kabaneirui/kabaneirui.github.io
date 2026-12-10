/** Collapse settings without hiding, moving or recreating a live platform iframe. */
export function createMusicPanelController({panel, toggle, close, focus = () => {}, onLayout = () => {}}) {
  let expanded = !panel.hidden, mounted = false;
  function render() {
    panel.hidden = !expanded && !mounted;
    panel.setAttribute('data-collapsed', String(!expanded));
    toggle.setAttribute('aria-expanded', String(expanded));
    toggle.setAttribute('aria-label', expanded ? '收起背景音乐设置（音乐继续播放）' : '展开背景音乐设置');
    onLayout();
  }
  function setExpanded(value, {restoreFocus = false} = {}) {
    expanded = Boolean(value); render();
    if (expanded) focus();
    else if (restoreFocus) toggle.focus({preventScroll:true});
  }
  toggle.addEventListener('click', () => setExpanded(!expanded));
  close.addEventListener('click', () => setExpanded(false, {restoreFocus:true}));
  render();
  return {setExpanded, sync(state) { mounted = state.mode === 'embed' && state.mounted === true; render(); }, get:() => ({expanded, mounted})};
}
