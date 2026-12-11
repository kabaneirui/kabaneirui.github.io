import {createServer} from 'node:http';
import {readFile,writeFile,realpath} from 'node:fs/promises';
import {resolve,extname,sep} from 'node:path';
import {randomBytes} from 'node:crypto';
import worker,{RabbitMailbox} from '../server/mailbox/worker.js';
import {memoryStorage} from '../server/mailbox/dev-memory.js';
const port=Number(process.env.MAILBOX_DEV_PORT||4184),root=await realpath(new URL('../',import.meta.url)),origin='http://localhost:'+port;
const env={ALLOWED_ORIGINS:origin+',http://127.0.0.1:'+port,MAILBOX_ADMIN_TOKEN:randomBytes(32).toString('hex'),MAILBOX_RATE_SALT:randomBytes(32).toString('hex')};
const rooms=new Map();env.MAILBOX={idFromName:name=>name,get:name=>{if(!rooms.has(name)){const ctx={storage:memoryStorage(),blockConcurrencyWhile:fn=>Promise.resolve().then(fn)};rooms.set(name,new RabbitMailbox(ctx,env));}return rooms.get(name);}};
const secretFile='/private/tmp/march-rabbit-mailbox-demo-'+port+'.token';await writeFile(secretFile,env.MAILBOX_ADMIN_TOKEN,{mode:0o600});
if(process.argv.includes('--seed-demo')){
  const post={version:1,id:'demo-public-letter-0001',kind:'guestbook',nickname:'演示兔友',avatar:'rabbit',text:'【本机演示】你好呀，今天也来小站玩了一会儿。'};
  const tree={version:1,id:'demo-private-letter-0001',kind:'treehole',text:'【本机演示】这封心事只在站长管理端可读，不会出现在公开墙。'};
  async function seedRequest(path,body,ip,admin=false){
    const response=await worker.fetch(new Request('https://demo.local'+path,{method:'POST',headers:{Origin:origin,'Content-Type':'application/json','CF-Connecting-IP':ip,...(admin?{Authorization:'Bearer '+env.MAILBOX_ADMIN_TOKEN}:{})},body:JSON.stringify(body)}),env);
    if(!response.ok)throw Error('Synthetic mailbox seed failed ('+response.status+').');
    return response.json();
  }
  for(let i=1;i<=8;i++)await seedRequest('/sharing/post',{version:1,id:'demo-public-share-'+String(i).padStart(4,'0'),type:['novel','anime','game'][i%3],title:'【本机演示】喜欢的故事 '+i,creator:'演示作者',nickname:'演示兔友 '+i,summary:'这是一条本机合成推荐，用来测试分类和分页，不是真实访客投稿。',reason:'想在小镇里和大家分享一份好心情。',link:''},'seed-sharing-'+i);
  await seedRequest('/post',post,'seed-post');
  await seedRequest('/admin/action',{version:1,id:'demo-reply-action-000001',letterId:post.id,revision:1,action:'reply',text:'【本机演示】谢谢你来玩呀！小兔给你留了一张便签，愿今天也有一点小小的开心。'},'seed-admin',true);
  await seedRequest('/submit',tree,'seed-tree');
  for(let i=1;i<=12;i++)await seedRequest('/post',{...post,id:'demo-public-letter-'+String(i).padStart(5,'0'),nickname:'演示兔友 '+i,avatar:['rabbit','carrot','star','moon'][i%4],text:'【本机演示】第 '+i+' 张公开问候：休息一下，一起去小站散步。'},'seed-post-'+i);
  for(let i=1;i<=7;i++)await seedRequest('/comments',{version:1,id:'demo-visitor-comment-'+String(i).padStart(4,'0'),letterId:post.id,nickname:'评论兔友 '+i,avatar:'star',text:'【本机演示】第 '+i+' 条评论：这里好可爱，明天再来玩。'},'seed-comment-'+i);
  await seedRequest('/submit',{...post,id:'demo-legacy-pending-0001',text:'【本机演示】旧版待审核信，不会自动公开。'},'seed-legacy');
}
const types={'.html':'text/html; charset=utf-8','.js':'text/javascript; charset=utf-8','.mjs':'text/javascript; charset=utf-8','.css':'text/css; charset=utf-8','.json':'application/json; charset=utf-8','.svg':'image/svg+xml','.png':'image/png','.jpg':'image/jpeg','.woff2':'font/woff2'};
createServer(async(req,res)=>{try{const url=new URL(req.url,origin);if(url.pathname.startsWith('/api/mailbox/')){const path=url.pathname.slice('/api/mailbox'.length),headers=new Headers(req.headers);headers.set('CF-Connecting-IP',req.socket.remoteAddress||'127.0.0.1');let bytes=0;const chunks=[];for await(const chunk of req){bytes+=chunk.length;if(bytes>(path.startsWith('/sharing/')?8192:4096)){res.writeHead(413,{'Content-Type':'application/json','Cache-Control':'no-store'});res.end(JSON.stringify({error:path.startsWith('/sharing/')?'分享请求超过 8 KB。':'纸条请求超过 4 KB。'}));return;}chunks.push(chunk);}const result=await worker.fetch(new Request('https://demo.local'+path+url.search,{method:req.method,headers,...(chunks.length?{body:Buffer.concat(chunks)}:{})}),env);res.writeHead(result.status,Object.fromEntries(result.headers));res.end(Buffer.from(await result.arrayBuffer()));return;}
  const decoded=decodeURIComponent(url.pathname),parts=decoded.split('/');if(parts.some(p=>p.startsWith('.')&&p!==''||['server','tests','scripts'].includes(p)))throw Error('private');let path=resolve(root,'.'+decoded+(decoded.endsWith('/')?'index.html':''));path=await realpath(path);if(!path.startsWith(root+sep))throw Error('private');const body=await readFile(path);res.writeHead(200,{'Content-Type':types[extname(path)]||'application/octet-stream','Cache-Control':'no-store'});res.end(body);
}catch{res.writeHead(404,{'Content-Type':'text/plain','Cache-Control':'no-store'});res.end('Not found');}}).listen(port,'127.0.0.1',()=>console.log('Local in-memory mailbox: '+origin+'/?mailbox-demo=1#rabbit-mailbox\nSynthetic admin secret file (not printed): '+secretFile+'\nNo production requests or persistent letter storage.'));
