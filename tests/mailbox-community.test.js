import test from 'node:test';
import assert from 'node:assert/strict';
import {backendFixture,guest,tree,action,ADMIN,ORIGIN} from './helpers/mailbox-fixture.js';
import {createMailboxClient} from '../assets/mailbox/client.js';
import {validateCommentSubmission,validateComments,validatePublishedReceipt,validateCommunity} from '../assets/mailbox/schema.js';
const comment=(letterId,id='visitor-comment-00001',text='一起玩呀')=>({version:1,id,letterId,nickname:'小兔友',avatar:'star',text});
const write=(f,path,body,ip='10.0.0.1')=>f.request(path,{method:'POST',body,ip});
const remove=(f,id,revision,commentId,op='delete-comment-0001')=>f.request('/admin/action',{method:'POST',token:ADMIN,body:{...action(id,revision,commentId?'delete-comment':'delete',op),...(commentId?{commentId}:{})}});
const json=async r=>{assert.equal(r.ok,true);return r.json();};
const revision=async(f,id)=>{const r=await json(await f.request('/admin/letters?kind=guestbook&page=1',{token:ADMIN}));return r.letters.find(e=>e.id===id).revision;};

test('direct publishing is explicit, old pending letters and treeholes never become public',async()=>{
 const f=backendFixture(),g=guest();await json(await write(f,'/submit',g));await json(await write(f,'/submit',tree(),'ip-tree'));
 const p=guest('direct-letter-000001');const receipt=await json(await write(f,'/post',p,'ip-direct'));assert.equal(receipt.published,true);validatePublishedReceipt(receipt,p);
 f.accesses.length=0;const list=await json(await f.request('/letters?page=1&replies=1'));assert.deepEqual(list.letters.map(e=>e.id),[p.id]);assert.equal(list.total,1);assert.equal(f.accesses.includes('letter:'+g.id),false);assert.equal(f.accesses.includes('letter:'+tree().id),false);
 assert.equal((await write(f,'/post',tree('second-tree-000001'),'ip-other')).status,403);assert.equal((await write(f,'/post',g)).status,409);assert.equal((await write(f,'/submit',p,'ip-direct')).status,409);
 f.restart();assert.deepEqual((await json(await f.request('/letters?page=1'))).letters.map(e=>e.id),[p.id]);
});
test('community detection leaves the legacy health and list contracts intact',async()=>{
 const f=backendFixture();validateCommunity(await json(await f.request('/community')));assert.deepEqual(await json(await f.request('/health')),{version:1,ready:true});assert.deepEqual(await json(await f.request('/letters')),{version:1,letters:[]});
 const old=createMailboxClient('https://legacy.test',{fetcher:async()=>new Response(JSON.stringify({error:'not found'}),{status:404})});assert.equal(await old.community(),null);
 const broken=createMailboxClient('https://legacy.test',{fetcher:async()=>new Response(JSON.stringify({error:'down'}),{status:503})});await assert.rejects(()=>broken.community(),e=>e.status===503);
});
test('public and admin pagination are bounded, stable, clamp late pages and isolate private bodies',async()=>{
 const f=backendFixture();for(let i=0;i<13;i++)await json(await write(f,'/post',guest('paged-letter-'+String(i).padStart(6,'0')),'seed-'+i));await json(await write(f,'/submit',tree(),'private'));
 f.accesses.length=0;const r=await json(await f.request('/letters?page=2&replies=1'));assert.equal(r.page,2);assert.equal(r.pages,3);assert.equal(r.total,13);assert.equal(r.letters.length,6);assert.equal(f.accesses.filter(k=>k.startsWith('letter:')).length,6);assert.equal(f.accesses.includes('letter:'+tree().id),false);
 const end=await json(await f.request('/letters?page=999'));assert.equal(end.page,3);assert.equal(end.letters.length,1);
 const a=await json(await f.request('/admin/letters?kind=guestbook&page=2',{token:ADMIN}));assert.equal(a.limit,10);assert.equal(a.letters.length,3);assert.equal(a.total,13);
});
test('strict routes reject repeated, unknown and invalid pagination fields',async()=>{
 const f=backendFixture();for(const path of ['/community?x=1','/post?x=1','/letters?page=0','/letters?page=01','/letters?page=1&page=2','/letters?page=1.5','/letters?page=9007199254740992','/letters?x=1','/comments?page=1','/comments?letterId=visitor-comment-00001','/comments?letterId=visitor-comment-00001&page=1&x=1','/admin/letters?kind=treehole&replies=1&page=1'])assert.equal((await f.request(path,{method:path.startsWith('/post')?'POST':'GET',body:path.startsWith('/post')?guest():undefined,token:ADMIN})).status,400,path);
});
test('comments are immediately public, paginated and never expose server revisions or visitor markers',async()=>{
 const f=backendFixture(),g=guest();await json(await write(f,'/post',g));for(let i=0;i<7;i++)await json(await write(f,'/comments',comment(g.id,'comment-letter-'+String(i).padStart(6,'0'),'评论 '+i),'comment-ip-'+i));
 const r=await json(await f.request('/comments?letterId='+g.id+'&page=2'));validateComments(r,g.id);assert.equal(r.total,7);assert.equal(r.comments.length,2);assert.equal(r.limit,5);assert.deepEqual(Object.keys(r.comments[0]).sort(),['avatar','createdAt','id','nickname','text']);assert.doesNotMatch(JSON.stringify(r),/revision|digest|client/);
 const a=await json(await f.request('/admin/comments?letterId='+g.id+'&page=1',{token:ADMIN}));validateComments(a,g.id,true);assert.equal(a.revision,8);f.restart();assert.equal((await json(await f.request('/comments?letterId='+g.id+'&page=1'))).total,7);
});
test('private, pending and missing parents return indistinguishable 404 without reading comments or body',async()=>{
 const f=backendFixture();await json(await write(f,'/submit',guest()));await json(await write(f,'/submit',tree(),'private'));for(const id of [guest().id,tree().id,'missing-letter-00001']){f.accesses.length=0;assert.equal((await f.request('/comments?letterId='+id+'&page=1')).status,404);assert.equal((await write(f,'/comments',comment(id))).status,404);assert.equal(f.accesses.some(k=>k==='comments:'+id||k==='letter:'+id),false);}
});
test('public post and comment endpoints enforce origin, JSON shape, common write limits and no fake admin identities',async()=>{
 const f=backendFixture(),g=guest();assert.equal((await f.request('/post',{method:'POST',body:g,origin:null})).status,403);assert.equal((await f.request('/comments',{method:'POST',body:comment(g.id),origin:'https://evil.test'})).status,403);await json(await write(f,'/post',g));assert.equal((await write(f,'/comments',comment(g.id))).status,429);f.advance(60000);await json(await write(f,'/comments',comment(g.id)));
 for(const extra of [{author:'admin'},{kind:'treehole'},{revision:1},{status:'approved'}])assert.equal((await write(f,'/comments',{...comment(g.id),...extra},'extra-ip')).status,400);
 assert.throws(()=>validateCommentSubmission({...comment(g.id),text:'兔'.repeat(241)}));assert.throws(()=>validateCommentSubmission({...comment(g.id),text:'x\u0000'}));
});
test('comment idempotency survives deletion and cannot resurrect parent or comment',async()=>{
 const f=backendFixture(),g=guest(),c=comment(g.id);await json(await write(f,'/post',g));const r=await json(await write(f,'/comments',c,'comment-ip'));assert.equal(r.replay,false);assert.equal((await json(await write(f,'/comments',c,'comment-ip'))).replay,true);assert.equal((await write(f,'/comments',{...c,text:'另一条'},'comment-ip')).status,409);assert.equal((await write(f,'/comments',c,'other-ip')).status,409);
 await json(await remove(f,g.id,2,c.id));assert.equal((await json(await write(f,'/comments',c,'comment-ip'))).replay,true);assert.equal((await json(await f.request('/comments?letterId='+g.id+'&page=1'))).total,0);
 await json(await remove(f,g.id,3,null,'delete-parent-00001'));assert.equal((await json(await write(f,'/comments',c,'comment-ip'))).replay,true);assert.equal((await json(await write(f,'/post',g))).published,true);assert.equal((await json(await f.request('/letters?page=1'))).total,0);
});
test('comment deletion requires server auth, confirmation revision and only deletes the selected child',async()=>{
 const f=backendFixture(),g=guest(),c=comment(g.id);await json(await write(f,'/post',g));await json(await write(f,'/comments',c,'one'));await json(await write(f,'/comments',comment(g.id,'visitor-comment-00002'),'two'));
 const cmd={...action(g.id,3,'delete-comment'),commentId:c.id};assert.equal((await f.request('/admin/action',{method:'POST',body:cmd})).status,401);assert.equal((await f.mailbox.fetch(new Request('https://internal/admin/comments?letterId='+g.id+'&page=1',{headers:{'X-Mailbox-Client':'a'.repeat(64)}}))).status,401);
 assert.equal((await remove(f,g.id,1,c.id)).status,409);await json(await remove(f,g.id,3,c.id));const r=await json(await f.request('/comments?letterId='+g.id+'&page=1'));assert.deepEqual(r.comments.map(c=>c.id),['visitor-comment-00002']);assert.equal((await json(await f.request('/letters?page=1'))).total,1);
 assert.equal((await f.request('/admin/comments?letterId='+g.id+'&page=1')).status,401);
});
test('new comment invalidates a stale parent deletion, and parent deletion atomically cascades all children',async()=>{
 const f=backendFixture(),g=guest();await json(await write(f,'/post',g));await json(await write(f,'/comments',comment(g.id),'visitor'));assert.equal((await remove(f,g.id,1)).status,409);await json(await remove(f,g.id,2));const keys=f.storage.snapshot();assert.equal(keys.has('letter:'+g.id),false);assert.equal(keys.has('comments:'+g.id),false);assert.equal((await f.request('/comments?letterId='+g.id+'&page=1')).status,404);
});
test('transaction failures retain parent, comments and receipts; same intent can be retried safely',async()=>{
 const f=backendFixture(),g=guest(),c=comment(g.id);await json(await write(f,'/post',g));f.fail(true);assert.equal((await write(f,'/comments',c,'visitor')).status,503);assert.equal(f.storage.snapshot().has('comments:'+g.id),false);assert.equal(f.storage.snapshot().has('receipt:comment:'+c.id),false);assert.equal(await revision(f,g.id),1);f.fail(false);f.advance(60000);await json(await write(f,'/comments',c,'visitor'));
 f.fail(true);assert.equal((await remove(f,g.id,2,c.id)).status,503);assert.equal((await json(await f.request('/comments?letterId='+g.id+'&page=1'))).total,1);assert.equal(await revision(f,g.id),2);f.fail(false);await json(await remove(f,g.id,2,c.id));assert.equal((await json(await f.request('/comments?letterId='+g.id+'&page=1'))).total,0);
});
test('damaged comment storage fails closed without clearing records; parent deletion can still remove it',async()=>{
 const f=backendFixture(),g=guest();await json(await write(f,'/post',g));const damaged={version:9,comments:[{text:'DO NOT RESET'}]};await f.storage.put('comments:'+g.id,damaged);assert.equal((await f.request('/comments?letterId='+g.id+'&page=1')).status,503);assert.equal((await write(f,'/comments',comment(g.id),'visitor')).status,503);assert.deepEqual(f.storage.snapshot().get('comments:'+g.id),damaged);await json(await remove(f,g.id,1));assert.equal(f.storage.snapshot().has('comments:'+g.id),false);
});
test('new client validates all responses, keeps tokens in headers and refuses legacy accepted as published',async()=>{
 const f=backendFixture(),g=guest(),calls=[];const client=createMailboxClient('https://mail.test',{fetcher:async(url,options)=>{calls.push({url,options});return f.request(new URL(url).pathname+new URL(url).search,{method:options.method,body:options.body,token:options.headers.Authorization?.slice(7),ip:'client'});}});
 assert.equal((await client.community()).comments,true);await client.post(g);const page=await client.list(1);assert.equal(page.limit,6);f.advance(60000);await client.comment(comment(g.id));await client.comments(g.id,1);await client.comments(g.id,1,ADMIN);await client.adminList('guestbook',ADMIN,1);for(const {url,options} of calls){assert.equal(options.credentials,'omit');assert.equal(options.referrerPolicy,'no-referrer');assert.equal(url.includes(ADMIN),false);}assert.throws(()=>validatePublishedReceipt({version:1,accepted:true,id:g.id,kind:g.kind,receivedAt:1,replay:false},g));
});

test('per-letter comment capacity is bounded and preserves every existing comment',async()=>{
 const f=backendFixture(),g=guest();await json(await write(f,'/post',g));for(let i=0;i<50;i++){f.advance(60000);await json(await write(f,'/comments',comment(g.id,'capacity-comment-'+String(i).padStart(4,'0')),'capacity-'+i));}f.advance(60000);assert.equal((await write(f,'/comments',comment(g.id,'capacity-comment-0051'),'capacity-51')).status,409);assert.equal((await json(await f.request('/comments?letterId='+g.id+'&page=10'))).total,50);
});

test('cross-origin comments and direct posts support browser preflight without requiring read query fields',async()=>{
 const f=backendFixture();for(const path of ['/post','/comments','/admin/action','/admin/comments?letterId=guest-letter-0000001&page=1']){const r=await f.request(path,{method:'OPTIONS',headers:{'Access-Control-Request-Method':path.includes('admin/comments')?'GET':'POST','Access-Control-Request-Headers':'Content-Type, Authorization'}});assert.equal(r.status,204,path);assert.equal(r.headers.get('Access-Control-Allow-Origin'),ORIGIN);assert.match(r.headers.get('Access-Control-Allow-Headers'),/Content-Type/);}assert.equal((await f.request('/comments',{method:'OPTIONS',origin:'https://evil.test'})).status,403);
});
test('corrupt comment receipts fail closed without echoing arbitrary fields',async()=>{
 const f=backendFixture(),g=guest(),c=comment(g.id);await json(await write(f,'/post',g));await json(await write(f,'/comments',c,'visitor'));const key='receipt:comment:'+c.id,raw=f.storage.snapshot().get(key);await f.storage.put(key,{...raw,result:{...raw.result,privateText:'never return this'}});const r=await write(f,'/comments',c,'visitor');assert.equal(r.status,503);assert.doesNotMatch(await r.text(),/never return this/);
});
