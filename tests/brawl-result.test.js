import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { createBrawl, startBrawl, retryBrawl, brawlAction, stepBrawl, validateBrawl } from '../assets/arcade/brawl.js';
import { createBrawlPractice, createBrawlSession, enterBrawlPractice, leaveBrawlPractice } from '../assets/arcade/brawl-practice.js';
import { brawlResult, settleBrawl } from '../assets/arcade/brawl-result.js';
import { createSave, parseBackup } from '../assets/arcade/save-data.js';
import { createStore } from '../assets/arcade/store.js';
import { journalLocation, JOURNAL_DEFINITIONS } from '../assets/arcade/journal.js';
const read = path => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8');
// Real inputs only: run the route once, then reuse its strictly validated completed snapshot.
function route() {
  let state = startBrawl(createBrawl('result-input-route'));
  for (let tick = 0; tick < 5000 && state.phase !== 'won'; tick++) {
    if (state.phase === 'ready') state = startBrawl(state);
    if (state.phase === 'resting') state = startBrawl(retryBrawl(state));
    const p = state.player, foe = state.enemies.filter(e => e.hp > 0).sort((a,b) => Math.hypot(a.x-p.x,a.y-p.y)-Math.hypot(b.x-p.x,b.y-p.y))[0], input = {};
    if (foe) {
      const dx=foe.x-p.x,dy=foe.y-p.y;
      if (Math.abs(dy)>8) input[dy>0?'down':'up']=true;
      if (Math.abs(dx)>48||Math.sign(dx)!==p.face) input[dx>0?'right':'left']=true;
      if (Math.abs(dx)<70&&Math.abs(dy)<25) state=brawlAction(state,'heavy',input);
      if (foe.action&&p.z===0) state=brawlAction(state,'jump',input);
    } else input.right=true;
    state=stepBrawl(state,input,50).state;
  }
  assert.equal(state.phase,'won'); return validateBrawl(state);
}
const won=route();
function savedStore() {
  let text=null;
  return createStore({getItem:()=>text,setItem:(key,value)=>{text=value;}},1000);
}
function complete(store,state=won) {
  let receipt;
  store.update(save=>{save.games.brawl=state;receipt=settleBrawl(save,state);},'complete');
  return receipt;
}

test('real route yields a receipt with first reward and new records compared before the update',()=>{
  const save=createSave(1000),receipt=settleBrawl(save,won),view=brawlResult(won,save.stats,receipt);
  assert.equal(won.score,760);assert.ok(receipt.newHighScore);assert.ok(receipt.newBestCombo);
  assert.equal(receipt.firstReward,true);assert.equal(receipt.coinsAdded,6);assert.equal(receipt.xpAdded,8);
  assert.equal(save.stats.brawlWins,1);assert.equal(view.score,won.score);assert.equal(view.bestCombo,won.bestCombo);assert.equal(view.retries,won.retries);assert.ok(view.fresh);
  assert.match(view.rewardText,/胡萝卜币 \+6 · 亲密度 \+8/);assert.ok(Object.isFrozen(receipt));
});
test('later runs update count but equal records are not new and rewards are not repeated',()=>{
  const save=createSave(1000);settleBrawl(save,won);const pet=structuredClone(save.pet);
  const next={...won,roundId:'result-repeat'},receipt=settleBrawl(save,next),view=brawlResult(next,save.stats,receipt);
  assert.equal(save.stats.brawlWins,2);assert.deepEqual(save.pet,pet);assert.equal(receipt.firstReward,false);assert.equal(receipt.coinsAdded,0);assert.equal(receipt.xpAdded,0);
  assert.equal(view.newHighScore,false);assert.equal(view.newBestCombo,false);assert.match(view.rewardText,/本次不重复增加/);
});
test('same round can be settled repeatedly without counts, coins, xp or new receipts',()=>{
  const save=createSave(1000),receipt=settleBrawl(save,won),before=structuredClone(save);
  for(let i=0;i<30;i++)assert.equal(settleBrawl(save,won),null);
  assert.deepEqual(save,before);assert.equal(brawlResult(won,save.stats,receipt).fresh,true);
});
test('new score and new combo are independent, with strict greater-than comparisons',()=>{
  for(const [score,combo,newScore,newCombo] of [[900,1,false,true],[700,99,true,false],[won.score,won.bestCombo,false,false]]){
    const save=createSave(1000);save.stats.brawlBest=score;save.stats.brawlBestCombo=combo;
    const receipt=settleBrawl(save,won);assert.equal(receipt.newHighScore,newScore);assert.equal(receipt.newBestCombo,newCombo);
  }
});
test('first reward text reports the actual affection gain when capped at 100',()=>{
  const save=createSave(1000);save.pet.growth.xp=97;const receipt=settleBrawl(save,won),view=brawlResult(won,save.stats,receipt);
  assert.equal(receipt.xpAdded,3);assert.equal(save.pet.growth.xp,100);assert.match(view.rewardText,/亲密度 \+3（已到上限 100）/);assert.doesNotMatch(view.rewardText,/亲密度 \+8/);
});
test('full affection still receives the first coins without claiming another +8',()=>{
  const save=createSave(1000);save.pet.growth.xp=100;const receipt=settleBrawl(save,won);
  assert.equal(receipt.coinsAdded,6);assert.equal(receipt.xpAdded,0);assert.match(brawlResult(won,save.stats,receipt).rewardText,/亲密度已满/);
});
test('coin limit also uses the actual gain instead of an invented +6',()=>{
  const save=createSave(1000);save.pet.coins=999998;const receipt=settleBrawl(save,won);
  assert.equal(receipt.coinsAdded,2);assert.match(brawlResult(won,save.stats,receipt).rewardText,/胡萝卜币 \+2/);
});
test('older separate affection reward is not claimed twice by the receipt',()=>{
  const save=createSave(1000);save.pet.growth.rewardedPuzzles=['brawl:forest'];const receipt=settleBrawl(save,won);
  assert.equal(receipt.xpAdded,0);assert.match(brawlResult(won,save.stats,receipt).rewardText,/亲密度奖励已领取/);
});
test('restored completed snapshots show the score without asserting fresh records or granting anything',()=>{
  const store=savedStore();complete(store);const save=parseBackup(store.exportText()),before=structuredClone(save),view=brawlResult(save.games.brawl,save.stats);
  assert.ok(view);assert.equal(view.fresh,false);assert.equal(view.newHighScore,false);assert.equal(view.newBestCombo,false);assert.match(view.rewardText,/不会重复发奖/);assert.deepEqual(save,before);store.dispose();
});
test('unrewarded imported wins remain read-only and do not invent historical journal entries',()=>{
  const save=createSave(1000);save.games.brawl=won;const backup=parseBackup(JSON.stringify(save)),before=structuredClone(backup);
  const view=brawlResult(backup.games.brawl,backup.stats);assert.match(view.rewardText,/不会补发奖励/);assert.deepEqual(backup,before);assert.equal(backup.journal.entries.some(e=>e.id==='win:brawl'),false);
});
test('a receipt from another round, score, combo or retry count cannot decorate a restored result',()=>{
  const save=createSave(1000),receipt=settleBrawl(save,won);
  for(const patch of [{roundId:'other'},{score:won.score+10},{bestCombo:won.bestCombo+1},{retries:won.retries+1}]){
    const view=brawlResult({...won,...patch},save.stats,receipt);assert.equal(view.fresh,false);assert.equal(view.newHighScore,false);assert.equal(view.newBestCombo,false);
  }
});
test('every non-won phase and every practice state has no result or settlement',()=>{
  const save=createSave(1000),before=structuredClone(save);
  for(const state of [null,undefined,createBrawl(),...['ready','playing','paused','resting'].map(phase=>({...won,phase})),createBrawlPractice(),{...won,mode:'practice'},{...won,mode:'adventure'}]){
    assert.equal(brawlResult(state,save.stats),null);assert.equal(settleBrawl(save,state),null);
  }
  assert.deepEqual(save,before);
});
test('a won formal adventure can be banked during practice and return to the same receipt',()=>{
  const save=createSave(1000),receipt=settleBrawl(save,won),session=enterBrawlPractice(createBrawlSession(won,true));
  assert.equal(brawlResult(session.state,save.stats,receipt),null);const back=leaveBrawlPractice(session);
  assert.deepEqual(back.state,won);assert.equal(brawlResult(back.state,save.stats,receipt).fresh,true);
});
test('receipt and views add no save fields; restore and export retain the version-1 schema',()=>{
  const store=savedStore(),receipt=complete(store),save=store.get();brawlResult(won,save.stats,receipt);
  assert.deepEqual(Object.keys(save).sort(),Object.keys(createSave(1000)).sort());assert.deepEqual(Object.keys(save.games.brawl),Object.keys(won));
  const text=store.exportText();assert.doesNotMatch(text,/resultReceipt|newHighScore|coinsAdded|result-input-receipt/);assert.equal(parseBackup(text).version,1);store.dispose();
});
test('first win creates one existing milestone, later runs never create a victory log',()=>{
  const store=savedStore();complete(store);const first=store.get().journal;
  assert.equal(first.entries.filter(e=>e.id==='win:brawl').length,1);
  for(let i=0;i<5;i++)complete(store,{...won,roundId:`result-later-${i}`});
  assert.deepEqual(store.get().journal,first);store.dispose();
});
test('result rendering leaves unrelated games, settings, pet care and journal untouched',()=>{
  const save=createSave(1000),receipt=settleBrawl(save,won),before=structuredClone(save),state=structuredClone(won);
  for(let i=0;i<100;i++)brawlResult(won,save.stats,receipt);assert.deepEqual(save,before);assert.deepEqual(won,state);
});
test('failure to write storage retains valid in-memory scores for backup',()=>{
  const store=createStore({getItem:()=>null,setItem:()=>{throw Error('disk');}},1000),receipt=complete(store);store.flush();
  assert.equal(store.status().storageState,'unavailable');assert.equal(brawlResult(won,store.get().stats,receipt).score,760);assert.equal(parseBackup(store.exportText()).stats.brawlWins,1);store.dispose();
});
test('journal location reaches an old milestone on the right filtered page without mutation',()=>{
  const ids=Object.keys(JOURNAL_DEFINITIONS).filter(id=>JOURNAL_DEFINITIONS[id].category==='game'&&id!=='win:brawl');
  const journal={entries:[{id:'win:brawl',at:1},...ids.slice(0,10).map((id,i)=>({id,at:i+2}))]},before=structuredClone(journal);
  assert.deepEqual(journalLocation(journal,'win:brawl'),{category:'game',page:2,id:'win:brawl'});
  assert.deepEqual(journal,before);assert.equal(journalLocation(journal,'win:missing'),null);
});
test('undated migrated milestones are navigable, invalid page sizes are rejected',()=>{
  assert.deepEqual(journalLocation({entries:[{id:'win:brawl',at:null}]},'win:brawl',1),{category:'game',page:0,id:'win:brawl'});
  for(const size of [0,-1,1.5,Infinity])assert.throws(()=>journalLocation({entries:[]},'win:brawl',size));
});
test('result markup is a focusable full-height region with large actions and no modal or extra reward hooks',()=>{
  const html=read('index.html'),css=read('assets/arcade/brawl.css'),ui=read('assets/arcade/brawl-ui.js');
  for(const id of ['brawl-result','brawl-result-title','brawl-result-score','brawl-result-combo','brawl-result-retries','brawl-result-score-badge','brawl-result-combo-badge','brawl-result-reward','brawl-result-replay','brawl-result-lobby','brawl-result-journal','brawl-result-save'])assert.ok(html.includes(`id="${id}"`),id);
  assert.match(html,/section id="brawl-result"[^>]*aria-labelledby="brawl-result-title"[^>]*hidden/);assert.match(html,/id="brawl-result-title" tabindex="-1"/);
  assert.match(css,/\.brawl-result-actions button[^}]*min-height:44px/);assert.doesNotMatch(css,/\.brawl-result[^}]*animation:/);
  assert.match(ui,/receipt=reason==='complete'\?settleBrawl/);assert.match(ui,/resultReceipt=null;resultFocusPending=false;resultSignature=''/);assert.match(ui,/arcade:journal-open/);
});
test('journal UI uses the exact existing milestone, shared cache pin and visible focus target',()=>{
  const ui=read('assets/arcade/journal-ui.js'),html=read('index.html'),app=read('assets/arcade/app.js');
  assert.match(ui,/journalLocation\(latest.journal, event.detail\?\.id, PAGE_SIZE\)/);assert.match(ui,/article\.dataset\.journalId = entry.id/);assert.match(ui,/article\.focus\(\{ preventScroll: true \}\)/);
  const map=JSON.parse(html.match(/<script type="importmap">([^<]+)<\/script>/)[1]);assert.equal(map.imports['/assets/arcade/journal.js'],'/assets/arcade/journal.js?minesweeper-v1');assert.equal(map.imports['/assets/arcade/store.js'],'/assets/arcade/store.js?minesweeper-v1');assert.match(app,/journal-ui\.js\?result-v1/);assert.match(app,/brawl-ui\.js\?result-v1/);
});
