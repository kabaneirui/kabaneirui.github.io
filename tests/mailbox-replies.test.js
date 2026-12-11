import test from 'node:test';
import assert from 'node:assert/strict';
import {readFileSync} from 'node:fs';
import {replyText,validateReply,validateAction,validatePublicLetters,validateAdminLetters} from '../assets/mailbox/schema.js';
import {createMailboxClient} from '../assets/mailbox/client.js';
import {mountMailbox,replyNote} from '../assets/mailbox/ui.js';
import {mountMailboxAdmin} from '../assets/mailbox/admin.js';
import {backendFixture,guest,tree,action,ADMIN,ORIGIN} from './helpers/mailbox-fixture.js';
import {domFixture,flush} from './helpers/mailbox-dom.js';

const TIME=1796954400000;
const publicEntry={id:'reply-public-letter-001',nickname:'兔友',avatar:'rabbit',text:'原始留言',createdAt:TIME};
const approved={...publicEntry,kind:'guestbook',status:'approved',revision:3,reply:null};
const privateEntry={id:'reply-private-letter-01',kind:'treehole',status:'private',revision:2,createdAt:TIME,text:'合成私密内容'};
const note={text:'谢谢你来玩！',updatedAt:TIME+1000};
const err=status=>Object.assign(Error('测试服务失败'),{status});
const rejectStatus=status=>e=>e.status===status;
const replyCommand=(entry=approved,text=note.text,id='reply-admin-action-0001')=>({...action(entry.id,entry.revision,'reply',id),text});
const flatten=node=>[node.textContent,...node.children.map(flatten)].join(' ');
const jsonResponse=(value,status=200)=>new Response(JSON.stringify(value),{status});
async function seed(f=backendFixture()){
  const g=guest(),t=tree();
  assert.equal((await f.request('/submit',{method:'POST',body:g})).status,201);
  assert.equal((await f.request('/submit',{method:'POST',body:t,ip:'10.0.0.2'})).status,201);
  assert.equal((await f.request('/admin/action',{method:'POST',token:ADMIN,body:action(g.id)})).status,200);
  return {f,g,t,entry:{id:g.id,revision:3}};
}
async function manage(f,command){return f.request('/admin/action',{method:'POST',token:ADMIN,body:command});}
const publicList=async f=>(await f.request('/letters?replies=1')).json();
const adminList=async f=>(await f.request('/admin/letters?kind=guestbook&replies=1',{token:ADMIN})).json();

// Strict DTOs: no author/identity fields, no private replies, old envelopes remain valid.
test('reply text normalizes NFC, whitespace and line endings and counts Unicode codepoints',()=>{
  assert.equal(replyText(' e\u0301\r\n🐰 '),'é\n🐰');
  assert.equal([...replyText('🐰'.repeat(240))].length,240);
  for(const value of ['',null,12,'兔'.repeat(241),'x\u0000','x\u202e','x\u2066'])assert.throws(()=>replyText(value),rejectStatus(400));
});
test('reply DTO accepts only text and server updatedAt with valid timestamps',()=>{
  assert.deepEqual(validateReply(note),note);
  for(const value of [null,{}, {...note,author:'伪造站长'},{...note,id:'extra'},{...note,updatedAt:-1},{...note,updatedAt:Infinity},{...note,text:'兔'.repeat(241)}])assert.throws(()=>validateReply(value),rejectStatus(502));
});
test('reply and withdrawal commands have exact fields and retain old moderation serialization',()=>{
  const old=action(approved.id);assert.equal(JSON.stringify(validateAction(old)),JSON.stringify(old));
  assert.equal(validateAction(replyCommand(approved,'  你好\r\n兔友  ')).text,'你好\n兔友');
  assert.deepEqual(validateAction(action(approved.id,3,'withdraw-reply')),action(approved.id,3,'withdraw-reply'));
  const {text,...missing}=replyCommand();
  for(const value of [missing,{...replyCommand(),updatedAt:TIME},{...replyCommand(),author:'兔'},{...replyCommand(),revision:0},{...action(approved.id,3,'withdraw-reply'),text:'extra'},{...action(approved.id),text:'extra'}])assert.throws(()=>validateAction(value),rejectStatus(400));
});
test('public wall accepts legacy, null and valid reply DTOs but refuses identity injection',()=>{
  for(const extra of [{},{reply:null},{reply:note}])assert.deepEqual(validatePublicLetters({version:1,letters:[{...publicEntry,...extra}]}).letters[0],{...publicEntry,...extra});
  for(const extra of [{reply:{...note,author:'站长'}},{reply:undefined},{reply:note,email:'x'},{reply:{text:note.text}}])assert.throws(()=>validatePublicLetters({version:1,letters:[{...publicEntry,...extra}]}));
});
test('admin accepts approved replies and pending null only; treehole remains exact original DTO',()=>{
  const validate=(entry,kind='guestbook')=>validateAdminLetters({version:1,kind,letters:[entry]},kind);
  assert.deepEqual(validate({...approved,reply:note}).letters[0].reply,note);
  assert.equal(validate({...approved,status:'pending'}).letters[0].reply,null);
  assert.throws(()=>validate({...approved,status:'pending',reply:note}),rejectStatus(502));
  assert.deepEqual(validate(privateEntry,'treehole').letters[0],privateEntry);
  for(const extra of [{reply:null},{reply:note},{nickname:'匿名'},{author:'站长'}])assert.throws(()=>validate({...privateEntry,...extra},'treehole'),rejectStatus(502));
});

// Separate reply keys, atomic persistence, idempotent commands and permission isolation.
test('publish, edit and withdraw preserve original letter, use server time and advance selected revision',async()=>{
  const {f,g,t,entry}=await seed();const original=await f.storage.get('letter:'+g.id),privateOriginal=await f.storage.get('letter:'+t.id);
  f.advance(1000);const publish=replyCommand(entry);let response=await manage(f,publish);assert.equal(response.status,200);
  const receipt=await response.json();assert.deepEqual(Object.keys(receipt).sort(),['id','ok','revision','version']);assert.equal(receipt.revision,4);
  assert.deepEqual((await publicList(f)).letters[0].reply,note);assert.deepEqual(await f.storage.get('letter:'+g.id),original);
  let listed=(await adminList(f)).letters[0];assert.equal(listed.revision,4);assert.equal(listed.status,'approved');assert.equal(listed.createdAt,TIME);
  f.advance(1000);response=await manage(f,replyCommand(listed,'修改后的问候','reply-edit-action-00001'));assert.equal(response.status,200);
  listed=(await adminList(f)).letters[0];assert.deepEqual(listed.reply,{text:'修改后的问候',updatedAt:TIME+2000});assert.equal(listed.revision,5);
  assert.equal((await manage(f,action(g.id,5,'withdraw-reply','reply-withdraw-act-001'))).status,200);
  assert.equal((await publicList(f)).letters[0].reply,null);assert.equal((await adminList(f)).letters[0].revision,6);
  assert.deepEqual(await f.storage.get('letter:'+g.id),original);assert.deepEqual(await f.storage.get('letter:'+t.id),privateOriginal);
});
test('default public and admin DTOs never read or expose reply keys; opt-in returns reply',async()=>{
  const {f,entry}=await seed();await manage(f,replyCommand(entry));f.accesses.length=0;
  for(const path of ['/letters','/admin/letters?kind=guestbook']){
    const response=await f.request(path,{token:path.startsWith('/admin')?ADMIN:undefined});assert.equal(response.status,200);
    assert.ok(!('reply' in (await response.json()).letters[0]));
  }
  assert.ok(!f.accesses.some(k=>k.startsWith('reply:')));
  f.accesses.length=0;assert.equal((await publicList(f)).letters[0].reply.text,note.text);assert.ok(f.accesses.includes('reply:'+entry.id));
  assert.ok(!f.accesses.some(k=>k.includes('tree-letter')));
});
test('reply query is strict, rejects private opt-in and preserves original private list fields',async()=>{
  const {f}=await seed();
  for(const path of ['/letters?replies=0','/letters?replies=1&replies=1','/letters?replies=1&extra=x','/admin/letters?kind=treehole&replies=1','/admin/letters?kind=guestbook&kind=guestbook&replies=1','/admin/letters?kind=guestbook&replies=yes','/health?replies=1','/submit?replies=1','/admin/action?replies=1']){
    assert.equal((await f.request(path,{token:ADMIN,method:path.includes('/submit')||path.includes('/action')?'POST':'GET',body:path.includes('/submit')?guest():path.includes('/action')?replyCommand():undefined})).status,400,path);
  }
  f.accesses.length=0;const response=await f.request('/admin/letters?kind=treehole',{token:ADMIN});assert.equal(response.status,200);
  const listed=(await response.json()).letters[0];assert.deepEqual(Object.keys(listed).sort(),['createdAt','id','kind','revision','status','text']);assert.ok(!f.accesses.some(k=>k.startsWith('reply:')));
});
test('pending and private letters cannot be replied to or withdrawn even with valid credentials',async()=>{
  const f=backendFixture(),g=guest(),t=tree();await f.request('/submit',{method:'POST',body:g});await f.request('/submit',{method:'POST',body:t,ip:'10.0.0.2'});
  const meta=await f.storage.get('meta');f.accesses.length=0;
  for(const [letterId,revision] of [[g.id,1],[t.id,2]])for(const kind of ['reply','withdraw-reply']){
    const command=action(letterId,revision,kind,`reject-${kind}-${revision}-0001`);if(kind==='reply')command.text='不能发布';
    assert.equal((await manage(f,command)).status,403);
  }
  assert.deepEqual(await f.storage.get('meta'),meta);assert.ok(!f.accesses.some(k=>k.startsWith('reply:')));
  const listed=(await adminList(f)).letters[0];assert.equal(listed.status,'pending');assert.equal(listed.reply,null);
});
test('reply mutations require bearer authentication, trusted origin, and independent DO authentication',async()=>{
  const {f,entry}=await seed();const command=replyCommand(entry),meta=await f.storage.get('meta');
  for(const options of [{},{token:'c'.repeat(64)},{token:ADMIN,origin:null},{token:ADMIN,origin:'https://evil.example'}]){
    const response=await f.request('/admin/action',{method:'POST',body:command,...options});assert.equal(response.status,options.token===ADMIN?403:401);
  }
  const response=await f.mailbox.fetch(new Request('https://mailbox.internal/admin/action',{method:'POST',headers:{'Content-Type':'application/json','X-Mailbox-Client':'d'.repeat(64)},body:JSON.stringify(command)}));assert.equal(response.status,401);
  assert.deepEqual(await f.storage.get('meta'),meta);assert.equal(await f.storage.get('reply:'+entry.id),undefined);
});
test('withdrawal without a reply and stale revisions reject without modifying metadata',async()=>{
  const {f,entry}=await seed();const meta=await f.storage.get('meta');
  assert.equal((await manage(f,action(entry.id,3,'withdraw-reply'))).status,409);
  assert.deepEqual(await f.storage.get('meta'),meta);
  await manage(f,replyCommand(entry));const published=await f.storage.get('meta');
  assert.equal((await manage(f,replyCommand(entry,'旧页面覆盖','stale-reply-action-0001'))).status,409);
  assert.deepEqual(await f.storage.get('meta'),published);assert.equal((await publicList(f)).letters[0].reply.text,note.text);
});
test('same reply ID replays original receipt across restart and does not change timestamp',async()=>{
  const {f,entry}=await seed();const command=replyCommand(entry),first=await (await manage(f,command)).json(),meta=await f.storage.get('meta'),saved=await f.storage.get('reply:'+entry.id);
  f.advance(61000);f.restart();assert.deepEqual(await (await manage(f,command)).json(),first);assert.deepEqual(await f.storage.get('reply:'+entry.id),saved);assert.deepEqual(await f.storage.get('meta'),meta);
  assert.equal((await manage(f,{...command,text:'同编号另一内容'})).status,409);
});
test('replaying old publish after withdrawal or deletion never resurrects a reply or letter',async()=>{
  for(const removal of ['withdraw-reply','delete']){
    const {f,entry}=await seed();const command=replyCommand(entry),first=await (await manage(f,command)).json();
    assert.equal((await manage(f,action(entry.id,4,removal,`remove-${removal}-0001`))).status,200);const meta=await f.storage.get('meta');
    assert.deepEqual(await (await manage(f,command)).json(),first);assert.deepEqual(await f.storage.get('meta'),meta);assert.equal(await f.storage.get('reply:'+entry.id),undefined);
    assert.equal((await publicList(f)).letters.length,removal==='delete'?0:1);
  }
});
test('concurrent reply edits serialize, allowing only one command for a selected revision',async()=>{
  const {f,entry}=await seed();const responses=await Promise.all([manage(f,replyCommand(entry,'第一封','concurrent-reply-00001')),manage(f,replyCommand(entry,'第二封','concurrent-reply-00002'))]);
  // Authentication/digest work may finish in either order; only one selected revision can commit.
  assert.deepEqual(responses.map(r=>r.status).sort((a,b)=>a-b),[200,409]);
  const winner=responses.findIndex(r=>r.status===200);
  assert.equal((await publicList(f)).letters[0].reply.text,['第一封','第二封'][winner]);
  assert.equal((await f.storage.get('meta')).revision,4);
});
test('transaction failure rolls back reply, index and receipt and retry commits exactly once',async()=>{
  for(const kind of ['reply','withdraw-reply','delete']){
    const {f,entry}=await seed();await manage(f,replyCommand(entry));const original=await f.storage.get('reply:'+entry.id),meta=await f.storage.get('meta');
    const command=action(entry.id,4,kind,`atomic-${kind}-action-0001`);if(kind==='reply')command.text='不应部分保存';
    f.fail(true);assert.equal((await manage(f,command)).status,503);assert.deepEqual(await f.storage.get('reply:'+entry.id),original);assert.deepEqual(await f.storage.get('meta'),meta);assert.deepEqual(f.mailbox.meta,meta);assert.equal(await f.storage.get('receipt:admin:'+command.id),undefined);
    f.fail(false);f.restart();assert.equal((await manage(f,command)).status,200);assert.equal((await f.storage.get('meta')).revision,5);
  }
});
test('corrupt replies fail closed on opt-in reads and edits; legacy reads still preserve original letter',async()=>{
  const {f,entry}=await seed();const corrupt={text:'损坏的回信',updatedAt:-1};await f.storage.put('reply:'+entry.id,corrupt);const meta=await f.storage.get('meta');
  for(const path of ['/letters?replies=1','/admin/letters?kind=guestbook&replies=1'])assert.equal((await f.request(path,{token:ADMIN})).status,503);
  for(const command of [replyCommand(entry),action(entry.id,3,'withdraw-reply','corrupt-withdraw-act-01')])assert.equal((await manage(f,command)).status,503);
  assert.deepEqual(await f.storage.get('reply:'+entry.id),corrupt);assert.deepEqual(await f.storage.get('meta'),meta);
  const legacy=await f.request('/letters');assert.equal(legacy.status,200);assert.equal((await legacy.json()).letters[0].text,'公开的小纸条');
});
test('delete removes selected letter and reply only, leaving private and unrelated letters intact',async()=>{
  const {f,g,t,entry}=await seed();await manage(f,replyCommand(entry));const other=guest('other-public-letter-001');await f.request('/submit',{method:'POST',body:other,ip:'10.0.0.3'});await manage(f,action(other.id,5,'approve','approve-other-action-001'));await manage(f,replyCommand({id:other.id,revision:6},'另一封回信','other-reply-action-0001'));
  const savedPrivate=await f.storage.get('letter:'+t.id),savedOther=await f.storage.get('letter:'+other.id),savedReply=await f.storage.get('reply:'+other.id);
  assert.equal((await manage(f,action(g.id,4,'delete','delete-replied-act-001'))).status,200);
  assert.equal(await f.storage.get('letter:'+g.id),undefined);assert.equal(await f.storage.get('reply:'+g.id),undefined);
  assert.deepEqual(await f.storage.get('letter:'+t.id),savedPrivate);assert.deepEqual(await f.storage.get('letter:'+other.id),savedOther);assert.deepEqual(await f.storage.get('reply:'+other.id),savedReply);
});
test('visitor submission cannot forge replies or server timestamps',async()=>{
  const f=backendFixture();for(const extra of [{reply:note},{action:'reply'},{updatedAt:TIME},{author:'三月兔'}])assert.equal((await f.request('/submit',{method:'POST',body:{...guest(),...extra}})).status,400);
  assert.deepEqual((await f.request('/letters?replies=1').then(r=>r.json())).letters,[]);
});

// Client opt-in is compatible with cached legacy code / old backends, not a downgrade on errors.
test('client opts into public and admin guest replies, never treehole, using only header credentials',async()=>{
  const calls=[],client=createMailboxClient('https://mailbox.example',{fetcher:async(url,options)=>{calls.push({url,options});return jsonResponse(url.includes('/admin')?{version:1,kind:url.includes('treehole')?'treehole':'guestbook',letters:[]}:{version:1,letters:[]});}});
  await client.list();await client.adminList('guestbook',ADMIN);await client.adminList('treehole',ADMIN);
  assert.deepEqual(calls.map(c=>c.url),['https://mailbox.example/letters?replies=1','https://mailbox.example/admin/letters?kind=guestbook&replies=1','https://mailbox.example/admin/letters?kind=treehole']);
  assert.ok(calls.every(c=>!c.url.includes(ADMIN)&&c.options.credentials==='omit'&&c.options.referrerPolicy==='no-referrer'&&c.options.cache==='no-store'));
  assert.equal(calls[0].options.headers.Authorization,undefined);assert.equal(calls[1].options.headers.Authorization,'Bearer '+ADMIN);
});
test('legacy 400 falls back once, disables reply actions and keeps old moderation usable',async()=>{
  const paths=[],client=createMailboxClient('https://mailbox.example',{fetcher:async(url,options)=>{paths.push(url);if(url.includes('replies=1'))return jsonResponse({error:'旧接口不接受额外参数'},400);if(options.method==='POST'){const command=JSON.parse(options.body);return jsonResponse({version:1,ok:true,id:command.id,revision:2});}return jsonResponse(url.includes('/admin')?{version:1,kind:'guestbook',letters:[]}:{version:1,letters:[]});}});
  await client.list();assert.equal(client.supportsReplies,false);await client.list();await client.adminList('guestbook',ADMIN);
  assert.equal(paths.filter(p=>p.includes('replies=1')).length,1);const count=paths.length;
  for(const command of [replyCommand(),action(approved.id,3,'withdraw-reply')])await assert.rejects(()=>client.action(command,ADMIN),rejectStatus(400));assert.equal(paths.length,count);
  assert.equal((await client.action(action(approved.id),ADMIN)).ok,true);
});
test('legacy admin fallback preserves token in both headers and avoids another query probe',async()=>{
  const calls=[],client=createMailboxClient('https://mailbox.example',{fetcher:async(url,options)=>{calls.push({url,options});return url.includes('replies=1')?jsonResponse({error:'旧版'},400):jsonResponse({version:1,kind:'guestbook',letters:[]});}});
  await client.adminList('guestbook',ADMIN);await client.adminList('guestbook',ADMIN);assert.equal(calls.length,3);assert.ok(calls.every(c=>c.options.headers.Authorization==='Bearer '+ADMIN));assert.equal(client.supportsReplies,false);
});
test('permission, throttling and outage responses never trigger a legacy fallback or false success',async()=>{
  for(const status of [401,403,429,503]){
    let calls=0;const client=createMailboxClient('https://mailbox.example',{fetcher:async()=>{calls++;return jsonResponse({error:'拒绝'},status);}});
    await assert.rejects(()=>client.adminList('guestbook',ADMIN),rejectStatus(status));assert.equal(calls,1);assert.equal(client.supportsReplies,true);
  }
});
test('malformed success reply DTO never triggers legacy downgrade',async()=>{
  let calls=0;const client=createMailboxClient('https://mailbox.example',{fetcher:async()=>{calls++;return jsonResponse({version:1,letters:[{...publicEntry,reply:{...note,author:'伪造站长'}}]});}});
  await assert.rejects(()=>client.list(),rejectStatus(502));assert.equal(calls,1);assert.equal(client.supportsReplies,true);
});
test('new client works end-to-end with in-memory Worker without changing production configuration',async()=>{
  const {f,entry}=await seed();const client=createMailboxClient('https://test.invalid',{fetcher:(url,options)=>f.request(new URL(url).pathname+new URL(url).search,{method:options.method,body:options.body,token:options.headers.Authorization?.slice(7),origin:ORIGIN})});
  assert.equal((await client.list()).letters[0].reply,null);assert.equal((await client.action(replyCommand(entry),ADMIN)).revision,4);assert.equal((await client.list()).letters[0].reply.text,note.text);
  const listed=(await client.adminList('guestbook',ADMIN)).letters[0];assert.equal(listed.revision,4);await client.action(action(entry.id,4,'withdraw-reply','e2e-withdraw-action-001'),ADMIN);assert.equal((await client.list()).letters[0].reply,null);
});

function adminFixture({entries=[approved],supportsReplies=true,list,perform}={}){
  const f=domFixture(),calls={lists:[],actions:[]};let state=structuredClone(entries);
  const client={supportsReplies,health:async()=>({ready:true}),adminList:async(kind,token)=>{calls.lists.push({kind,token});return list?list(kind,calls.lists.length,state):{letters:kind==='treehole'?[privateEntry]:structuredClone(state)};},action:async(command,token)=>{calls.actions.push({command:structuredClone(command),token});if(perform)await perform(command,calls.actions.length);state=state.map(e=>e.id!==command.letterId?e:{...e,revision:e.revision+1,reply:command.action==='reply'?{text:command.text,updatedAt:TIME+2000}:null});return {version:1,ok:true,id:command.id,revision:4};}};
  const controller=mountMailboxAdmin(f.root,{hostWindow:f.win,getAPI:async()=> 'https://mailbox.example',clientFactory:()=>client,newId:f.newId});
  return {...f,calls,controller,async login(){f.node('admin-token').value=ADMIN;await controller.login();},choose(kind,index=0){const button=f.node('admin-list').children[index].children[2].children.find(n=>n.dataset.mailAction===kind);assert.ok(button,kind);f.node('admin-list').fire('click',{target:button});},draft(text=note.text){f.node('admin-reply-text').value=text;f.node('admin-reply-text').fire('input');},choices:()=>f.node('admin-list').children[0].children[2].children.map(n=>n.dataset.mailAction)};
}
test('pixel reply note has fixed signature, literal text, accessible heading and authoritative time',()=>{
  const f=domFixture(),reply={text:'<img src=x onerror=steal()>',updatedAt:TIME+1000,author:'伪造作者'};const card=replyNote(f.document,reply);
  assert.equal(card.attrs['aria-label'],'三月兔的公开回信');assert.equal(card.children[0].children[0].textContent,'✉ 三月兔回复');assert.equal(card.children[0].children[1].dateTime,new Date(TIME+1000).toISOString());assert.equal(card.children[1].textContent,reply.text);assert.doesNotMatch(flatten(card),/伪造作者/);
});
test('public wall renders a reply beneath the original letter; treehole never displays the wall',async()=>{
  const f=domFixture();const controller=mountMailbox(f.root,{hostWindow:f.win,getAPI:async()=> 'https://mailbox.example',clientFactory:()=>({health:async()=>({ready:true}),list:async()=>({letters:[{...publicEntry,reply:note}]})})});controller.open();await flush();
  const card=f.node('mail-list').children[0];assert.equal(card.children[1].textContent,publicEntry.text);assert.equal(card.children[2].children[1].textContent,note.text);f.click('mail-tree-tab');assert.equal(f.node('mail-list-section').hidden,true);controller.dispose();
});
test('reply actions exist only for approved guestbook, not pending or private cards',async()=>{
  const f=adminFixture({entries:[approved,{...approved,id:'pending-reply-letter-001',status:'pending',revision:1}]});await f.login();assert.deepEqual(f.choices(),['write-reply','delete']);assert.deepEqual(f.node('admin-list').children[1].children[2].children.map(n=>n.dataset.mailAction),['approve','delete']);await f.controller.refresh('treehole');assert.deepEqual(f.choices(),['delete']);f.controller.dispose();
});
test('editing sends nothing, invalid drafts never confirm, and cancellation retains then clears draft',async()=>{
  const f=adminFixture();await f.login();f.choose('write-reply');assert.equal(f.node('admin-reply-editor').hidden,false);assert.equal(f.document.activeElement,f.node('admin-reply-text'));assert.equal(f.calls.actions.length,0);assert.equal(f.node('admin-refresh').disabled,true);
  for(const text of ['', '兔'.repeat(241),'x\u0000']){f.draft(text);f.controller.prepareReply();assert.equal(f.node('admin-confirm').hidden,true);assert.equal(f.calls.actions.length,0);}
  f.draft();f.controller.prepareReply();assert.equal(f.node('admin-confirm').hidden,false);assert.match(f.node('admin-confirm-text').textContent,/所有访客可见/);assert.equal(f.node('admin-reply-fields').disabled,true);f.click('admin-confirm-no');assert.equal(f.node('admin-reply-text').value,note.text);assert.equal(f.node('admin-reply-fields').disabled,false);
  f.click('admin-reply-cancel');assert.equal(f.node('admin-reply-editor').hidden,true);assert.equal(f.node('admin-reply-text').value,'');assert.equal(f.node('admin-refresh').disabled,false);assert.equal(f.calls.actions.length,0);f.controller.dispose();
});
test('confirmed reply sends normalized snapshot, refreshes server time and keeps original text',async()=>{
  const f=adminFixture();await f.login();f.choose('write-reply');f.draft('  你好\r\n兔友  ');f.controller.prepareReply();assert.equal(f.calls.actions.length,0);await f.controller.confirm();
  assert.equal(f.calls.actions.length,1);const {command,token}=f.calls.actions[0];assert.equal(command.text,'你好\n兔友');assert.equal(command.revision,approved.revision);assert.equal(command.letterId,approved.id);assert.equal(token,ADMIN);assert.deepEqual(Object.keys(command).sort(),['action','id','letterId','revision','text','version']);
  const card=f.node('admin-list').children[0];assert.equal(card.children[1].textContent,approved.text);assert.equal(card.children[3].children[0].children[1].dateTime,new Date(TIME+2000).toISOString());assert.equal(f.node('admin-reply-editor').hidden,true);assert.equal(f.node('admin-confirm').hidden,true);assert.match(f.node('admin-status').textContent,/回信已发布/);f.controller.dispose();
});
test('existing reply is prefilled for modification and withdrawal preserves original card',async()=>{
  const f=adminFixture({entries:[{...approved,reply:note}]});await f.login();assert.deepEqual(f.choices(),['write-reply','delete','withdraw-reply']);f.choose('write-reply');assert.equal(f.node('admin-reply-text').value,note.text);f.draft('新的回信');f.controller.prepareReply();await f.controller.confirm();assert.equal(f.node('admin-list').children[0].children[3].children[1].textContent,'新的回信');
  f.choose('withdraw-reply');assert.match(f.node('admin-confirm-text').textContent,/原留言仍保留/);assert.equal(f.calls.actions.length,1);await f.controller.confirm();assert.equal(f.calls.actions[1].command.action,'withdraw-reply');assert.ok(!('text' in f.calls.actions[1].command));assert.equal(f.node('admin-list').children.length,1);assert.equal(f.node('admin-list').children[0].children.length,3);assert.equal(f.node('admin-list').children[0].children[1].textContent,approved.text);f.controller.dispose();
});
test('uncertain publish freezes exact command and retries same ID even if textarea is tampered with',async()=>{
  const f=adminFixture({perform:async(_command,n)=>{if(n===1)throw err(503);}});await f.login();f.choose('write-reply');f.draft();f.controller.prepareReply();await f.controller.confirm();assert.equal(f.node('admin-confirm').hidden,false);assert.equal(f.node('admin-reply-fields').disabled,true);assert.equal(f.node('admin-confirm-yes').disabled,false);f.draft('不该发送的另一内容');await f.controller.confirm();assert.deepEqual(f.calls.actions[0],f.calls.actions[1]);assert.equal(f.node('admin-list').children[0].children[3].children[1].textContent,note.text);f.controller.dispose();
});
test('known conflict disables reconfirmation until cancellation; never repeats rejected command',async()=>{
  const f=adminFixture({perform:async()=>{throw err(409);}});await f.login();f.choose('write-reply');f.draft();f.controller.prepareReply();await f.controller.confirm();assert.equal(f.node('admin-confirm-yes').disabled,true);await f.controller.confirm();assert.equal(f.calls.actions.length,1);assert.match(f.node('admin-status').textContent,/取消编辑并刷新/);f.click('admin-confirm-no');f.click('admin-reply-cancel');await f.controller.refresh();assert.equal(f.calls.lists.length,2);f.controller.dispose();
});
test('confirmed write followed by list failure stays successful and never becomes a retryable publish',async()=>{
  const f=adminFixture({list:async(_kind,n,state)=>{if(n>1)throw err(503);return {letters:state};}});await f.login();f.choose('write-reply');f.draft();f.controller.prepareReply();await f.controller.confirm();assert.equal(f.node('admin-confirm').hidden,true);assert.equal(f.node('admin-reply-editor').hidden,true);assert.match(f.node('admin-status').textContent,/回信已发布.*刷新失败.*不要重复发布/);await f.controller.confirm();assert.equal(f.calls.actions.length,1);f.controller.dispose();
});
test('hide, pagehide, lock and disposal erase reply drafts, confirmation and token without writes',async()=>{
  for(const exit of ['hide','pagehide','lock','dispose']){
    const f=adminFixture();await f.login();f.choose('write-reply');f.draft('仅在本页的草稿');f.controller.prepareReply();
    if(exit==='hide'){f.document.hidden=true;f.document.fire('visibilitychange');}else if(exit==='pagehide')f.win.fire('pagehide');else if(exit==='lock')f.controller.lock();else f.controller.dispose();
    assert.equal(f.controller.authenticated,false);assert.equal(f.node('admin-reply-text').value,'');assert.equal(f.node('admin-reply-title').textContent,'');assert.equal(f.node('admin-confirm-text').textContent,'');assert.equal(f.node('admin-list').children.length,0);assert.equal(f.node('admin-panel').hidden,true);assert.equal(f.calls.actions.length,0);f.controller.dispose();
  }
});
test('late reply write and post-write list response cannot revive a locked admin page',async()=>{
  for(const phase of ['action','list']){
    let release;const f=adminFixture(phase==='action'?{perform:()=>new Promise(resolve=>release=resolve)}:{list:async(_kind,n,state)=>n===1?{letters:state}:new Promise(resolve=>release=resolve)});await f.login();f.choose('write-reply');f.draft();f.controller.prepareReply();const pending=f.controller.confirm();await flush();f.controller.lock();const message=f.node('admin-status').textContent;release(phase==='list'?{letters:[{...approved,reply:note}]}:undefined);await pending;
    assert.equal(f.controller.authenticated,false);assert.equal(f.node('admin-list').children.length,0);assert.equal(f.node('admin-reply-text').value,'');assert.equal(f.node('admin-status').textContent,message);f.controller.dispose();
  }
});
test('legacy admin backend hides reply controls but pending moderation remains available',async()=>{
  const f=adminFixture({supportsReplies:false,entries:[approved,{...approved,id:'legacy-pending-letter01',status:'pending'}]});await f.login();assert.deepEqual(f.choices(),['delete']);assert.equal(f.node('admin-replies-unavailable').hidden,false);assert.deepEqual(f.node('admin-list').children[1].children[2].children.map(n=>n.dataset.mailAction),['approve','delete']);await f.controller.refresh('treehole');assert.equal(f.node('admin-replies-unavailable').hidden,true);assert.deepEqual(f.choices(),['delete']);f.controller.dispose();
});
test('reply assets are local, versioned, private-data-free and introduce no persistence or hotkeys',()=>{
  const read=path=>readFileSync(new URL('../'+path,import.meta.url),'utf8'),html=read('mailbox-admin/index.html'),code=read('assets/mailbox/admin.js');assert.match(html,/admin-reply-editor/);assert.match(html,/mail-feedback-v1/);assert.match(read('assets/arcade/app.js'),/mailbox\/ui.js\?mail-feedback-v1/);assert.doesNotMatch(code,/innerHTML|localStorage|sessionStorage|indexedDB|console\.|keydown/);assert.match(read('assets/mailbox/mailbox.css'),/\.mailbox-reply/);
});

test('local demo keeps its flag on the management link, never overrides production or ordinary local links',()=>{
  for(const href of ['http://localhost:4185/?mailbox-demo=1','http://127.0.0.1:4185/?mailbox-demo=1','https://kabaneirui.github.io/?mailbox-demo=1','http://localhost:4185/']){
    const f=domFixture();f.win.location.href=href;f.node('mail-admin-link').setAttribute('href','/mailbox-admin/');const c=mountMailbox(f.root,{hostWindow:f.win});
    assert.equal(f.node('mail-admin-link').attrs.href,href.includes('4185/?')?'/mailbox-admin/?mailbox-demo=1':'/mailbox-admin/');c.dispose();
  }
});
test('admin local demo return link preserves demo mode but production return link stays unchanged',()=>{
  for(const href of ['http://localhost:4185/mailbox-admin/?mailbox-demo=1','https://kabaneirui.github.io/mailbox-admin/?mailbox-demo=1','http://localhost:4185/mailbox-admin/']){
    const f=domFixture();f.win.location.href=href;f.node('admin-home-link').setAttribute('href','/');const c=mountMailboxAdmin(f.root,{hostWindow:f.win});
    assert.equal(f.node('admin-home-link').attrs.href,href.includes('4185/mailbox-admin/?')?'/?mailbox-demo=1#rabbit-mailbox':'/');c.dispose();
  }
});
