import { MINE_LEVELS, formatMineTime } from './minesweeper.js';
import { rhythmPercent, RHYTHM_LEVELS } from './rhythm.js';
import { THEME_LABELS } from './theme.js';
import { formatCoopTime } from './coop.js';
import { formatLinkTime } from './linkup.js';
import { store } from './store.js';
import { GIFTS, MAX_AFFECTION, growthProgress, growthFeedback, equipGift } from './pet-growth.js';
import { initCompanion } from './pet-companion.js?runtime-v1';
import { careForPet, arrangePet, validName, FURNITURE, parseBackup, petAchievements, MAX_BACKUP_BYTES } from './save-data.js';

const $ = (id) => document.getElementById(id);
const dialog = $('save-import-dialog');
let pendingImport = null;
let lastGrowth = store.get().pet.growth;
let lastCoins = store.get().pet.coins;
let lastWins = { minesweeper: store.get().stats.minesweeperWins, maze: store.get().stats.mazeWins, huarong: store.get().stats.huarongWins, breakout: store.get().stats.breakoutWins, mining: store.get().stats.miningWins, linkup: store.get().stats.linkupWins, coop: store.get().stats.coopWins, bubble: store.get().stats.bubbleWins, brawl: store.get().stats.brawlWins, rhythm: store.get().stats.rhythmWins };
let companion = null;

// Create cards once; subsequent saves must not discard keyboard focus.
for (const [key, gift] of Object.entries(GIFTS)) {
  const card = document.createElement('article');
  card.className = 'collection-card';
  card.dataset.collection = key;
  const image = document.createElement('img');
  image.loading = 'lazy'; image.decoding = 'async';
  image.src = `/assets/arcade/pet-gifts/${key}.svg`;
  image.width = 54; image.height = 54; image.alt = '';
  const copy = document.createElement('div');
  const title = document.createElement('h4'); title.textContent = gift.name;
  const description = document.createElement('p'); description.textContent = gift.description;
  const requirement = document.createElement('small'); requirement.dataset.giftRequirement = key;
  copy.append(title, description, requirement);
  const button = document.createElement('button');
  button.type = 'button'; button.dataset.gift = key;
  button.setAttribute('aria-label', gift.name);
  card.append(image, copy, button);
  $('pet-collection').append(card);
  button.addEventListener('click', () => {
    try {
      store.update((save) => { save.pet.growth = equipGift(save.pet.growth, key); }, 'pet-collection');
      const equipped = store.get().pet.growth.equipped[gift.slot] === key;
      const message = equipped ? `${gift.name}准备好啦。${gift.slot === 'toy' ? '可以点下面的按钮陪它玩一会儿。' : '看看网页上的小兔吧！'}` : `${gift.name}先收好了，随时都能再拿出来。`;
      $('collection-message').textContent = message;
      speech(message);
    } catch (error) { $('collection-message').textContent = error.message; }
  });
}
function renderGrowth(pet) {
  const growth = pet.growth;
  const progress = growthProgress(growth);
  $('pet-affection').textContent = `${growth.xp} / ${MAX_AFFECTION}`;
  $('pet-affection-progress').value = growth.xp;
  $('pet-growth-stage').textContent = progress.stage;
  $('pet-next-gift').textContent = progress.nextGift ? `还差 ${progress.nextGift.remaining} 点，收到${progress.nextGift.name}` : growth.xp < MAX_AFFECTION ? '全部小礼物都收齐啦' : '心有默契，不用再攒进度啦';
  $('collection-count').textContent = `${progress.unlocked} / ${Object.keys(GIFTS).length} 收藏`;
  for (const [key, gift] of Object.entries(GIFTS)) {
    const unlocked = growth.xp >= gift.at;
    const equipped = growth.equipped[gift.slot] === key;
    const card = document.querySelector(`[data-collection="${key}"]`);
    card.classList.toggle('is-locked', !unlocked);
    card.classList.toggle('is-equipped', equipped);
    card.querySelector('small').textContent = unlocked ? `${gift.at} 点解锁 · 已收藏` : `${gift.at} 点解锁 · 还差 ${gift.at - growth.xp} 点`;
    const button = card.querySelector('button');
    button.disabled = !unlocked;
    button.setAttribute('aria-pressed', String(equipped));
    button.textContent = !unlocked ? '未解锁' : equipped ? '收起来' : gift.slot === 'accessory' ? '戴上' : gift.slot === 'toy' ? '摆出来' : '启用';
    button.setAttribute('aria-label', `${gift.name}，${button.textContent}`);
  }
  const toy = growth.equipped.toy;
  $('collection-play').disabled = !toy || pet.sleeping;
  $('collection-play').textContent = pet.sleeping ? '小兔睡着啦，醒来再玩' : toy ? `陪它玩${GIFTS[toy].name}` : '先摆出一件小玩具';
  $('collection-reaction').hidden = growth.equipped.reaction !== 'hearts';
}
$('collection-play').addEventListener('click', () => companion?.playGift());
$('collection-reaction').addEventListener('click', () => companion?.previewReaction());

function speech(message, pose = null) { companion?.say(message, pose); }
function backupMessage(message, error = false) {
  $('backup-message').textContent = message;
  $('backup-message').classList.toggle('is-error', error);
}
function updateSaveStatus() {
  const { storageState, dirty } = store.status();
  const save = store.get();
  const warning = $('save-warning');
  warning.hidden = storageState === 'saved';
  $('save-fresh').hidden = storageState !== 'corrupt';
  if (storageState === 'corrupt') {
    $('save-state').textContent = '发现损坏的本地存档，尚未覆盖。';
    warning.textContent = '当前先使用临时新存档。你可以导入正确的备份，或明确选择放弃旧存档。';
  } else if (storageState === 'unavailable') {
    $('save-state').textContent = '目前仅保存在内存中，请导出备份。';
    warning.textContent = '浏览器的隐私设置、存储空间或无痕模式可能阻止写入。关闭页面可能丢失当前进度。';
  } else {
    $('save-state').textContent = dirty ? '正在保存…' : `已保存在这台浏览器 · ${new Date(save.updatedAt).toLocaleTimeString('zh-CN', { hour: '2-digit', minute: '2-digit' })}`;
  }
}
function render(save) {
  const pet = save.pet;
  renderGrowth(pet);
  $('pet-profile-name').textContent = pet.name;
  if (document.activeElement !== $('pet-name-input')) $('pet-name-input').value = pet.name;
  $('pet-coins').textContent = pet.coins;
  $('pet-profile-state').textContent = pet.sleeping ? '正在安心打盹' : '今天也很自在';
  $('pet-size-select').value = save.settings.companion.size;
  $('pet-activity-select').value = save.settings.companion.activity;
  $('pet-chatter').checked = save.settings.companion.chatter;
  companion?.render(save);
  for (const key of ['fullness', 'mood', 'energy', 'cleanliness']) {
    $(`pet-${key}`).value = pet[key];
    $(`pet-${key}-value`).textContent = pet[key];
  }
  for (const [key, item] of Object.entries(FURNITURE)) {
    const owned = pet.owned.includes(key);
    const equipped = pet.equipped.includes(key);
    document.querySelector(`[data-shop-label="${key}"]`).textContent = owned ? '已经解锁 · 再摆出来不扣币' : `${item.price} 胡萝卜币`;
    document.querySelector(`[data-shop-state="${key}"]`).textContent = equipped ? '收起来' : owned ? '摆出来' : '添置';
    document.querySelector(`[data-furniture="${key}"]`).classList.toggle('is-equipped', equipped);
  }
  $('record-maze').textContent = save.stats.mazeWins;
  $('record-huarong').textContent = save.stats.huarongWins;
  $('record-breakout').textContent = save.stats.breakoutWins;
  $('record-breakout-best').textContent = save.stats.breakoutBest;
  $('record-mining').textContent = save.stats.miningWins;
  $('record-mining-best').textContent = save.stats.miningBest;
  $('record-linkup').textContent = save.stats.linkupWins;
  $('record-coop').textContent = save.stats.coopWins;
  $('record-minesweeper').textContent = save.stats.minesweeperWins;
  for (const level of Object.keys(MINE_LEVELS)) $(`minesweeper-best-${level}`).textContent = formatMineTime(save.stats.minesweeperBest[level]);
  $('record-rhythm').textContent = save.stats.rhythmWins;
  for (const level of Object.keys(RHYTHM_LEVELS)) $(`rhythm-best-${level}`).textContent = save.stats.rhythmBest[level] === null ? '—' : rhythmPercent(save.stats.rhythmBest[level]);
  $('record-brawl').textContent = save.stats.brawlWins;
  $('record-brawl-best').textContent = save.stats.brawlBest;
  $('record-brawl-combo').textContent = save.stats.brawlBestCombo;
  $('record-bubble').textContent = save.stats.bubbleWins;
  for (const level of ['meadow', 'cloud', 'stars']) $(`bubble-best-${level}`).textContent = save.stats.bubbleBest[level] ?? '—';
  for (const level of ['brook', 'workshop', 'canopy']) $(`coop-best-${level}`).textContent = formatCoopTime(save.stats.coopBest[level]);
  for (const level of ['sprout', 'patch', 'garden']) $(`linkup-best-${level}`).textContent = formatLinkTime(save.stats.linkupBest[level]);
  for (const level of ['practice', 'winding', 'classic']) $(`best-${level}`).textContent = save.stats.huarongBest[level] ?? '—';
  $('pet-achievements').replaceChildren(...petAchievements(save).map((achievement) => {
    const badge = document.createElement('span');
    badge.className = `pet-badge${achievement.unlocked ? ' is-unlocked' : ''}`;
    badge.textContent = `${achievement.unlocked ? '✓' : '○'} ${achievement.label}`;
    badge.setAttribute('aria-label', `${achievement.label}，${achievement.unlocked ? '已获得' : '未获得'}`);
    return badge;
  }));
  updateSaveStatus();
}
function care(action) {
  const before = store.get().pet.growth;
  store.update((save) => { save.pet = careForPet(save.pet, action); }, 'pet-care');
  const pet = store.get().pet;
  const messages = { pat: `${pet.name}蹭了蹭你的手。有人陪着，真好。`, feed: '咔嚓咔嚓，胡萝卜好甜。肚子和心情都饱饱的！', wash: '洗得香香的，今天是一只干净小兔。', rest: pet.sleeping ? '那我睡一小会儿。你去忙吧，不用担心我。' : '睡醒啦。今天也慢慢来，好不好？' };
  const feedback = growthFeedback(before, pet.growth);
  if (feedback) $('collection-message').textContent = feedback;
  else if (action !== 'rest' || pet.sleeping) $('collection-message').textContent = pet.growth.xp >= MAX_AFFECTION ? '已经心有默契啦。照顾照常，不必再攒进度。' : '奖励正在歇一会儿，照顾和表情照常有效。';
  speech(messages[action] + (feedback ? ` ${feedback}` : ''), { pat: 'happy', feed: 'feed', wash: 'wash', rest: pet.sleeping ? 'sleep' : 'happy' }[action]);
}
$('pet-name-form').addEventListener('submit', (event) => {
  event.preventDefault();
  const name = $('pet-name-input').value.trim();
  if (!validName(name)) { speech('小名需要是 1～12 个字，不能只填空格。'); return; }
  store.update((save) => { save.pet.name = name; }, 'pet-name');
  $('pet-name-input').value = name;
  speech(`那以后就叫我${name}啦。谢谢你给我起名字！`);
});
for (const button of document.querySelectorAll('[data-furniture]')) button.addEventListener('click', () => {
  const key = button.dataset.furniture;
  try {
    store.update((save) => { save.pet = arrangePet(save.pet, key); }, 'pet-decor');
    speech(store.get().pet.equipped.includes(key) ? `${FURNITURE[key].name}带上啦。小兔的身边又暖了一点。` : '先收起来。喜欢的话，随时再摆出来。');
  } catch (error) { speech(error.message); }
});

const tabs = ['care', 'decor', 'collection', 'save'];
function chooseTab(name, focus = false) {
  for (const key of tabs) {
    const selected = name === key;
    $(`pet-tab-${key}`).setAttribute('aria-selected', String(selected));
    $(`pet-tab-${key}`).tabIndex = selected ? 0 : -1;
    $(`pet-${key}-panel`).hidden = !selected;
  }
  if (focus) $(`pet-tab-${name}`).focus();
  if (name === 'save') updateSaveStatus();
}
for (const [index, name] of tabs.entries()) {
  $(`pet-tab-${name}`).addEventListener('click', () => chooseTab(name));
  $(`pet-tab-${name}`).addEventListener('keydown', (event) => {
    if (!['ArrowLeft', 'ArrowRight', 'Home', 'End'].includes(event.key)) return;
    event.preventDefault();
    const next = event.key === 'Home' ? 0 : event.key === 'End' ? tabs.length - 1 : (index + (event.key === 'ArrowRight' ? 1 : -1) + tabs.length) % tabs.length;
    chooseTab(tabs[next], true);
  });
}
function exportText() {
  document.dispatchEvent(new CustomEvent('arcade:before-export'));
  return store.exportText();
}
$('save-export').addEventListener('click', () => {
  const text = exportText();
  const url = URL.createObjectURL(new Blob([text], { type: 'application/json' }));
  const link = document.createElement('a');
  link.href = url;
  link.download = `march-rabbit-${new Date().toLocaleDateString('sv-SE')}.json`;
  document.body.appendChild(link);
  link.click();
  link.remove();
  setTimeout(() => URL.revokeObjectURL(url), 30000);
  backupMessage('已生成 JSON 备份。请把下载的文件保管在你找得到的地方。');
});
function prepareImport(text, source = '这份备份') {
  try {
    pendingImport = parseBackup(text);
    const imported = pendingImport;
    $('save-import-preview').replaceChildren(...[
      `兔子小名：${imported.pet.name}`,
      `胡萝卜币：${imported.pet.coins} · 迷宫通关 ${imported.stats.mazeWins} 次 · 华容道通关 ${imported.stats.huarongWins} 次`,
      `打砖块：通关 ${imported.stats.breakoutWins} 次 · 最高 ${imported.stats.breakoutBest} 分`,
      `兔子挖宝：通关 ${imported.stats.miningWins} 次 · 最高 ${imported.stats.miningBest} 分`,
      `胡萝卜连连看：通关 ${imported.stats.linkupWins} 次 · 萌芽 ${formatLinkTime(imported.stats.linkupBest.sprout)} · 小菜园 ${formatLinkTime(imported.stats.linkupBest.patch)} · 大丰收 ${formatLinkTime(imported.stats.linkupBest.garden)}`,
      `森林同行：过关 ${imported.stats.coopWins} 次 · 溪谷 ${formatCoopTime(imported.stats.coopBest.brook)} · 工坊 ${formatCoopTime(imported.stats.coopBest.workshop)} · 树屋 ${formatCoopTime(imported.stats.coopBest.canopy)}`,
      `胡萝卜扫雷：完成 ${imported.stats.minesweeperWins} 次 · ${Object.keys(MINE_LEVELS).map(level => `${MINE_LEVELS[level].name} ${formatMineTime(imported.stats.minesweeperBest[level])}`).join(" · ")}`,
      `兔兔心跳：过关 ${imported.stats.rhythmWins} 次 · 草地 ${imported.stats.rhythmBest.meadow===null?'—':rhythmPercent(imported.stats.rhythmBest.meadow)} · 月光 ${imported.stats.rhythmBest.moon===null?'—':rhythmPercent(imported.stats.rhythmBest.moon)} · 森林 ${imported.stats.rhythmBest.forest===null?'—':rhythmPercent(imported.stats.rhythmBest.forest)}`,
      `兔兔大乱斗：通关 ${imported.stats.brawlWins} 次 · 最高 ${imported.stats.brawlBest} 分 · 最佳 ${imported.stats.brawlBestCombo} 连击`,
      `兔子泡泡龙：过关 ${imported.stats.bubbleWins} 次 · 花园 ${imported.stats.bubbleBest.meadow ?? "—"} · 云朵 ${imported.stats.bubbleBest.cloud ?? "—"} · 庭院 ${imported.stats.bubbleBest.stars ?? "—"} 分`,
      `旅行手帐：${imported.journal.entries.length} 段足迹（旧足迹日期未知时保持未记录）`,
      `亲密度：${imported.pet.growth.xp} / ${MAX_AFFECTION} · 收藏 ${growthProgress(imported.pet.growth).unlocked} 件`,
      `显示主题：${THEME_LABELS[imported.settings.theme]}`,
      `保存日期：${new Date(imported.updatedAt).toLocaleString('zh-CN')}`,
    ].map((text) => { const line = document.createElement('p'); line.textContent = text; return line; }));
    $('save-dialog-title').textContent = '恢复这份存档？';
    $('save-import-confirm').textContent = '确认替换存档';
    dialog.showModal();
    backupMessage(`${source}已通过检查。确认前，当前存档不会改变。`);
  } catch (error) { pendingImport = null; backupMessage(`${error.message} 当前存档没有改变。`, true); }
}
$('save-show-json').addEventListener('click', () => { $('backup-json').value = exportText(); backupMessage('这是当前存档，可以复制保管，也可以用导出按钮下载。'); });
$('save-import-text').addEventListener('click', () => prepareImport($('backup-json').value));
$('save-import-file').addEventListener('click', () => $('save-file-input').click());
$('save-file-input').addEventListener('change', async (event) => {
  const file = event.target.files?.[0];
  event.target.value = '';
  if (!file) return;
  if (file.size > MAX_BACKUP_BYTES) { backupMessage('存档文件超过 2 MB，未导入。', true); return; }
  try { prepareImport(await file.text(), file.name); } catch { backupMessage('读取文件失败，当前存档没有改变。', true); }
});
$('save-import-cancel').addEventListener('click', () => { dialog.close(); pendingImport = null; backupMessage('已取消恢复，当前进度保持不变。'); });
dialog.addEventListener('cancel', () => { pendingImport = null; backupMessage('已取消恢复，当前进度保持不变。'); });
$('save-import-confirm').addEventListener('click', () => {
  if (!pendingImport) return;
  try {
    store.replace(pendingImport);
    pendingImport = null;
    dialog.close();
    backupMessage('存档已恢复，宠物、小游戏和个人纪录都接上了。');
    speech(`欢迎回来，${store.get().pet.name}一直都在。`);
  } catch (error) { backupMessage(error.message, true); }
});
$('save-fresh').addEventListener('click', () => {
  document.dispatchEvent(new CustomEvent('arcade:before-export'));
  pendingImport = store.get();
  $('save-dialog-title').textContent = '放弃损坏的旧存档？';
  $('save-import-preview').textContent = '这会用当前临时新存档覆盖损坏的数据。此操作不能撤销。';
  $('save-import-confirm').textContent = '确认使用新存档';
  dialog.showModal();
});
companion = initCompanion({
  onCare: care,
  onManage(name) {
    chooseTab(name, true);
    $('pet-home').scrollIntoView({ behavior: window.matchMedia('(prefers-reduced-motion: reduce)').matches ? 'instant' : 'smooth', block: 'start' });
  },
});
store.subscribe((save, event) => {
  if (['game-save', 'game-choice', 'flush'].includes(event.reason)) { $('record-breakout-best').textContent = save.stats.breakoutBest; $('record-mining-best').textContent = save.stats.miningBest; updateSaveStatus(); return; }
  render(save);
  if (event.reason === 'complete' && (save.stats.minesweeperWins > lastWins.minesweeper || save.stats.mazeWins > lastWins.maze || save.stats.huarongWins > lastWins.huarong || save.stats.breakoutWins > lastWins.breakout || save.stats.miningWins > lastWins.mining || save.stats.linkupWins > lastWins.linkup || save.stats.coopWins > lastWins.coop || save.stats.bubbleWins > lastWins.bubble || save.stats.brawlWins > lastWins.brawl || save.stats.rhythmWins > lastWins.rhythm)) {
    const reward = save.pet.coins - lastCoins;
    const feedback = growthFeedback(lastGrowth, save.pet.growth);
    if (feedback) $('collection-message').textContent = feedback;
    companion.celebrate(reward, feedback);
  }
  lastWins = { minesweeper: save.stats.minesweeperWins, maze: save.stats.mazeWins, huarong: save.stats.huarongWins, breakout: save.stats.breakoutWins, mining: save.stats.miningWins, linkup: save.stats.linkupWins, coop: save.stats.coopWins, bubble: save.stats.bubbleWins, brawl: save.stats.brawlWins, rhythm: save.stats.rhythmWins };
  lastCoins = save.pet.coins;
  lastGrowth = save.pet.growth;
  if (event.reason === 'restore') $('collection-message').textContent = '亲密度与收藏已接上，慢慢陪伴就好。';
  if (event.reason === 'restore') speech(`${save.pet.name}的桌宠和游戏进度都接上啦。`);
});
render(store.get());
if (store.get().pet.growth.xp > 0) $('collection-message').textContent = '小礼物都好好保管着，佩戴与收起会自动保存。';
companion.greet();
