import {SharingError,exact,shareId,COMMUNITY_TYPES,COMMUNITY_CAPACITY,COMMUNITY_PAGE_SIZE,validateShare,validatePublicShare,validateShareReceipt,validateShareDelete,validateShareDeleted} from '../../assets/sharing/community-schema.js';
const json=(data,status=200)=>new Response(JSON.stringify(data),{status,headers:{'Content-Type':'application/json; charset=utf-8','Cache-Control':'no-store','X-Content-Type-Options':'nosniff','Referrer-Policy':'no-referrer'}});
const failure=e=>json({error:e instanceof SharingError?e.message:e?.status&&e.status<500?e.message:'公共分享暂时不可用；发布结果未确认，请保留原稿。'},Number.isInteger(e?.status)?e.status:503);
const digest=async text=>Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(text))),b=>b.toString(16).padStart(2,'0')).join('');
const hashOK=v=>typeof v==='string'&&/^[a-f0-9]{64}$/.test(v);
const count=(v,max=Number.MAX_SAFE_INTEGER)=>Number.isSafeInteger(v)&&v>=0&&v<=max;
export async function readSharingJSON(request){
  if((request.headers.get('Content-Type')||'').split(';')[0].trim().toLowerCase()!=='application/json')throw new SharingError('分享只接受 JSON。',415);
  if(Number(request.headers.get('Content-Length'))>8192)throw new SharingError('分享请求超过 8 KB。',413);
  const reader=request.body?.getReader();if(!reader)throw new SharingError('缺少分享内容。');let bytes=0,text='';const decoder=new TextDecoder('utf-8',{fatal:true});
  try{while(true){const {done,value}=await reader.read();if(done)break;bytes+=value.byteLength;if(bytes>8192)throw new SharingError('分享请求超过 8 KB。',413);text+=decoder.decode(value,{stream:true});}text+=decoder.decode();return JSON.parse(text);}catch(e){await reader.cancel().catch(()=>{});if(e instanceof SharingError)throw e;throw new SharingError('分享 JSON 格式不正确。');}finally{reader.releaseLock();}
}
function route(request){
  const url=new URL(request.url),path=url.pathname,methods={'/sharing/health':'GET','/sharing/posts':'GET','/sharing/item':'GET','/sharing/post':'POST','/sharing/admin/posts':'GET','/sharing/admin/delete':'POST'};
  if(!Object.hasOwn(methods,path))throw new SharingError('没有这个分享接口。',404);
  if(request.method!=='OPTIONS'&&request.method!==methods[path])throw new SharingError('接口方法不支持。',405);
  const list=path.endsWith('/posts'),item=path==='/sharing/item',allowed=list?['page','type']:item?['id']:[];
  if([...url.searchParams.keys()].some(k=>!allowed.includes(k))||allowed.some(k=>url.searchParams.getAll(k).length>1))throw new SharingError('接口不接受额外或重复查询参数。');
  const type=url.searchParams.get('type')??'all',pageText=url.searchParams.get('page')??'1',page=Number(pageText);
  if(!['all',...Object.keys(COMMUNITY_TYPES)].includes(type)||!(/^[1-9][0-9]*$/.test(pageText))||!Number.isSafeInteger(page))throw new SharingError('分类或页码不正确。');
  const id=item?url.searchParams.get('id'):null;if(item&&!shareId(id))throw new SharingError('推荐编号不正确。');
  return {url,path,type,page,id,admin:path.startsWith('/sharing/admin/')};
}
/** Existing binding and credentials, a DIFFERENT named object. Never forward to the mailbox instance. */
export async function sharingGateway(request,env,{ready,authenticate,clientKey}){
  const origin=request.headers.get('Origin'),allowed=new Set((env.ALLOWED_ORIGINS||'').split(',').map(s=>s.trim()).filter(Boolean)),permitted=!!origin&&allowed.has(origin);let response;
  try{
    const {url,path,admin}=route(request);if(origin&&!permitted)throw new SharingError('这个网页尚未获准连接公共分享。',403);
    if(request.method==='OPTIONS'){if(!permitted)throw new SharingError('缺少受信任网页来源。',403);response=new Response(null,{status:204});}
    else if(path==='/sharing/health')response=json({version:1,ready:ready(env),posting:'direct'});
    else{if(!ready(env))throw new SharingError('公共分享尚未启用。',503);if(request.method==='POST'&&!permitted)throw new SharingError('这个操作需要受信任网页来源。',403);if(admin)await authenticate(request,env);
      const client=await clientKey(request,env),body=request.method==='POST'?(admin?validateShareDelete(await readSharingJSON(request)):validateShare(await readSharingJSON(request))):null;
      const stub=env.MAILBOX.get(env.MAILBOX.idFromName('rabbit-sharing-v1'));response=await stub.fetch(new Request('https://sharing.internal'+path+url.search,{method:request.method,headers:{'Content-Type':'application/json','X-Sharing-Client':client,...(admin?{Authorization:request.headers.get('Authorization')}:{})},...(body?{body:JSON.stringify(body)}:{})}));
    }
  }catch(e){response=failure(e);}
  const result=new Response(response.body,response);result.headers.set('Vary','Origin');result.headers.set('Cache-Control','no-store');result.headers.set('X-Content-Type-Options','nosniff');result.headers.set('Referrer-Policy','no-referrer');
  if(permitted){result.headers.set('Access-Control-Allow-Origin',origin);result.headers.set('Access-Control-Allow-Methods','GET, POST, OPTIONS');result.headers.set('Access-Control-Allow-Headers','Content-Type, Authorization');result.headers.set('Access-Control-Max-Age','600');}return result;
}
function validateMeta(v){
  if(!exact(v,'adminReceipts,entries,revision,version')||v.version!==1||!count(v.revision)||!Array.isArray(v.entries)||v.entries.length>COMMUNITY_CAPACITY||!Array.isArray(v.adminReceipts)||v.adminReceipts.length>400)throw new SharingError('分享索引损坏，已停止读写，不会重置。',503);
  const ids=new Set();for(const e of v.entries){if(!exact(e,'createdAt,id,revision,type')||!shareId(e.id)||ids.has(e.id)||!Object.hasOwn(COMMUNITY_TYPES,e.type)||!count(e.createdAt,8640000000000000)||!count(e.revision,v.revision)||e.revision<1)throw new SharingError('分享索引损坏，已停止读写。',503);ids.add(e.id);}
  for(const keys of [v.adminReceipts])if(keys.some(id=>!shareId(id))||new Set(keys).size!==keys.length)throw new SharingError('分享回执索引损坏。',503);
  return structuredClone(v);
}
function validateRate(v){
  if(!exact(v,'clients,globalRead,globalWrite,hour,minute')||!count(v.hour)||!count(v.minute)||Math.floor(v.minute/60)!==v.hour||!count(v.globalRead,600)||!count(v.globalWrite,30)||!v.clients||typeof v.clients!=='object'||Array.isArray(v.clients)||Object.keys(v.clients).length>512)throw new SharingError('分享防刷记录损坏，已停止请求。',503);
  for(const [key,c] of Object.entries(v.clients))if(!hashOK(key)||!exact(c,'hourWrites,read,write')||!count(c.read,120)||!count(c.write,1)||!count(c.hourWrites,6)||c.write>c.hourWrites)throw new SharingError('分享防刷记录损坏。',503);
  return structuredClone(v);
}
export class SharingRoom{
  constructor(ctx,env,{authenticate,clock=Date.now}){this.ctx=ctx;this.env=env;this.authenticate=authenticate;this.clock=clock;this.queue=Promise.resolve();this.ready=ctx.blockConcurrencyWhile(async()=>{const raw=await ctx.storage.get('sharing:meta');this.meta=raw===undefined?{version:1,revision:0,entries:[],adminReceipts:[]}:validateMeta(raw);});this.ready.catch(()=>{});}
  serial(fn){const result=this.queue.then(()=>this.ready).then(fn);this.queue=result.catch(()=>{});return result;}
  async throttle(client,write){
    if(!hashOK(client))throw new SharingError('无效的访客请求。',403);
    const minute=Math.floor(this.clock()/60000),hour=Math.floor(minute/60),raw=await this.ctx.storage.get('sharing:rate');if(raw!==undefined)validateRate(raw);
    const r=raw?.hour===hour?structuredClone(raw):{hour,minute,globalRead:0,globalWrite:0,clients:{}};
    if(r.minute!==minute){r.minute=minute;r.globalRead=r.globalWrite=0;for(const c of Object.values(r.clients)){c.read=c.write=0;}}
    if(!r.clients[client]&&Object.keys(r.clients).length>=512)throw new SharingError('分享小屋暂时繁忙，请稍后再来。',429);
    const c=r.clients[client]??{read:0,write:0,hourWrites:0};
    if(write?(r.globalWrite>=30||c.write>=1||c.hourWrites>=6):(r.globalRead>=600||c.read>=120))throw new SharingError('操作有点快：每分钟分享一次，每小时最多六次，请稍后再来。',429);
    if(write){r.globalWrite++;c.write++;c.hourWrites++;}else{r.globalRead++;c.read++;}r.clients[client]=c;await this.ctx.storage.put('sharing:rate',r);
  }
  async list(type,page){
    const filtered=this.meta.entries.filter(e=>type==='all'||e.type===type),total=filtered.length,pages=Math.max(1,Math.ceil(total/COMMUNITY_PAGE_SIZE));page=Math.min(page,pages);const items=[];
    for(const e of filtered.slice((page-1)*COMMUNITY_PAGE_SIZE,page*COMMUNITY_PAGE_SIZE)){
      items.push(await this.readPublicBody(e));
    }
    return json({version:1,type,items,total,page,pages,limit:COMMUNITY_PAGE_SIZE});
  }
  async readPublicBody(e){
    const raw=await this.ctx.storage.get('sharing:body:'+e.id);let s;
    try{if(!exact(raw,'client,digest,post')||!hashOK(raw.client)||!hashOK(raw.digest))throw Error();s=validatePublicShare(raw.post);if(s.id!==e.id||s.type!==e.type||s.revision!==e.revision||s.createdAt!==e.createdAt)throw Error();}catch{throw new SharingError('分享正文损坏，已停止读取；不会公开或重置。',503);}
    return s;
  }
  async item(id){
    // Only IDs still in the public index can be read. Never look up receipts or mailbox keys.
    const entry=this.meta.entries.find(e=>e.id===id);
    if(!entry)throw new SharingError('这条推荐不存在或已被站长删除。',404);
    return json(await this.readPublicBody(entry));
  }
  async post(request,client){
    const submission=validateShare(await readSharingJSON(request)),hash=await digest(JSON.stringify(submission)),key='sharing:receipt:post:'+submission.id;
    const old=await this.ctx.storage.get(key);
    if(old!==undefined){
      let r;try{if(!exact(old,'client,digest,result')||!hashOK(old.client)||!hashOK(old.digest))throw Error();r=validateShareReceipt(old.result,submission);}catch{throw new SharingError('分享回执损坏，无法确认发布。',503);}
      if(old.client!==client||old.digest!==hash)throw new SharingError('分享编号已使用，请不要更换原稿重试。',409);return json({...r,replay:true});
    }
    // Never discard old shares or tombstones. IDs remain reserved after deletion.
    if(this.meta.entries.some(e=>e.id===submission.id))throw new SharingError('分享回执缺失，不能覆盖原记录。',503);
    if(this.meta.entries.length>=COMMUNITY_CAPACITY)throw new SharingError('公共书架暂时满了，请等站长整理；没有丢弃旧分享。',409);
    await this.throttle(client,true);const meta=structuredClone(this.meta),createdAt=this.clock();meta.revision++;const entry={id:submission.id,type:submission.type,createdAt,revision:meta.revision};meta.entries.unshift(entry);
    const result={version:1,accepted:true,published:true,id:submission.id,receivedAt:createdAt,replay:false};
    await this.ctx.storage.transaction(async tx=>{await tx.put('sharing:body:'+submission.id,{post:{...submission,createdAt,revision:meta.revision},client,digest:hash});await tx.put(key,{client,digest:hash,result});await tx.put('sharing:meta',meta);});this.meta=meta;return json(result,201);
  }
  async remove(request){
    const command=validateShareDelete(await readSharingJSON(request)),hash=await digest(JSON.stringify(command)),key='sharing:receipt:admin:'+command.id;
    if(this.meta.adminReceipts.includes(command.id)){const old=await this.ctx.storage.get(key);let r;try{if(!exact(old,'digest,result')||!hashOK(old.digest))throw Error();r=validateShareDeleted(old.result,command);}catch{throw new SharingError('删除回执损坏。',503);}if(old.digest!==hash)throw new SharingError('删除编号已使用。',409);return json(r);}
    const entry=this.meta.entries.find(e=>e.id===command.postId);if(!entry||entry.revision!==command.revision)throw new SharingError('分享已经变化或被删除，请刷新后重新确认。',409);
    // Authenticated moderation has a separate bounded read quota; not visitor posting quota.
    const meta=structuredClone(this.meta);meta.revision++;meta.entries=meta.entries.filter(e=>e.id!==entry.id);meta.adminReceipts.push(command.id);const result={version:1,ok:true,id:command.id,revision:meta.revision};
    await this.ctx.storage.transaction(async tx=>{await tx.delete('sharing:body:'+entry.id);await tx.put(key,{digest:hash,result});while(meta.adminReceipts.length>400)await tx.delete('sharing:receipt:admin:'+meta.adminReceipts.shift());await tx.put('sharing:meta',meta);});this.meta=meta;return json(result);
  }
  async fetch(request){try{return await this.serial(async()=>{const {path,type,page,id,admin}=route(request);if(request.method==='OPTIONS'||path==='/sharing/health')throw new SharingError('没有这个内部接口。',404);if(admin)await this.authenticate(request,this.env);const client=request.headers.get('X-Sharing-Client');await this.throttle(client,false);if(path.endsWith('/posts'))return this.list(type,page);if(path==='/sharing/item')return this.item(id);return admin?this.remove(request):this.post(request,client);});}catch(e){return failure(e);}}
}
