import { store } from './store.js';
const choices = { minesweeper: document.getElementById('choose-minesweeper'), maze: document.getElementById('choose-maze'), huarong: document.getElementById('choose-huarong'), breakout: document.getElementById('choose-breakout'), mining: document.getElementById('choose-mining'), linkup: document.getElementById('choose-linkup'), coop: document.getElementById('choose-coop'), bubble: document.getElementById('choose-bubble'), brawl: document.getElementById('choose-brawl'), rhythm: document.getElementById('choose-rhythm') };
const panels = { minesweeper: document.getElementById('minesweeper-game'), maze: document.getElementById('maze-game'), huarong: document.getElementById('huarong-game'), breakout: document.getElementById('breakout-game'), mining: document.getElementById('mining-game'), linkup: document.getElementById('linkup-game'), coop: document.getElementById('coop-game'), bubble: document.getElementById('bubble-game'), brawl: document.getElementById('brawl-game'), rhythm: document.getElementById('rhythm-game') };
const descriptions = {
  minesweeper: { title: '一格线索，一点小推理', scribble: '小菜园的地洞，藏在数字旁边', items: [['第一下，安心翻开', '首点和周围八格不会有地洞，空白会自动展开。<br>数字表示周围八格里藏了几个地洞。'], ['插一根胡萝卜，记住地洞', '右键插旗；手机用「翻开 / 插旗」切换。<br>方向键选格，F 插旗；空格或 Enter 使用当前模式。'], ['数字满足，再点一下', '周围旗数等于数字时，再点数字可翻开其余邻格。<br>旗插错仍会踩洞；失败不扣币，不需要标出所有地洞。']] },
  rhythm: { title: '一颗心跳，只要一键', scribble: '数到第七拍，陪小兔轻轻心动', items: [['听六声，第七拍按空格', '前六拍是提示，目标在第七拍。<br>空格开始、击打和重玩；长按不算连打。'], ['提示藏起来，节拍没有停', '月光关有空拍，森林关分段变速。<br>先用辅助小灯熟悉，再试试只靠耳朵。'], ['歇一下，从这一小节重来', '离开或暂停会安静下来，回来有三拍预备。<br>之前的小节保留，不补算离线时间。']] },
  brawl: { title: '小拳套，大大的快乐', scribble: '今天去森林里，闹一点无伤大雅的小热闹', items: [['先移动，再找准一拳', '方向键 / WASD 在小路上上下左右移动。<br>J 轻拳、K 重拳，面对同一条路上的对手才打得到。'], ['轻轻两拳，接一个重拳', '轻拳可以连续三段；两拳后接重拳，变成更远的击飞收尾。<br>L 闪避、空格跳跃，看到对手蓄力就换一条路。'], ['纸箱里，也有小惊喜', '打碎纸箱，靠近后 E 捡起胡萝卜抱枕，再按 E 投出去。<br>清场后走到右边进入下一段；体力耗尽免费重试本段。']] },
  bubble: { title: '一串小泡泡，一点小巧思', scribble: '借一点反弹，把快乐轻轻放下', items: [['慢慢瞄准，发射一颗', '鼠标点画面，手机拖动后松手。<br>方向键瞄准，空格发射；虚线会显示墙壁反弹与落点。'], ['同色三颗，一起消除', '至少三颗同色相连就消除，每颗 10 分。<br>失去顶部支撑的泡泡会掉落，每颗 20 分。'], ['下一颗先看看，不急着出发', 'X 免费换球，U 免费悔上一球。<br>没有倒计时或生命数；离开会暂停，回来手动继续。']] },
  coop: { title: '两只小兔，一起走出森林', scribble: '你守机关，我去开门', items: [['一人一只，也能轮流控制', '月兔用 A / D 移动、W 跳跃；星兔用 ← / →、↑。<br>S / ↓ 可以穿过木平台降落，触屏有两套按钮。'], ['颜色不同，路线也不同', '蓝色月光池只对月兔安全，橙色星光池只对星兔安全。<br>跳过不适合自己的池子，收集各自颜色的星星。'], ['你踩机关，我去开门', '踏板要踩住，拉杆踩到就会永久开门。<br>收齐四颗星，两只兔子同时到各自出口才算过关。']] },
  linkup: { title: '两块小图案，一条相遇的线', scribble: '把小菜园里的快乐连起来', items: [['一样的图案，点两下', '连接两个相同图案，最多转两次弯。<br>不能穿过别的图案，可以绕到棋盘外圈。'], ['卡住也没关系', '提示帮你找一对，洗牌让图案换位置。<br>全部免费；没有可连的一对时会自动重排。'], ['没有倒计时的小菜园', '萌芽、小菜园、大丰收，选一块慢慢收。<br>离开就暂停，下次接着连，只和自己比用时。']] },
  mining: { title: '一只小兔，一片藏宝地', scribble: '地下也藏着一点小确幸', items: [['看准方向，放下钩爪', '虚线是钩爪朝向，白圈标出会抓到的宝物。<br>点画布、按空格或 ↓，钩爪就会出发。'], ['宝石轻，石头有点重', '胡萝卜、宝石、宝箱和福袋都能挖。<br>越重拉得越慢，收回宝物才计分。'], ['三片藏宝地，慢慢挖', '每关 60 秒，达到目标分数就过关。<br>随时暂停，下次接着挖，不补算离线时间。']] },
  breakout: { title: '一个小球，一点手感', scribble: '接住小球，也接住一点快乐', items: [['左右移动，接住它', '鼠标、手指、方向键都能控制挡板。<br>点发球，让小球去碰一碰砖块。'], ['三关，不用一口气玩完', '砖块上的小点，是还需要击中的次数。<br>离开游戏会暂停，回来后手动继续。'], ['只和自己的纪录比一比', '打掉砖块加分，清空三关算通关。<br>没有在线排行，最高分存在你的浏览器里。']] },
  maze: { title: '一只兔子，一点小挑战', scribble: '给兔子找一条回家的路', items: [['地图由你决定', '点点格子、画几堵墙。<br>想复杂一点，还是留条近路？'], ['换个方式找路', '看兔子自己走，或者接过方向键。<br>胡萝卜就在那头，慢慢来。'], ['再来一局也行', '每张新地图，都有一条通路。<br>没有排行榜，只有你的节奏。']] },
  huarong: { title: '十块棋子，一条解围的路', scribble: '给曹操腾一条出路', items: [['选一块，挪一挪', '拖动棋子，或选中后按方向键。<br>只能上下左右，每移一格记一步。'], ['曹操要去哪里？', '把最大的曹操棋子移到下方正中。<br>不能旋转，也不能跨过其他棋子。'], ['卡住了，慢慢想', '悔一步、看看提示，或换个布局。<br>从入门试起，再挑战横刀立马。']] },
};
let active = store.get().settings.activeGame;
let lobby = true;
const hero = document.querySelector('.hero');
const player = document.getElementById('arcade-player');
const lobbyPanel = document.getElementById('arcade-lobby');
const howTo = document.querySelector('.how-to');
function display() {
  hero.classList.toggle('is-lobby', lobby);
  hero.setAttribute('aria-labelledby', lobby ? 'lobby-title' : 'hero-title');
  player.hidden = lobby; lobbyPanel.hidden = !lobby; howTo.hidden = lobby;
  for (const [name, button] of Object.entries(choices)) {
    const chosen = name === active;
    button.classList.toggle('is-active', chosen);
    button.setAttribute('aria-pressed', String(chosen));
    panels[name].hidden = lobby || !chosen;
  }
  const copy = descriptions[active];
  document.getElementById('how-title').textContent = copy.title;
  document.querySelector('.scribble span').textContent = copy.scribble;
  document.querySelectorAll('.how-item').forEach((item, i) => {
    item.querySelector('h3').textContent = copy.items[i][0];
    item.querySelector('p').innerHTML = copy.items[i][1];
  });
  document.getElementById('player-title').textContent = choices[active].textContent.replace(/一起收个小菜园/, '').trim();
}
function notify() { document.dispatchEvent(new CustomEvent('arcade:game-change', { detail: { game: active, view: lobby ? 'lobby' : 'game' } })); }
export function openGame(game, focus = true) {
  if (!Object.hasOwn(choices, game)) return;
  const changed = active !== game;
  active = game; lobby = false; display();
  if (changed) store.update(save => { save.settings.activeGame = game; }, 'game-choice');
  notify();
  document.dispatchEvent(new CustomEvent('arcade:game-open', { detail: { game } }));
  if (focus) {
    player.scrollIntoView({ block: 'start', behavior: 'instant' });
    const title = panels[game].querySelector('h2'); title.tabIndex = -1; title.focus({ preventScroll: true });
  }
}
export function showLobby(focus = true) {
  lobby = true; hero.classList.remove('player-wide');
  document.getElementById('player-focus').setAttribute('aria-pressed', 'false');
  document.getElementById('player-focus').textContent = '专注模式 ↗';
  display(); notify();
  // Capture the newly paused game before painting its "continue" card.
  document.dispatchEvent(new CustomEvent('arcade:before-export')); store.flush();
  if (focus) {
    lobbyPanel.scrollIntoView({ block: 'start', behavior: 'instant' });
    // A filtered-out card cannot take focus: keep the return action in the visible shelf.
    const destination = [document.getElementById(`lobby-open-${active}`), document.getElementById('lobby-search'), document.getElementById('lobby-random')].find(node => node?.getClientRects().length);
    destination?.focus({ preventScroll: true });
  }
}
for (const [game, button] of Object.entries(choices)) button.addEventListener('click', () => openGame(game));
document.getElementById('arcade-back').addEventListener('click', () => showLobby());
document.querySelectorAll('a[href="#arcade"]').forEach(link => link.addEventListener('click', () => showLobby(false)));
document.getElementById('player-focus').addEventListener('click', () => {
  const wide = !hero.classList.contains('player-wide'); hero.classList.toggle('player-wide', wide);
  document.getElementById('player-focus').setAttribute('aria-pressed', String(wide));
  document.getElementById('player-focus').textContent = wide ? '收回专注模式 ↙' : '专注模式 ↗';
});
store.subscribe((save, event) => { if (event.reason === 'restore') { active = save.settings.activeGame; display(); notify(); } });
display();
