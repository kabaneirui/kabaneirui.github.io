import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {ALBUM_KEY,ALBUM_FORMAT,ALBUM_MAX,ALBUM_BYTES,emptyAlbum,albumTitle,validateAlbum,parseAlbum,serializeAlbum,collectAlbum,renameAlbum,removeAlbum,mergeAlbum,readAlbum,writeAlbum} from '../assets/arcade/doodle-album.js';
import {blankDoodle,doodleTemplate} from '../assets/arcade/pixel-doodle.js';
const add=(album=emptyAlbum(),id='one',title='第一只小兔',doc=doodleTemplate('rabbit'),time=1000)=>collectAlbum(album,doc,title,id,time);
const full=()=>{let a=emptyAlbum();for(let i=0;i<ALBUM_MAX;i++)a=add(a,'art-'+i,'作品 '+i,blankDoodle(),1000+i);return a;};
test('album is a bounded independent v1 document with defensive copies',()=>{
 const a=add(),copy=validateAlbum(a);assert.equal(a.format,ALBUM_FORMAT);assert.equal(ALBUM_MAX,24);assert.notEqual(ALBUM_KEY,'march-rabbit:pixel-doodle:v1');copy.entries[0].doc.pixels.fill(null);copy.entries[0].title='changed';assert.equal(a.entries[0].title,'第一只小兔');assert.ok(a.entries[0].doc.pixels.some(Boolean));assert.deepEqual(parseAlbum(serializeAlbum(a)),a);
});
test('collect always adds a new named snapshot and never edits the source canvas or old entries',()=>{
 const d=doodleTemplate('carrot'),before=structuredClone(d),a=add(emptyAlbum(),'one','旧画',d),b=add(a,'two','新画',d,2000);assert.deepEqual(d,before);assert.equal(a.entries.length,1);assert.equal(b.entries[0].id,'two');b.entries[0].doc.pixels[0]='#abcdef';assert.equal(a.entries[0].doc.pixels[0],null);
});
test('titles are trimmed Unicode text with 1–40 codepoints and no control characters',()=>{
 assert.equal(albumTitle('  小兔 ♥  '),'小兔 ♥');assert.equal(albumTitle('😀'.repeat(40)),'😀'.repeat(40));assert.equal(albumTitle('<img src=x onerror=alert(1)>'),'<img src=x onerror=alert(1)>');
 for(const title of ['', '  ', '兔'.repeat(41), '😀'.repeat(41),'a\nb','a\tb','a\0b','a\u007fb',null,123,{}])assert.throws(()=>albumTitle(title));
});
test('schema rejects future formats, extra fields, duplicate IDs, sparse arrays and malformed pixel data',()=>{
 const a=add();for(const bad of [null,[],{}, {...a,version:2},{...a,format:'game-save'},{...a,secret:true},{...a,entries:[a.entries[0],a.entries[0]]},{...a,entries:Array(1)}])assert.throws(()=>validateAlbum(bad));
 for(const patch of [{secret:1},{id:'../x'},{id:'x'.repeat(65)},{createdAt:-1},{updatedAt:999},{createdAt:1.5},{updatedAt:Infinity},{updatedAt:8640000000000001},{doc:{...blankDoodle(),size:64}}])assert.throws(()=>validateAlbum({...a,entries:[{...a.entries[0],...patch}]}));
});
test('oversized UTF-8 text, malformed JSON, wrong backup types and oversized arrays fail before import',()=>{
 for(const raw of ['bad JSON','x'.repeat(ALBUM_BYTES+1),'兔'.repeat(Math.ceil(ALBUM_BYTES/3)),JSON.stringify(blankDoodle()),JSON.stringify({...emptyAlbum(),entries:Array(25).fill(add().entries[0])}),null])assert.throws(()=>parseAlbum(raw));
 const a=full();for(const e of a.entries)e.doc.pixels.fill('#abcdef');assert.ok(new TextEncoder().encode(serializeAlbum(a)).length<ALBUM_BYTES);assert.deepEqual(parseAlbum(serializeAlbum(a)),a);
});
test('a full album refuses new collection atomically',()=>{const a=full(),before=serializeAlbum(a);assert.throws(()=>add(a,'overflow'));assert.equal(serializeAlbum(a),before);});
test('invalid IDs, clocks and source documents cannot create partial entries',()=>{for(const id of ['', '../x', '__proto__?',null])assert.throws(()=>add(emptyAlbum(),id));for(const time of [-1,Infinity,'1000'])assert.throws(()=>add(emptyAlbum(),'a','名字',blankDoodle(),time));assert.throws(()=>add(emptyAlbum(),'a','名字',{}));assert.throws(()=>add(add(),'one'));});
test('rename preserves pixels, creation date, order and monotonic update times; no-op is identical',()=>{
 const a=add(),b=renameAlbum(a,'one',' 星星小兔 ',2000);assert.equal(b.entries[0].title,'星星小兔');assert.equal(b.entries[0].createdAt,1000);assert.equal(b.entries[0].updatedAt,2000);assert.deepEqual(b.entries[0].doc,a.entries[0].doc);assert.deepEqual(renameAlbum(a,'one','第一只小兔',3000),a);assert.equal(renameAlbum(b,'one','新名字',1500).entries[0].updatedAt,2000);assert.throws(()=>renameAlbum(a,'missing','名字',2000));
});
test('removal affects only the specified album snapshot, not source data or other entries',()=>{const a=add(add(),'two','胡萝卜',doodleTemplate('carrot'),2000),before=serializeAlbum(a),b=removeAlbum(a,'one');assert.equal(b.entries.length,1);assert.equal(b.entries[0].id,'two');assert.equal(serializeAlbum(a),before);assert.throws(()=>removeAlbum(a,'missing'));});
test('merge preserves both albums, skips identical work and keeps different same-ID variants',()=>{
 const a=add(),b=add(emptyAlbum(),'one','胡萝卜',doodleTemplate('carrot')),result=mergeAlbum(a,b);assert.equal(result.added,1);assert.equal(result.copies,1);assert.equal(result.album.entries[0].id,'one-copy-2');assert.equal(result.album.entries[1].id,'one');assert.equal(a.entries[0].title,'第一只小兔');assert.equal(b.entries[0].id,'one');assert.equal(mergeAlbum(a,a).skipped,1);assert.equal(mergeAlbum(result.album,b).added,0);
});
test('merge detects repeated snapshots even with different IDs and picks collision-free IDs',()=>{
 let a=add();a=add(a,'one-copy-2','另一幅',blankDoodle(),2000);const b=add(emptyAlbum(),'one','胡萝卜',doodleTemplate('carrot'));assert.equal(mergeAlbum(a,b).album.entries[0].id,'one-copy-3');assert.equal(mergeAlbum(add(),add(emptyAlbum(),'another')).added,0);
});
test('merge overflow is atomic, full album may still reimport an identical backup',()=>{const a=full(),before=serializeAlbum(a);assert.throws(()=>mergeAlbum(a,add()));assert.equal(serializeAlbum(a),before);assert.equal(mergeAlbum(a,a).added,0);assert.equal(mergeAlbum(a,a).skipped,24);});
test('storage reads and writes only the album key, leaving canvas/game/farm records untouched',()=>{
 const data=new Map([['march-rabbit:pixel-doodle:v1','canvas'],['arcade','game'],['farm','farm']]),seen=[],storage={getItem:k=>{seen.push(k);return data.get(k)??null;},setItem:(k,v)=>{seen.push(k);data.set(k,v);}};
 assert.equal(readAlbum(storage).kind,'empty');const saved=writeAlbum(storage,add(),null);assert.equal(saved.kind,'saved');assert.deepEqual(readAlbum(storage).album,add());assert.ok(seen.every(k=>k===ALBUM_KEY));assert.equal(data.get('arcade'),'game');assert.equal(data.get('farm'),'farm');assert.equal(data.get('march-rabbit:pixel-doodle:v1'),'canvas');
});
test('damaged and future raw albums are preserved; unavailable storage is explicit',()=>{for(const raw of ['bad',JSON.stringify({...emptyAlbum(),version:2}),'x'.repeat(ALBUM_BYTES+1)]){const result=readAlbum({getItem:()=>raw,setItem:()=>assert.fail('write')});assert.equal(result.kind,'damaged');assert.equal(result.raw,raw);}assert.equal(readAlbum(null).kind,'unavailable');});
test('optimistic compare rejects another-tab changes and never force overwrites bad raw data',()=>{
 let raw='original';const storage={getItem:()=>raw,setItem:(_k,v)=>raw=v};assert.equal(writeAlbum(storage,add(),null).kind,'conflict');assert.equal(raw,'original');raw=null;const first=writeAlbum(storage,add(),null);assert.equal(first.kind,'saved');raw=serializeAlbum(add(emptyAlbum(),'two'));assert.equal(writeAlbum(storage,emptyAlbum(),first.raw).kind,'conflict');assert.ok(raw.includes('two'));
});
test('quota failure does not report durable success; invalid candidate never attempts a write',()=>{let writes=0;const storage={getItem:()=>null,setItem(){writes++;throw Error('quota');}};assert.equal(writeAlbum(storage,add(),null).kind,'unavailable');assert.equal(writes,1);assert.throws(()=>writeAlbum(storage,{},null));assert.equal(writes,1);});
test('album rules are portable, isolated and have no networking, clocks or game dependencies',()=>{const src=readFileSync(new URL('../assets/arcade/doodle-album.js',import.meta.url),'utf8');assert.doesNotMatch(src,/fetch\(|Date\.|store\.js|farm\/|innerHTML|removeItem\(/);});
