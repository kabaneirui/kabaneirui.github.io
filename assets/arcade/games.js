import { store } from './store.js';
const choices = { maze: document.getElementById('choose-maze'), huarong: document.getElementById('choose-huarong'), breakout: document.getElementById('choose-breakout'), mining: document.getElementById('choose-mining'), linkup: document.getElementById('choose-linkup'), coop: document.getElementById('choose-coop') };
const panels = { maze: document.getElementById('maze-game'), huarong: document.getElementById('huarong-game'), breakout: document.getElementById('breakout-game'), mining: document.getElementById('mining-game'), linkup: document.getElementById('linkup-game'), coop: document.getElementById('coop-game') };
const descriptions = {
  coop: { title: '两只小兔，一起走出森林', scribble: '你守机关，我去开门', items: [['一人一只，也能轮流控制', '月兔用 A / D 移动、W 跳跃；星兔用 ← / →、↑。<br>S / ↓ 可以穿过木平台降落，触屏有两套按钮。'], ['颜色不同，路线也不同', '蓝色月光池只对月兔安全，橙色星光池只对星兔安全。<br>跳过不适合自己的池子，收集各自颜色的星星。'], ['你踩机关，我去开门', '踏板要踩住，拉杆踩到就会永久开门。<br>收齐四颗星，两只兔子同时到各自出口才算过关。']] },
  linkup: { title: '两块小图案，一条相遇的线', scribble: '把小菜园里的快乐连起来', items: [['一样的图案，点两下', '连接两个相同图案，最多转两次弯。<br>不能穿过别的图案，可以绕到棋盘外圈。'], ['卡住也没关系', '提示帮你找一对，洗牌让图案换位置。<br>全部免费；没有可连的一对时会自动重排。'], ['没有倒计时的小菜园', '萌芽、小菜园、大丰收，选一块慢慢收。<br>离开就暂停，下次接着连，只和自己比用时。']] },
  mining: { title: '一只小兔，一片藏宝地', scribble: '地下也藏着一点小确幸', items: [['看准方向，放下钩爪', '虚线是钩爪朝向，白圈标出会抓到的宝物。<br>点画布、按空格或 ↓，钩爪就会出发。'], ['宝石轻，石头有点重', '胡萝卜、宝石、宝箱和福袋都能挖。<br>越重拉得越慢，收回宝物才计分。'], ['三片藏宝地，慢慢挖', '每关 60 秒，达到目标分数就过关。<br>随时暂停，下次接着挖，不补算离线时间。']] },
  breakout: { title: '一个小球，一点手感', scribble: '接住小球，也接住一点快乐', items: [['左右移动，接住它', '鼠标、手指、方向键都能控制挡板。<br>点发球，让小球去碰一碰砖块。'], ['三关，不用一口气玩完', '砖块上的小点，是还需要击中的次数。<br>离开游戏会暂停，回来后手动继续。'], ['只和自己的纪录比一比', '打掉砖块加分，清空三关算通关。<br>没有在线排行，最高分存在你的浏览器里。']] },
  maze: { title: '一只兔子，一点小挑战', scribble: '给兔子找一条回家的路', items: [['地图由你决定', '点点格子、画几堵墙。<br>想复杂一点，还是留条近路？'], ['换个方式找路', '看兔子自己走，或者接过方向键。<br>胡萝卜就在那头，慢慢来。'], ['再来一局也行', '每张新地图，都有一条通路。<br>没有排行榜，只有你的节奏。']] },
  huarong: { title: '十块棋子，一条解围的路', scribble: '给曹操腾一条出路', items: [['选一块，挪一挪', '拖动棋子，或选中后按方向键。<br>只能上下左右，每移一格记一步。'], ['曹操要去哪里？', '把最大的曹操棋子移到下方正中。<br>不能旋转，也不能跨过其他棋子。'], ['卡住了，慢慢想', '悔一步、看看提示，或换个布局。<br>从入门试起，再挑战横刀立马。']] },
};
let active = 'maze';
function choose(game, persist = true) {
  if (game === active) return;
  active = game;
  for (const [name, button] of Object.entries(choices)) {
    const chosen = name === game;
    button.classList.toggle('is-active', chosen);
    button.setAttribute('aria-pressed', String(chosen));
    panels[name].hidden = !chosen;
  }
  const copy = descriptions[game];
  document.getElementById('how-title').textContent = copy.title;
  document.querySelector('.scribble span').textContent = copy.scribble;
  document.querySelectorAll('.how-item').forEach((item, i) => {
    item.querySelector('h3').textContent = copy.items[i][0];
    item.querySelector('p').innerHTML = copy.items[i][1];
  });
  if (persist) store.update((save) => { save.settings.activeGame = game; }, 'game-choice');
  document.dispatchEvent(new CustomEvent('arcade:game-change', { detail: { game } }));
}
for (const [game, button] of Object.entries(choices)) button.addEventListener('click', () => choose(game));

store.subscribe((save, event) => { if (event.reason === 'restore') choose(save.settings.activeGame, false); });
choose(store.get().settings.activeGame, false);
