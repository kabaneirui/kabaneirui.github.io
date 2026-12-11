import { store } from './store.js';
import { GAME_IDS, gameCard, continueGame, randomGame } from './arcade-catalog.js';
import { openGame } from './games.js';
import { mountArcadeShelf } from './shelf-ui.js?shelf-v1';
const $ = id => document.getElementById(id);
const cards = GAME_IDS.map(game => ({ game, element: document.querySelector(`[data-lobby-game="${game}"]`) }));
let continuing = null, signature = '';
const shelf = mountArcadeShelf($('lobby-browser'), { openGame, getSave: () => store.get() });
function render(save) {
  const model = GAME_IDS.map(game => gameCard(save, game));
  const nextSignature = JSON.stringify([save.settings.activeGame, model]);
  if (signature === nextSignature) return; signature = nextSignature;
  shelf?.refresh(save);
  for (const { game, element } of cards) {
    const card = model.find(item => item.game === game), button = $(`lobby-open-${game}`);
    element.querySelector('[data-card-progress]').textContent = card.progress;
    element.querySelector('[data-card-record]').textContent = card.record;
    element.querySelector('[data-card-badge]').hidden = card.wins === 0;
    element.classList.toggle('has-progress', card.continuing);
    button.replaceChildren(document.createTextNode(`${card.action} `));
    const arrow = document.createElement('span'); arrow.textContent = '↗'; arrow.setAttribute('aria-hidden', 'true'); button.append(arrow);
    button.setAttribute('aria-label', `${card.name}，${card.action}，${card.progress}`);
  }
  continuing = continueGame(save);
  $('lobby-continue').hidden = !continuing;
  if (continuing) {
    $('lobby-continue-title').textContent = continuing.name;
    $('lobby-continue-progress').textContent = continuing.progress;
    $('lobby-continue-button').setAttribute('aria-label', `继续上次的${continuing.name}，${continuing.progress}`);
  }
}
for (const { game } of cards) $(`lobby-open-${game}`).addEventListener('click', () => openGame(game));
$('lobby-continue-button').addEventListener('click', () => { if (continuing) openGame(continuing.game); });
$('lobby-random').addEventListener('click', () => {
  const game = shelf ? shelf.pick() : randomGame();
  if (!game) { $('lobby-status').textContent = '还没有匹配的街机。先清除筛选，再挑一台吧。'; return; }
  $('lobby-status').textContent = `这次挑中了${gameCard(store.get(), game).name}。原来的进度都保留着，准备好再开始。`; openGame(game);
});
store.subscribe(render); render(store.get());
