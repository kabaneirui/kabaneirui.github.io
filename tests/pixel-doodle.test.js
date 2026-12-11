import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {DOODLE_SIZE,DOODLE_PALETTE,DOODLE_HISTORY_LIMIT,blankDoodle,validateDoodle,doodlePoint,paintDoodleLine,fillDoodle,doodleTemplate,createDoodleHistory,drawDoodle,renderDoodlePNG} from '../assets/arcade/pixel-doodle.js';
import {DOODLE_SAVE_KEY,DOODLE_SAVE_LIMIT,readDoodleSave,writeDoodleSave} from '../assets/arcade/doodle-save.js';
const p=(x,y)=>({x,y}),ink='#241d39',count=doc=>doc.pixels.filter(c=>c!==null).length;
const edit=(history,doc)=>{history.begin();history.replace(doc);return history.commit();};
function ctx(){const c={calls:[],beginPath(){},moveTo(){},lineTo(){},stroke(){},strokeRect(){},clearRect(...args){this.calls.push(['clear',...args]);},fillRect(...args){this.calls.push(['fill',this.fillStyle,...args]);}};return c;}
test('a new doodle is a fixed-size transparent, isolated document',()=>{
 const a=blankDoodle(),b=blankDoodle();assert.equal(a.size,32);assert.equal(a.pixels.length,1024);assert.equal(count(a),0);a.pixels[0]=ink;assert.equal(b.pixels[0],null);assert.equal(DOODLE_SIZE,32);assert.equal(DOODLE_HISTORY_LIMIT,50);assert.equal(new Set(DOODLE_PALETTE).size,16);assert.equal(Object.isFrozen(DOODLE_PALETTE),true);
});
test('validator normalizes colors and returns a defensive copy',()=>{
 const doc=blankDoodle();doc.pixels[0]='#ABCDEF';const copy=validateDoodle(doc);assert.equal(copy.pixels[0],'#abcdef');copy.pixels[1]=ink;assert.equal(doc.pixels[1],null);
});
test('malformed, oversized, sparse, future-version and unexpected fields are rejected',()=>{
 const good=blankDoodle();for(const doc of [null,[],{}, {...good,version:2},{...good,size:64},{...good,pixels:[]},{...good,extra:true},{...good,pixels:Array(1024)},{...good,pixels:Array(1025).fill(null)}])assert.throws(()=>validateDoodle(doc));
 for(const value of [undefined,1,'red','#123','url(evil)','#ff00ff00',{},true]){const d=blankDoodle();d.pixels[33]=value;assert.throws(()=>validateDoodle(d));}
});
test('pointer mapping handles scaled mobile canvases and rejects edges outside the canvas',()=>{
 const r={left:10,top:20,width:256,height:256};assert.deepEqual(doodlePoint(10,20,r),p(0,0));assert.deepEqual(doodlePoint(265.9,275.9,r),p(31,31));assert.deepEqual(doodlePoint(138,148,r),p(16,16));for(const [x,y]of [[9,20],[266,20],[10,276],[NaN,20],[10,Infinity]])assert.equal(doodlePoint(x,y,r),null);assert.equal(doodlePoint(1,1,{left:0,top:0,width:0,height:1}),null);
});
test('fast strokes interpolate horizontally, vertically and diagonally in either direction',()=>{
 for(const [a,b]of [[p(0,0),p(31,31)],[p(31,31),p(0,0)],[p(0,9),p(31,9)],[p(9,31),p(9,0)]]){const before=blankDoodle(),d=paintDoodleLine(before,a,b,ink);assert.equal(count(d),32);assert.equal(count(before),0);assert.equal(d.pixels[a.y*32+a.x],ink);assert.equal(d.pixels[b.y*32+b.x],ink);}
});
test('one-pixel, two-pixel and three-pixel brushes clip at boundaries without wrapping rows',()=>{
 for(const brush of [1,2,3]){const center=paintDoodleLine(blankDoodle(),p(15,15),p(15,15),ink,brush);assert.equal(count(center),brush**2);const edge=paintDoodleLine(blankDoodle(),p(0,0),p(0,0),ink,brush);assert.equal(edge.pixels[31],null);assert.equal(edge.pixels[1023],null);}
});
test('invalid stroke coordinates, colors and brush sizes cannot affect a document',()=>{
 for(const point of [p(-1,0),p(32,0),p(.5,2),null])assert.throws(()=>paintDoodleLine(blankDoodle(),point,p(0,0),ink));for(const brush of [0,4,1.5,'1'])assert.throws(()=>paintDoodleLine(blankDoodle(),p(0,0),p(1,1),ink,brush));assert.throws(()=>paintDoodleLine(blankDoodle(),p(0,0),p(1,1),'red'));
});
test('eraser restores real transparency rather than painting white',()=>{const d=paintDoodleLine(blankDoodle(),p(0,0),p(5,0),ink);const next=paintDoodleLine(d,p(2,0),p(3,0),null);assert.equal(count(next),4);assert.equal(next.pixels[2],null);assert.equal(count(d),6);});
test('four-connected flood fill respects a barrier and does not leak diagonally',()=>{
 let doc=paintDoodleLine(blankDoodle(),p(16,0),p(16,31),ink);doc=fillDoodle(doc,p(0,0),'#ff86c8');assert.equal(doc.pixels.filter(c=>c==='#ff86c8').length,512);assert.equal(doc.pixels[17],null);
 let enclosed=blankDoodle();for(const q of [p(1,0),p(0,1)])enclosed=paintDoodleLine(enclosed,q,q,ink);enclosed=fillDoodle(enclosed,p(0,0),'#74e5eb');assert.equal(enclosed.pixels[33],null);assert.equal(enclosed.pixels[0],'#74e5eb');
});
test('fill handles the entire canvas iteratively, same-color no-op and transparency',()=>{
 const all=fillDoodle(blankDoodle(),p(31,31),ink);assert.equal(count(all),1024);assert.deepEqual(fillDoodle(all,p(0,0),ink),all);assert.equal(count(fillDoodle(all,p(0,0),null)),0);assert.throws(()=>fillDoodle(all,p(32,31),ink));
});
test('authored rabbit and carrot templates fit and are not shared mutable assets',()=>{
 for(const kind of ['rabbit','carrot']){const a=doodleTemplate(kind),b=doodleTemplate(kind);assert.ok(count(a)>50);assert.deepEqual(validateDoodle(a),a);a.pixels.fill(null);assert.ok(count(b)>50);}assert.throws(()=>doodleTemplate('__proto__'));
});
test('a full drag is one undo operation and redo restores all its pixels',()=>{
 const h=createDoodleHistory();h.begin();h.replace(paintDoodleLine(h.get(),p(0,0),p(9,0),ink));h.replace(paintDoodleLine(h.get(),p(9,0),p(20,0),ink));assert.equal(h.canUndo,false);assert.equal(h.undo(),false);assert.equal(h.commit(),true);assert.equal(count(h.get()),21);assert.equal(h.undo(),true);assert.equal(count(h.get()),0);assert.equal(h.redo(),true);assert.equal(count(h.get()),21);
});
test('no-op actions preserve redo while a new edit clears it',()=>{
 const h=createDoodleHistory();edit(h,doodleTemplate('rabbit'));h.undo();edit(h,blankDoodle());assert.equal(h.canRedo,true);edit(h,doodleTemplate('carrot'));assert.equal(h.canRedo,false);assert.equal(h.redo(),false);
});
test('cancel restores the stroke snapshot; copies cannot mutate history',()=>{
 const h=createDoodleHistory();h.begin();assert.equal(h.begin(),false);h.replace(doodleTemplate('rabbit'));assert.equal(h.cancel(),true);assert.equal(count(h.get()),0);assert.equal(h.cancel(),false);const copy=h.get();copy.pixels[0]=ink;assert.equal(count(h.get()),0);assert.throws(()=>h.replace({}));
});
test('history is bounded at 50 completed edits',()=>{
 const h=createDoodleHistory();for(let i=0;i<70;i++)edit(h,paintDoodleLine(h.get(),p(i%32,Math.floor(i/32)),p(i%32,Math.floor(i/32)),ink));let total=0;while(h.undo())total++;assert.equal(total,50);assert.equal(count(h.get()),20);for(let i=0;i<50;i++)assert.equal(h.redo(),true);assert.equal(count(h.get()),70);
});
test('render keeps checkerboard, grid and cursor out of the portable document',()=>{
 const d=doodleTemplate('rabbit'),before=structuredClone(d),c=ctx();drawDoodle(c,d,{checker:true,grid:true,cursor:p(1,1)});assert.equal(c.calls.filter(a=>a[0]==='fill').length,1024);assert.deepEqual(d,before);assert.throws(()=>drawDoodle(null,d));assert.throws(()=>drawDoodle(c,d,{cell:0}));
});
test('opaque PNG export uses cream, transparent export contains only painted pixels',async()=>{
 for(const transparent of [false,true]){const c=ctx(),canvas={getContext:()=>c,toBlob:cb=>cb(new Blob(['png'],{type:'image/png'}))},d=doodleTemplate('carrot'),before=structuredClone(d);const blob=await renderDoodlePNG(d,{transparent,createCanvas:()=>canvas});assert.equal(blob.type,'image/png');assert.equal(canvas.width,512);assert.equal(canvas.height,512);assert.equal(c.calls.filter(a=>a[0]==='fill').length,count(d)+(transparent?0:1));assert.deepEqual(d,before);}
});
test('unsupported or failed encoders never produce misleading downloadable images',async()=>{
 for(const canvas of [{getContext:()=>null},{getContext:()=>ctx()},{getContext:()=>ctx(),toBlob:cb=>cb(null)},{getContext:()=>ctx(),toBlob:cb=>cb(new Blob([],{type:'image/png'}))},{getContext:()=>ctx(),toBlob:cb=>cb(new Blob(['x'],{type:'image/jpeg'}))},{getContext:()=>ctx(),toBlob(){throw Error('tainted');}}])await assert.rejects(renderDoodlePNG(blankDoodle(),{createCanvas:()=>canvas}));
});
test('storage loads only this key and never creates a save just by reading',()=>{
 const seen=[],storage={getItem:key=>{seen.push(key);return null;},setItem(){assert.fail('unexpected write');}};assert.equal(readDoodleSave(storage).kind,'empty');assert.deepEqual(seen,[DOODLE_SAVE_KEY]);const raw=JSON.stringify(doodleTemplate('rabbit'));assert.deepEqual(readDoodleSave({getItem:()=>raw}).doc,doodleTemplate('rabbit'));
});
test('damaged or future raw storage is preserved and unavailable storage is explicit',()=>{
 for(const raw of ['{oops','x'.repeat(DOODLE_SAVE_LIMIT+1),JSON.stringify({...blankDoodle(),version:2}),JSON.stringify({...blankDoodle(),secret:true})]){const r=readDoodleSave({getItem:()=>raw,setItem(){assert.fail('write');}});assert.equal(r.kind,'damaged');assert.equal(r.raw,raw);assert.equal(r.doc,null);}assert.equal(readDoodleSave({getItem(){throw Error('private');}}).kind,'unavailable');
});
test('local save compares the original raw value before writing',()=>{
 const data=new Map([['other-key','untouched']]),storage={getItem:k=>data.get(k)??null,setItem:(k,v)=>data.set(k,v)};const first=writeDoodleSave(storage,doodleTemplate('rabbit'),null);assert.equal(first.kind,'saved');assert.equal(data.get('other-key'),'untouched');assert.equal(writeDoodleSave(storage,doodleTemplate('carrot'),null).kind,'conflict');assert.deepEqual(JSON.parse(data.get(DOODLE_SAVE_KEY)),doodleTemplate('rabbit'));assert.equal(writeDoodleSave(storage,doodleTemplate('carrot'),first.raw).kind,'saved');
});
test('only explicit force replaces a different raw value and failed writes do not claim success',()=>{
 let raw='damaged';const storage={getItem:()=>raw,setItem:(_k,v)=>raw=v};assert.equal(writeDoodleSave(storage,blankDoodle(),null).kind,'conflict');assert.equal(raw,'damaged');assert.equal(writeDoodleSave(storage,blankDoodle(),null,{force:true}).kind,'saved');assert.deepEqual(JSON.parse(raw),blankDoodle());assert.equal(writeDoodleSave({getItem:()=>null,setItem(){throw Error('quota');}},blankDoodle(),null).kind,'unavailable');
});
test('pixel rules and local storage have no dependency on arcade, farm, external assets or upload APIs',()=>{
 for(const file of ['pixel-doodle.js','doodle-save.js']){const src=readFileSync(new URL('../assets/arcade/'+file,import.meta.url),'utf8');assert.doesNotMatch(src,/fetch\(|new Image|store\.js|farm\/|Date\.|navigator\.|innerHTML|removeItem\(/);}
});
