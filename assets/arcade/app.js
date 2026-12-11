import './retro-ui.js?retro-v1';
import './pointer-effects-ui.js?aquarium-v1';
import './theme-ui.js?retro-v1';
import './music-ui.js?music-friend-v1';
import './pet-ui.js?runtime-v1';
import './games.js';
import './lobby-ui.js?shelf-v1';
import {initStickerDesktop} from './sticker-desktop-ui.js?runtime-v1';
import {mountRuntimeLoader} from './runtime-loader.js?runtime-v1';

// Keep one resident music/companion/store; UI cartridges load only on their first real visit.
const loaders={
  'game:maze':()=>import('./maze-ui.js?runtime-v1'),
  'game:huarong':()=>import('./huarong-ui.js?runtime-v1'),
  'game:breakout':()=>import('./breakout-ui.js'),
  'game:mining':()=>import('./mining-ui.js'),
  'game:linkup':()=>import('./linkup-ui.js'),
  'game:coop':()=>import('./coop-ui.js'),
  'game:bubble':()=>import('./bubble-ui.js'),
  'game:brawl':()=>import('./brawl-ui.js?result-v1'),
  'game:rhythm':()=>import('./rhythm-ui.js?doodle-fix-v1'),
  'game:minesweeper':()=>import('./minesweeper-ui.js?minesweeper-v1'),
  studio:()=>import('./pixel-doodle-ui.js?runtime-v1'),
  mail:()=>import('../mailbox/ui.js?mail-feedback-v1'),
  aquarium:()=>import('../aquarium/ui.js?site-nav-v1'),
  sharing:async()=>{await import('../sharing/ui.js?sharing-community-v1');await import('../sharing/community-ui.js?noticeboard-v1');await import('../sharing/community-detail.js?noticeboard-v1');},
  journal:()=>import('./journal-ui.js?result-v1'),
};
initStickerDesktop();
mountRuntimeLoader({loaders});
const year=document.getElementById('year');if(year)year.textContent=new Date().getFullYear();
