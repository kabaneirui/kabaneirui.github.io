import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { EMBED_LIMIT, supportsMusicEmbedAutoplay, parseMusicEmbed, validateEmbedTracks, validateExternalMusic, validateEmbedPlaylist, validateEmbedSiteConfig, mergeEmbedTracks, createEmbedController } from '../assets/arcade/music-embeds.js';
import { MUSIC_DEFAULTS, validateMusicOptions, resolveMusicEmbedStartup } from '../assets/arcade/music.js';
import { createSave, parseBackup } from '../assets/arcade/save-data.js';
import { createStore } from '../assets/arcade/store.js';
const read = p => readFileSync(new URL(`../${p}`,import.meta.url),'utf8');
const youtube='https://www.youtube.com/watch?v=M7lc1UVf-VE';
const track={id:'embed:demo',title:'视频示例',url:youtube};
const tracks=validateEmbedTracks([track,{id:'embed:second',title:'音乐示例',url:'https://soundcloud.com/artist/song'}]);
const external={mode:'embed',selectedId:track.id,tracks};

function setup(t){const mounts=[],disposed=[];const c=createEmbedController(track=>{mounts.push(track);return ()=>disposed.push(track.id);});c.setTracks(tracks,tracks[0].id);t.after(()=>c.dispose());return {c,mounts,disposed};}

test('YouTube sharing variants normalize to privacy-enhanced video iframe without autoplay',()=>{
  for(const url of [youtube+'&&si=tracking','https://youtu.be/M7lc1UVf-VE?t=20','https://m.youtube.com/shorts/M7lc1UVf-VE','https://www.youtube.com/live/M7lc1UVf-VE','https://www.youtube-nocookie.com/embed/M7lc1UVf-VE?autoplay=1','https://music.youtube.com/watch?v=M7lc1UVf-VE']){
    const t=parseMusicEmbed(url);assert.equal(t.url,youtube);assert.equal(t.provider,'youtube');assert.match(t.src,/^https:\/\/www.youtube-nocookie.com\/embed\/M7lc1UVf-VE\?autoplay=0/);assert.doesNotMatch(t.src,/si=|t=20/);
  }
});
test('YouTube playlists keep a validated list ID but reject missing or malformed video IDs',()=>{
  const url='https://www.youtube.com/playlist?list=PL1234567890_demo';assert.equal(parseMusicEmbed('https://www.youtube.com/embed/videoseries?list=PL1234567890_demo').url,url);assert.match(parseMusicEmbed(url).src,/videoseries\?list=PL1234567890_demo&autoplay=0/);
  for(const url of ['https://youtube.com/','https://youtu.be/x','https://youtube.com/watch?v=x','https://youtube.com/feed/subscriptions','https://youtube.com/playlist?list=bad','https://youtube.com/embed/javascript:alert(1)'])assert.throws(()=>parseMusicEmbed(url));
});
test('SoundCloud public tracks/sets normalize to a non-autoplay widget and private/short links are refused',()=>{
  for(const url of ['https://soundcloud.com/artist/song?si=tracking','https://soundcloud.com/artist/sets/cozy']){const t=parseMusicEmbed(url);assert.equal(t.provider,'soundcloud');assert.match(t.src,/auto_play=false/);assert.doesNotMatch(t.url,/\?/);}
  assert.equal(parseMusicEmbed('https://w.soundcloud.com/player/?url=https%3A%2F%2Fsoundcloud.com%2Fartist%2Fsong&auto_play=true').url,'https://soundcloud.com/artist/song');
  for(const url of ['https://on.soundcloud.com/123','https://soundcloud.com/artist','https://soundcloud.com/artist/song?secret_token=secret','https://soundcloud.com/artist/song/s-secret','https://w.soundcloud.com/player/?url=https%3A%2F%2Fevil.example%2Ftrack'])assert.throws(()=>parseMusicEmbed(url));
});
test('Spotify supports podcasts and music, strips share params and recognizes international/embed variants',()=>{
  for(const type of ['track','episode','show','album','playlist']){const url=`https://open.spotify.com/${type}/0123456789ABCDEFGHIJKL?si=tracking`;const t=parseMusicEmbed(url);assert.equal(t.provider,'spotify');assert.equal(t.url,url.split('?')[0]);assert.match(t.src,new RegExp(`/embed/${type}/`));}
  assert.equal(parseMusicEmbed('https://open.spotify.com/intl-zh/track/0123456789ABCDEFGHIJKL').provider,'spotify');
  assert.equal(parseMusicEmbed('https://open.spotify.com/embed/episode/0123456789ABCDEFGHIJKL').provider,'spotify');
  assert.throws(()=>parseMusicEmbed('https://open.spotify.com/user/username'));assert.throws(()=>parseMusicEmbed('https://open.spotify.com/show/short'));
});
test('Apple Podcasts show and episode links preserve only the episode ID',()=>{
  const a=parseMusicEmbed('https://podcasts.apple.com/us/podcast/example/id123456789?i=1234567890123&uo=4');assert.equal(a.provider,'apple');assert.equal(a.src,'https://embed.podcasts.apple.com/us/podcast/example/id123456789?i=1234567890123');
  assert.equal(parseMusicEmbed('https://embed.podcasts.apple.com/cn/podcast/id123456789').kind,'list');
  assert.throws(()=>parseMusicEmbed('https://podcasts.apple.com/us/podcast/a/id123456789?i=abc'));
});
test('arbitrary origins, credentials, unsafe schemes, HTML and excessive inputs never become iframe URLs',()=>{
  for(const url of ['http://youtube.com/watch?v=M7lc1UVf-VE','javascript:alert(1)','data:text/html,x','//youtube.com/watch?v=M7lc1UVf-VE','https://www.youtube.com.evil.example/watch?v=M7lc1UVf-VE','https://evil.example/?url=https://youtube.com','https://user:secret@youtube.com/watch?v=M7lc1UVf-VE','https://youtube.com:8443/watch?v=M7lc1UVf-VE','https://youtube.com\\@evil.example/','<iframe src="https://youtu.be/M7lc1UVf-VE"></iframe>','https://youtube.com/watch?v=M7lc1UVf-VE\u0000','x'.repeat(1001),null])assert.throws(()=>parseMusicEmbed(url));
});
test('bookmarks are bounded, canonicalized, deduplicated and serialized without raw iframe HTML',()=>{
  assert.equal(EMBED_LIMIT,20);const clean=validateEmbedTracks([{...track,html:'<script>',provider:'evil',src:'https://evil.example/'}]);assert.deepEqual(clean,[{...track,provider:'youtube'}]);
  for(const ts of [[track,track],[track,{...track,id:'different',url:'https://youtu.be/M7lc1UVf-VE?si=x'}],[{...track,id:'constructor'}],[{...track,title:'x\u0000'}],[{...track,title:' '}],Array(21).fill(track)])assert.throws(()=>validateEmbedTracks(ts));
});
test('public configuration defaults to the user-provided SoundCloud playlist and retains Spotify without tracking parameters',()=>{
  const site=validateEmbedSiteConfig(JSON.parse(read('assets/arcade/music/embeds.json')));
  assert.equal(site.tracks.length,2); assert.equal(site.defaultTrackId,'public:undertale-soundcloud'); assert.equal(site.autoplay,true);
  assert.equal(site.tracks[0].url,'https://soundcloud.com/angrysausage/sets/undertale-toby-fox'); assert.equal(site.tracks[0].provider,'soundcloud');
  assert.equal(site.tracks[1].id,'public:undertale-spotify'); assert.equal(site.tracks[1].url,'https://open.spotify.com/playlist/5NcNd8TO8fzQ3mReYiOjVn'); assert.equal(site.tracks[1].provider,'spotify');
  for(const track of site.tracks) assert.equal(new URL(track.url).search,'');
  assert.throws(()=>validateEmbedPlaylist({version:2,tracks:[]}));assert.throws(()=>validateEmbedPlaylist({version:1,tracks:[{...track,url:'https://bad.example/'}]}));
});
test('public and personal lists deduplicate IDs and normalized URLs without mutating the originals',()=>{
  const original=JSON.stringify(tracks);const mixed=mergeEmbedTracks([tracks[0]],tracks);assert.equal(mixed.length,2);assert.equal(mixed[0].personal,false);assert.equal(mixed[1].personal,true);assert.equal(JSON.stringify(tracks),original);
});
test('old music preferences stay byte-compatible; external settings are added only by explicit user edits',()=>{
  assert.deepEqual(validateMusicOptions(),MUSIC_DEFAULTS);assert.equal(Object.hasOwn(validateMusicOptions(MUSIC_DEFAULTS),'external'),false);
  const options=validateMusicOptions({...MUSIC_DEFAULTS,external:{...external,token:'ignored'}});assert.deepEqual(options.external,external);assert.equal(Object.hasOwn(options.external,'token'),false);
  assert.throws(()=>validateExternalMusic({...external,mode:'autoplay'}));assert.throws(()=>validateExternalMusic({...external,selectedId:'<img>'}));
});
test('version-1 backups preserve external bookmarks without changing games, pet, journal or statistics',()=>{
  const save=createSave(1000),old=structuredClone(save);save.settings.music={...MUSIC_DEFAULTS,external};const restored=parseBackup(JSON.stringify(save));assert.deepEqual(restored.settings.music.external,external);
  for(const key of ['pet','games','journal','stats'])assert.deepEqual(restored[key],old[key]);assert.equal(restored.version,1);
});
test('saving a bookmark affects only music settings, and bad imported links are rejected atomically',t=>{
  let disk=null;const store=createStore({getItem:()=>disk,setItem:(_,v)=>disk=v},1000);t.after(()=>store.dispose());const old=structuredClone(store.get());
  store.update(save=>{save.settings.music={...MUSIC_DEFAULTS,external};},'music-options');store.flush();for(const k of ['pet','games','stats','journal'])assert.deepEqual(store.get()[k],old[k]);
  const valid=disk;const bad=JSON.parse(disk);bad.settings.music.external.tracks[0].url='https://evil.example/';assert.throws(()=>parseBackup(JSON.stringify(bad)));assert.equal(disk,valid);
});
test('iframe initialization, select and restore-like list changes never contact any provider',t=>{
  const {c,mounts}=setup(t);c.select(tracks[1].id);c.setTracks(tracks,tracks[0].id);assert.equal(mounts.length,0);assert.equal(c.get().mounted,false);assert.equal(Object.hasOwn(c.get(),'playing'),false);
});
test('only explicit load mounts once; stopping disposes iframe without claiming a playback state',t=>{
  const {c,mounts,disposed}=setup(t);assert.equal(c.load(),true);assert.equal(c.load(),true);assert.equal(mounts.length,1);assert.equal(c.get().mounted,true);assert.equal(Object.hasOwn(c.get(),'currentTime'),false);
  c.unload();assert.deepEqual(disposed,[tracks[0].id]);assert.equal(c.get().mounted,false);assert.match(c.get().message,/从头/);
});
test('switching selection or replacing the mounted URL always removes the former player',t=>{
  const {c,mounts,disposed}=setup(t);c.load();c.select(tracks[1].id);assert.equal(disposed.length,1);assert.equal(mounts.length,1);assert.equal(c.get().mounted,false);c.load();c.setTracks([tracks[0]],tracks[0].id);assert.equal(disposed.length,2);assert.equal(c.get().mounted,false);
});
test('background/game blocks stop external audio and never reload on unblock, even with multiple reasons',t=>{
  const {c,mounts,disposed}=setup(t);c.load();c.block('rhythm','音游');c.block('hidden','后台');assert.equal(disposed.length,1);assert.equal(c.load(),false);c.unblock('rhythm');assert.equal(c.get().blocked,true);c.unblock('hidden');assert.equal(c.get().blocked,false);assert.equal(mounts.length,1);assert.equal(c.get().mounted,false);assert.equal(c.load(),true);
});
test('mount failure is retryable, and final cleanup cannot silently reload the provider',()=>{
  let fail=true,count=0;const c=createEmbedController(()=>{if(fail)throw Error('mount');count++;return ()=>{};});c.setTracks(tracks);assert.equal(c.load(),false);assert.equal(c.get().mounted,false);fail=false;assert.equal(c.load(),true);c.dispose();c.dispose();assert.equal(c.load(),false);assert.equal(count,1);
});
test('external UI uses safe DOM iframe construction, real controls and optional official playback modules only',()=>{
  const ui=read('assets/arcade/music-embed-ui.js');assert.match(ui,/document.createElement\('iframe'\)/);assert.match(ui,/referrerPolicy = 'strict-origin-when-cross-origin'/);assert.match(ui,/frame.src = track.src/);
  assert.doesNotMatch(ui,/innerHTML|insertAdjacentHTML|postMessage|oembed|access_token/);assert.match(ui,/frame.remove\(\)/);
  assert.match(read('assets/arcade/music-ui.js'),/embeds\.restore\(save.settings.music\)/);assert.doesNotMatch(read('assets/arcade/music-ui.js'),/blockMusic\('hidden'|visibilitychange/);assert.match(ui,/platformSession\?\.play\(\)/);
});
test('page starts without external iframe or preconnect, exposes manual consent and separates local controls',()=>{
  const html=read('index.html');assert.doesNotMatch(html,/<iframe|rel="(?:preconnect|dns-prefetch)"/);assert.match(html,/id="music-embed-panel" hidden/);assert.match(html,/id="music-local-panel"/);assert.match(html,/id="music-embed-load"[^>]*disabled/);assert.match(html,/id="music-embed-original"[^>]*rel="noopener noreferrer"/);assert.match(html,/id="music-mini-stop"[^>]*hidden/);assert.match(html,/平台可能使用 Cookie/);
  const map=JSON.parse(html.match(/<script type="importmap">([^<]+)<\/script>/)[1]);assert.equal(map.imports['/assets/arcade/music.js'],'/assets/arcade/music.js?soundcloud-v1');assert.equal(map.imports['/assets/arcade/store.js'],'/assets/arcade/store.js?minesweeper-v1');
});

test('desktop pet yields to music controls and external iframe without changing saved position',()=>{
  const source=read('assets/arcade/pet-companion.js');assert.match(source,/#music-embed-host iframe/);assert.match(source,/#music-panel select/);assert.match(source,/#music-mini-stop/);assert.match(source,/arcade:music-layout/);
  assert.match(read('assets/arcade/music-embed-ui.js'),/dispatchEvent\(new CustomEvent\('arcade:music-layout'\)\)/);
});

const site=validateEmbedSiteConfig(JSON.parse(read('assets/arcade/music/embeds.json')));
test('site autoplay settings reject missing defaults, foreign IDs, wrong types and unsupported providers',()=>{
  for(const bad of [{...site,defaultTrackId:'missing'},{version:1,tracks:[],autoplay:true},{...site,autoplay:'yes'},{version:1,tracks:[track],defaultTrackId:track.id,autoplay:true}])assert.throws(()=>validateEmbedSiteConfig(bad));
  assert.deepEqual(validateEmbedSiteConfig({version:1,tracks:[]}),{tracks:[],defaultTrackId:null,autoplay:false});
});
test('new/default listeners select the site playlist without adding bookmarks or changing local settings',()=>{
  const old=structuredClone(MUSIC_DEFAULTS);const result=resolveMusicEmbedStartup(old,site,false);assert.equal(result.preferences.mode,'embed');assert.equal(result.preferences.selectedId,site.defaultTrackId);assert.equal(result.automatic,true);assert.deepEqual(result.preferences.tracks,[]);assert.deepEqual(old,MUSIC_DEFAULTS);
});
test('custom local preferences and existing local audio keep local mode and do not autoplay',()=>{
  for(const [options,local]of [[{...MUSIC_DEFAULTS,volume:8},false],[{...MUSIC_DEFAULTS,loop:'one'},false],[{...MUSIC_DEFAULTS,trackId:'home'},false],[MUSIC_DEFAULTS,true]]){const result=resolveMusicEmbedStartup(options,site,local);assert.equal(result.preferences.mode,'local');assert.equal(result.automatic,false);}
});
test('explicit local, quiet external and personal selected preferences win over site defaults',()=>{
  for(const preferences of [{...external,mode:'local',autoplay:true},{...external,autoplay:false},external]){const result=resolveMusicEmbedStartup({...MUSIC_DEFAULTS,external:preferences},site);assert.deepEqual(result.preferences,preferences);assert.equal(result.automatic,false);}
});
test('explicit default playlist autoplay choice survives version-1 JSON backup; invalid switches fail validation',()=>{
  const save=createSave(1000);save.settings.music={...MUSIC_DEFAULTS,external:{mode:'embed',selectedId:site.defaultTrackId,tracks:[],autoplay:true}};const restored=parseBackup(JSON.stringify(save));assert.equal(restored.settings.music.external.autoplay,true);assert.equal(resolveMusicEmbedStartup(restored.settings.music,site).automatic,true);assert.throws(()=>validateExternalMusic({...external,autoplay:'true'}));
});
test('startup waits for local library and config, and stopping/restoring cancels late automatic loading',()=>{
  const ui=read('assets/arcade/music-embed-ui.js');assert.match(ui,/!configured \|\| !localReady \|\| startupDecided/);assert.match(ui,/if \(startupCancelled\) return/);assert.match(ui,/restore\(options\) \{ startupCancelled = true/);assert.match(ui,/session.dispose\(\)/);assert.match(read('assets/arcade/music-ui.js'),/embeds.setLocalAvailability/);
});

test('SoundCloud auto_play is explicit: shared URL params cannot opt a listener into playback',()=>{
  const url='https://soundcloud.com/forss/flickermood';assert.equal(new URL(parseMusicEmbed(url).src).searchParams.get('auto_play'),'false');assert.equal(new URL(parseMusicEmbed(url,{autoplay:true}).src).searchParams.get('auto_play'),'true');assert.equal(new URL(parseMusicEmbed(url,{autoplay:'true'}).src).searchParams.get('auto_play'),'false');
  const shared=`https://w.soundcloud.com/player/?url=${encodeURIComponent(url)}&auto_play=true`;assert.equal(new URL(parseMusicEmbed(shared).src).searchParams.get('auto_play'),'false');assert.equal(new URL(parseMusicEmbed(shared,{autoplay:true}).src).searchParams.get('auto_play'),'true');
  assert.match(parseMusicEmbed(youtube,{autoplay:true}).src,/autoplay=0/);
});
test('site autoplay accepts SoundCloud but still rejects unsupported platforms',()=>{
  const sc={id:'public:sc',title:'公开 SoundCloud',url:'https://soundcloud.com/forss/flickermood'};const config=validateEmbedSiteConfig({version:1,tracks:[sc],defaultTrackId:sc.id,autoplay:true});assert.equal(config.autoplay,true);assert.equal(config.tracks[0].provider,'soundcloud');assert.equal(supportsMusicEmbedAutoplay('soundcloud'),true);assert.equal(supportsMusicEmbedAutoplay('spotify'),true);for(const value of ['youtube','apple',null,'other'])assert.equal(supportsMusicEmbedAutoplay(value),false);
});
test('SoundCloud controller receives auto_play=true only on an explicit enabled load',t=>{
  const {c,mounts}=setup(t);c.select('embed:second');c.load();assert.match(mounts[0].src,/auto_play=false/);c.unload();c.load({autoplay:true});assert.match(mounts[1].src,/auto_play=true/);assert.equal(mounts[1].autoplay,true);
});
test('SoundCloud selected autoplay survives version-1 backup without touching games or pet',()=>{
  const save=createSave(1000),before=structuredClone(save);save.settings.music.external={mode:'embed',selectedId:'embed:sc',tracks:[{id:'embed:sc',title:'音乐',url:'https://soundcloud.com/forss/flickermood'}],autoplay:true};const restored=parseBackup(JSON.stringify(save));assert.equal(resolveMusicEmbedStartup(restored.settings.music,site).automatic,true);assert.equal(restored.settings.music.external.tracks[0].provider,'soundcloud');assert.deepEqual(restored.games,before.games);assert.deepEqual(restored.pet,before.pet);assert.deepEqual(restored.stats,before.stats);
});
