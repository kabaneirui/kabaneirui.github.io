import {sharingGateway,SharingRoom} from '../sharing/room.js';
import {MailboxError,exactKeys,validId,validTime,validateSubmission,validateAction,validateReceipt,validateReply,validatePublishedReceipt,validateCommentSubmission,validateCommentReceipt,validateComments,PUBLIC_PAGE_SIZE,ADMIN_PAGE_SIZE,COMMENT_PAGE_SIZE} from '../../assets/mailbox/schema.js';
const MAX_BODY=4096,MAX_KIND=100,MAX_RECEIPTS=400,ADMIN_HEADER='Authorization';
const json=(data,status=200)=>new Response(JSON.stringify(data),{status,headers:{'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store','X-Content-Type-Options':'nosniff','Referrer-Policy':'no-referrer'}});
const failure=e=>json({error:e instanceof MailboxError?e.message:'信箱暂时不可用；投递结果未确认，请保留本页并重试。'},e instanceof MailboxError?e.status:503);
const secretOK=s=>typeof s==='string'&&/^[a-f0-9]{64}$/.test(s);
export const ready=env=>secretOK(env.MAILBOX_ADMIN_TOKEN)&&secretOK(env.MAILBOX_RATE_SALT)&&!!env.MAILBOX;
const digest=async text=>Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(text))),b=>b.toString(16).padStart(2,'0')).join('');
export async function authenticate(request,env){if(!secretOK(env.MAILBOX_ADMIN_TOKEN))throw new MailboxError('站长管理尚未配置。',503);const raw=request.headers.get(ADMIN_HEADER);if(!raw||!/^Bearer [a-f0-9]{64}$/.test(raw))throw new MailboxError('需要有效的站长密钥。',401);const a=await digest(raw.slice(7)),b=await digest(env.MAILBOX_ADMIN_TOKEN);let different=0;for(let i=0;i<a.length;i++)different|=a.charCodeAt(i)^b.charCodeAt(i);if(different)throw new MailboxError('站长密钥不正确。',401);}
export async function readJSON(request){
  if((request.headers.get('content-type')||'').split(';')[0].trim().toLowerCase()!=='application/json')throw new MailboxError('信箱只接受 JSON 投递。',415);
  if(Number(request.headers.get('content-length'))>MAX_BODY)throw new MailboxError('纸条请求超过 4 KB。',413);const reader=request.body?.getReader();if(!reader)throw new MailboxError('缺少纸条。');const decoder=new TextDecoder('utf-8',{fatal:true});let bytes=0,text='';
  try{while(true){const part=await reader.read();if(part.done)break;bytes+=part.value.byteLength;if(bytes>MAX_BODY){await reader.cancel();throw new MailboxError('纸条请求超过 4 KB。',413);}text+=decoder.decode(part.value,{stream:true});}text+=decoder.decode();return JSON.parse(text);}catch(e){if(e instanceof MailboxError)throw e;throw new MailboxError('纸条 JSON 格式不正确。');}
}
async function clientKey(request,env){const ip=request.headers.get('CF-Connecting-IP');if(!secretOK(env.MAILBOX_RATE_SALT)||!ip)throw new MailboxError('信箱防刷配置尚未就绪。',503);return digest(env.MAILBOX_RATE_SALT+':'+ip);}
function route(request){
  const url=new URL(request.url),path=url.pathname,methods={'/health':'GET','/community':'GET','/letters':'GET','/submit':'POST','/post':'POST','/comments':request.method==='POST'?'POST':'GET','/admin/letters':'GET','/admin/comments':'GET','/admin/action':'POST'};
  if(!methods[path])throw new MailboxError('没有这个信箱接口。',404);
  if(request.method!=='OPTIONS'&&request.method!==methods[path])throw new MailboxError('接口方法不支持。',405);
  const commentRead=path.endsWith('/comments')&&(request.method==='GET'||path==='/admin/comments'||request.method==='OPTIONS'&&url.search!=='');
  const allowed=path==='/admin/letters'?['kind','replies','page']:path==='/letters'?['replies','page']:commentRead?['letterId','page']:[];
  if([...url.searchParams.keys()].some(k=>!allowed.includes(k))||allowed.some(k=>url.searchParams.getAll(k).length>1))throw new MailboxError('接口不接受额外或重复查询参数。');
  const replies=url.searchParams.has('replies');if(replies&&url.searchParams.get('replies')!=='1')throw new MailboxError('回信查询格式不正确。');
  if(path==='/admin/letters'&&(!['guestbook','treehole'].includes(url.searchParams.get('kind'))||replies&&url.searchParams.get('kind')!=='guestbook'))throw new MailboxError('请选择公开留言或私密树洞。');
  const page=url.searchParams.has('page')?Number(url.searchParams.get('page')):null;
  if(page!==null&&(!/^[1-9][0-9]*$/.test(url.searchParams.get('page'))||!Number.isSafeInteger(page)))throw new MailboxError('页码需要是正整数。');
  if(commentRead&&(!validId(url.searchParams.get('letterId'))||page===null))throw new MailboxError('请选择留言和评论页码。');
  return {url,path,replies,page};
}
const paged=(items,page,limit)=>{const total=items.length,pages=Math.max(1,Math.ceil(total/limit));page=Math.min(page,pages);return {items:items.slice((page-1)*limit,page*limit),page,pages,total,limit};};
export default {async fetch(request,env){
  if(new URL(request.url).pathname.startsWith('/sharing/'))return sharingGateway(request,env,{ready,authenticate,clientKey});
  const origin=request.headers.get('Origin'),allowed=new Set((env.ALLOWED_ORIGINS||'').split(',').map(s=>s.trim()).filter(Boolean)),permitted=!!origin&&allowed.has(origin);let response;
  try{
    const {url,path}=route(request);if(origin&&!permitted)throw new MailboxError('这个网页尚未获准连接信箱。',403);
    if(request.method==='OPTIONS'){if(!permitted)throw new MailboxError('缺少受信任网页来源。',403);response=new Response(null,{status:204});}
    else if(path==='/health')response=json({version:1,ready:ready(env)});
    else if(path==='/community')response=json({version:1,ready:ready(env),posting:'direct',comments:true,pagination:true});
    else {if(!ready(env))throw new MailboxError('共享信箱尚未配置，不能投递。',503);if(request.method==='POST'&&!permitted)throw new MailboxError('这个操作需要受信任网页来源。',403);if(path.startsWith('/admin/'))await authenticate(request,env);
      const key=await clientKey(request,env),command=request.method==='POST'?(['/submit','/post'].includes(path)?validateSubmission(await readJSON(request)):path==='/comments'?validateCommentSubmission(await readJSON(request)):validateAction(await readJSON(request))):null;
      const stub=env.MAILBOX.get(env.MAILBOX.idFromName('rabbit-mailbox-v1'));response=await stub.fetch(new Request('https://mailbox.internal'+path+url.search,{method:request.method,headers:{'Content-Type':'application/json','X-Mailbox-Client':key,...(path.startsWith('/admin/')?{Authorization:request.headers.get('Authorization')}:{})},...(command?{body:JSON.stringify(command)}:{})}));
    }
  }catch(e){response=failure(e);}
  const result=new Response(response.body,response);result.headers.set('Cache-Control','no-store');result.headers.set('Vary','Origin');result.headers.set('X-Content-Type-Options','nosniff');result.headers.set('Referrer-Policy','no-referrer');
  if(permitted){result.headers.set('Access-Control-Allow-Origin',origin);result.headers.set('Access-Control-Allow-Methods','GET, POST, OPTIONS');result.headers.set('Access-Control-Allow-Headers','Content-Type, Authorization');result.headers.set('Access-Control-Max-Age','600');}return result;
}};
const emptyMeta=()=>({version:1,revision:0,entries:[],receipts:[]});
function validateMeta(raw){
  if(!exactKeys(raw,'entries,receipts,revision,version')||raw.version!==1||!Number.isSafeInteger(raw.revision)||raw.revision<0||!Array.isArray(raw.entries)||raw.entries.length>MAX_KIND*2||!Array.isArray(raw.receipts)||raw.receipts.length>MAX_RECEIPTS)throw new MailboxError('信箱索引损坏，已停止读写；不会重置。',503);
  const ids=new Set();for(const e of raw.entries){if(!exactKeys(e,'createdAt,id,kind,revision,status')||!validId(e.id)||ids.has(e.id)||!validTime(e.createdAt)||!Number.isSafeInteger(e.revision)||e.revision<1||e.revision>raw.revision||!['guestbook','treehole'].includes(e.kind)||!(e.kind==='guestbook'?['pending','approved']:['private']).includes(e.status))throw new MailboxError('信箱索引损坏，已停止读写；不会重置。',503);ids.add(e.id);}if(['guestbook','treehole'].some(kind=>raw.entries.filter(e=>e.kind===kind).length>MAX_KIND))throw new MailboxError('信箱索引损坏，已停止读写；不会重置。',503);if(raw.receipts.some(k=>typeof k!=='string'||!/^receipt:(post|admin|comment):[a-zA-Z0-9_-]{16,64}$/.test(k))||new Set(raw.receipts).size!==raw.receipts.length)throw new MailboxError('信箱回执索引损坏。',503);return structuredClone(raw);
}
function validateStored(raw,entry){let submission;try{submission=validateSubmission(raw?.submission);}catch{throw new MailboxError('信件存储损坏，已停止读取；不会公开或重置。',503);}if(!exactKeys(raw,'client,digest,submission')||submission.id!==entry.id||submission.kind!==entry.kind||!/^[a-f0-9]{64}$/.test(raw.client)||!/^[a-f0-9]{64}$/.test(raw.digest))throw new MailboxError('信件存储损坏，已停止读取；不会公开或重置。',503);return submission;}
function validateRate(raw){
  const count=(v,max)=>Number.isSafeInteger(v)&&v>=0&&v<=max;
  if(!exactKeys(raw,'clients,globalRead,globalWrite,hour,minute')||!count(raw.hour,Number.MAX_SAFE_INTEGER)||!count(raw.minute,Number.MAX_SAFE_INTEGER)||Math.floor(raw.minute/60)!==raw.hour||!count(raw.globalRead,600)||!count(raw.globalWrite,30)||!raw.clients||typeof raw.clients!=='object'||Array.isArray(raw.clients)||Object.keys(raw.clients).length>512)throw new MailboxError('信箱防刷记录损坏，已停止请求；不会重置信件。',503);
  for(const [key,c] of Object.entries(raw.clients))if(!/^[a-f0-9]{64}$/.test(key)||!exactKeys(c,'hourWrites,minute,read,write')||c.minute!==raw.minute||!count(c.read,120)||!count(c.write,1)||!count(c.hourWrites,6)||c.write>c.hourWrites)throw new MailboxError('信箱防刷记录损坏，已停止请求；不会重置信件。',503);
  return structuredClone(raw);
}
/** Separate namespace. Private bodies are never read by the public listing. */
export class RabbitMailbox{
  constructor(ctx,env,{clock=Date.now}={}){this.ctx=ctx;this.env=env;this.clock=clock;this.queue=Promise.resolve();this.ready=ctx.blockConcurrencyWhile(async()=>{const raw=await ctx.storage.get('meta');this.meta=raw===undefined?emptyMeta():validateMeta(raw);});this.ready.catch(()=>{});}
  serial(fn){const result=this.queue.then(()=>this.ready).then(fn);this.queue=result.catch(()=>{});return result;}
  async throttle(client,write){
    if(!/^[a-f0-9]{64}$/.test(client||''))throw new MailboxError('无效的访客请求。',403);const minute=Math.floor(this.clock()/60000),hour=Math.floor(this.clock()/3600000),raw=await this.ctx.storage.get('rate');
    if(raw!==undefined)validateRate(raw);let rate=raw&&raw.hour===hour?structuredClone(raw):{hour,minute,globalRead:0,globalWrite:0,clients:{}};if(rate.minute!==minute){rate.minute=minute;rate.globalRead=rate.globalWrite=0;for(const c of Object.values(rate.clients)){c.minute=minute;c.read=0;c.write=0;}}
    if(!rate.clients[client]&&Object.keys(rate.clients).length>=512)throw new MailboxError('信箱暂时繁忙，请稍后再来。',429);const c=rate.clients[client]??{minute,read:0,write:0,hourWrites:0};
    if(write?(rate.globalWrite>=30||c.write>=1||c.hourWrites>=6):(rate.globalRead>=600||c.read>=120))throw new MailboxError('投递得有点快，请稍后再来（每分钟一次，每小时最多六次）。',429);
    if(write){rate.globalWrite++;c.write++;c.hourWrites++;}else{rate.globalRead++;c.read++;}rate.clients[client]=c;await this.ctx.storage.put('rate',rate);
  }
  async addReceipt(tx,meta,key,receipt){meta.receipts.push(key);await tx.put(key,receipt);while(meta.receipts.length>MAX_RECEIPTS){const old=meta.receipts.shift();await tx.delete(old);}}
  async submit(request,client,direct=false){
    const submission=validateSubmission(await readJSON(request)),hash=await digest((direct?'direct:':'')+JSON.stringify(submission)),key='receipt:post:'+submission.id;
    if(direct&&submission.kind!=='guestbook')throw new MailboxError('树洞不能直接公开。',403);
    const old=await this.ctx.storage.get(key);if(old){if(!exactKeys(old,'client,digest,result'))throw new MailboxError('信箱回执损坏，不能确认投递。',503);if(old.client!==client||old.digest!==hash)throw new MailboxError('投递编号已使用，不能用于另一张纸条。',409);let receipt;try{receipt=direct?validatePublishedReceipt(old.result,submission):validateReceipt(old.result,submission);}catch{throw new MailboxError('信箱回执损坏，不能确认投递。',503);}return json({...receipt,replay:true});}
    if(this.meta.entries.some(e=>e.id===submission.id))throw new MailboxError('投递编号已使用，请不要重复投递。',409);if(this.meta.entries.filter(e=>e.kind===submission.kind).length>=MAX_KIND)throw new MailboxError('这一栏暂时满了，请等站长整理后再来；没有丢弃旧信。',409);
    await this.throttle(client,true);const createdAt=this.clock(),meta=structuredClone(this.meta);meta.revision++;const entry={id:submission.id,kind:submission.kind,status:submission.kind==='guestbook'?(direct?'approved':'pending'):'private',createdAt,revision:meta.revision};meta.entries.unshift(entry);
    const result={version:1,accepted:true,id:submission.id,kind:submission.kind,receivedAt:createdAt,replay:false,...(direct?{published:true}:{})};
    await this.ctx.storage.transaction(async tx=>{await tx.put('letter:'+submission.id,{submission,client,digest:hash});await this.addReceipt(tx,meta,key,{client,digest:hash,result});await tx.put('meta',meta);});this.meta=meta;return json(result,201);
  }
  async readReply(entry){if(entry.kind!=='guestbook'||entry.status!=='approved')return null;const raw=await this.ctx.storage.get('reply:'+entry.id);if(raw===undefined)return null;try{return validateReply(raw);}catch{throw new MailboxError('回信存储损坏，已停止读取；不会覆盖或重置。',503);}}
  async list(kind,admin,replies=false,page=null){const filtered=this.meta.entries.filter(e=>e.kind===kind&&(admin||e.status==='approved')),paging=page===null?null:paged(filtered,page,admin?ADMIN_PAGE_SIZE:PUBLIC_PAGE_SIZE),entries=paging?paging.items:filtered.slice(0,admin?100:20),letters=[];
    for(const entry of entries){const raw=await this.ctx.storage.get('letter:'+entry.id),s=validateStored(raw,entry),extra=replies?{reply:await this.readReply(entry)}:{};letters.push(admin?{id:entry.id,kind,createdAt:entry.createdAt,revision:entry.revision,status:entry.status,text:s.text,...extra,...(kind==='guestbook'?{nickname:s.nickname,avatar:s.avatar}:{})}:{id:entry.id,createdAt:entry.createdAt,nickname:s.nickname,avatar:s.avatar,text:s.text,...extra});}
    return json({version:1,...(admin?{kind}:{}),letters,...(paging?{page:paging.page,pages:paging.pages,total:paging.total,limit:paging.limit}:{})});
  }
  publicParent(id){const entry=this.meta.entries.find(e=>e.id===id&&e.kind==='guestbook'&&e.status==='approved');if(!entry)throw new MailboxError('没有这张公开留言。',404);return entry;}
  async commentData(entry){const raw=await this.ctx.storage.get('comments:'+entry.id);if(raw===undefined)return [];try{if(!exactKeys(raw,'comments,version')||raw.version!==1||!Array.isArray(raw.comments)||raw.comments.length>50)throw Error();const v={version:1,letterId:entry.id,comments:raw.comments.slice(0,5),page:1,pages:Math.max(1,Math.ceil(raw.comments.length/5)),total:raw.comments.length,limit:5,revision:entry.revision};validateComments(v,entry.id,true);const ids=new Set();for(const c of raw.comments){validateComments({...v,comments:[c],total:1,pages:1},entry.id,true);if(ids.has(c.id))throw Error();ids.add(c.id);}return structuredClone(raw.comments);}catch{throw new MailboxError('评论存储损坏，已停止读写；不会重置。',503);}}
  async comments(id,page,admin){const entry=this.publicParent(id),data=await this.commentData(entry),p=paged(data,page,COMMENT_PAGE_SIZE);return json({version:1,letterId:id,comments:p.items.map(c=>{if(admin)return c;const {revision,...publicComment}=c;return publicComment;}),page:p.page,pages:p.pages,total:p.total,limit:p.limit,...(admin?{revision:entry.revision}:{})});}
  async comment(request,client){const submission=validateCommentSubmission(await readJSON(request)),key='receipt:comment:'+submission.id,hash=await digest(JSON.stringify(submission)),old=await this.ctx.storage.get(key);
    if(old){if(!exactKeys(old,'client,digest,result'))throw new MailboxError('评论回执损坏。',503);if(old.client!==client||old.digest!==hash)throw new MailboxError('评论编号已使用。',409);let result;try{result=validateCommentReceipt(old.result,submission);}catch{throw new MailboxError('评论回执损坏。',503);}return json({...result,replay:true});}
    const entry=this.publicParent(submission.letterId),data=await this.commentData(entry);if(data.some(c=>c.id===submission.id))throw new MailboxError('评论编号已使用。',409);if(data.length>=50)throw new MailboxError('这张留言的评论暂时满了，请等站长整理。',409);await this.throttle(client,true);
    const createdAt=this.clock(),meta=structuredClone(this.meta);meta.revision++;meta.entries.find(e=>e.id===entry.id).revision=meta.revision;const {version,letterId,...c}=submission;data.unshift({...c,createdAt,revision:meta.revision});const result={version:1,accepted:true,id:c.id,letterId,receivedAt:createdAt,replay:false};
    await this.ctx.storage.transaction(async tx=>{await tx.put('comments:'+letterId,{version:1,comments:data});await this.addReceipt(tx,meta,key,{client,digest:hash,result});await tx.put('meta',meta);});this.meta=meta;return json(result,201);
  }
  async action(request){
    const command=validateAction(await readJSON(request)),key='receipt:admin:'+command.id,hash=await digest(JSON.stringify(command)),old=await this.ctx.storage.get(key);if(old){if(!exactKeys(old,'digest,result')||!exactKeys(old.result,'id,ok,revision,version')||old.result.version!==1||old.result.ok!==true||old.result.id!==command.id||!Number.isSafeInteger(old.result.revision)||old.result.revision<1)throw new MailboxError('管理回执损坏，不能确认操作。',503);if(old.digest!==hash)throw new MailboxError('管理编号已使用。',409);return json(old.result);}
    const entry=this.meta.entries.find(e=>e.id===command.letterId);if(!entry)throw new MailboxError('信件已经被整理，请刷新管理列表。',409);if(entry.revision!==command.revision)throw new MailboxError('另一页修改了信件，请刷新后重新确认。',409);if(command.action==='approve'&&entry.kind==='treehole')throw new MailboxError('树洞不能公开；没有执行操作。',403);
    const isReply=command.action==='reply'||command.action==='withdraw-reply';
    if(isReply&&(entry.kind!=='guestbook'||entry.status!=='approved'))throw new MailboxError('只有已审核公开的留言可以回信；树洞不提供回信。',403);
    if(isReply){const existing=await this.readReply(entry);if(command.action==='withdraw-reply'&&!existing)throw new MailboxError('没有可撤下的回信，请刷新列表。',409);}
    let comments=null;if(command.action==='delete-comment'){this.publicParent(entry.id);comments=await this.commentData(entry);if(!comments.some(c=>c.id===command.commentId))throw new MailboxError('评论已被删除，请刷新。',409);comments=comments.filter(c=>c.id!==command.commentId);}
    const meta=structuredClone(this.meta);meta.revision++;const selected=meta.entries.find(e=>e.id===entry.id);
    if(command.action==='delete')meta.entries=meta.entries.filter(e=>e.id!==entry.id);else{selected.revision=meta.revision;if(command.action==='approve')selected.status='approved';}
    const result={version:1,ok:true,id:command.id,revision:meta.revision};
    await this.ctx.storage.transaction(async tx=>{
      if(command.action==='delete'){await tx.delete('letter:'+entry.id);await tx.delete('reply:'+entry.id);await tx.delete('comments:'+entry.id);}
      if(comments)await tx.put('comments:'+entry.id,{version:1,comments});
      if(command.action==='reply')await tx.put('reply:'+entry.id,{text:command.text,updatedAt:this.clock()});
      if(command.action==='withdraw-reply')await tx.delete('reply:'+entry.id);
      await this.addReceipt(tx,meta,key,{digest:hash,result});await tx.put('meta',meta);
    });this.meta=meta;return json(result);
  }
  async fetch(request){if(new URL(request.url).pathname.startsWith('/sharing/')){this.sharing??=new SharingRoom(this.ctx,this.env,{authenticate,clock:this.clock});return this.sharing.fetch(request);}try{return await this.serial(async()=>{const {url,path,replies,page}=route(request);if(path==='/health'||path==='/community'||request.method==='OPTIONS')throw new MailboxError('没有这个内部接口。',404);if(path.startsWith('/admin/'))await authenticate(request,this.env);const client=request.headers.get('X-Mailbox-Client');await this.throttle(client,false);if(path==='/letters')return this.list('guestbook',false,replies,page);if(path==='/submit'||path==='/post')return this.submit(request,client,path==='/post');if(path==='/comments'&&request.method==='POST')return this.comment(request,client);if(path.endsWith('/comments'))return this.comments(url.searchParams.get('letterId'),page,path.startsWith('/admin/')); if(path==='/admin/letters')return this.list(url.searchParams.get('kind'),true,replies,page);return this.action(request);});}catch(e){return failure(e);}}
}
