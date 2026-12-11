import {validateSubmission,LETTER_LIMIT} from './schema.js?mailbox-replies-v1';
import {loadMailboxAPI,createMailboxClient} from './client.js?mailbox-replies-v1';
export const AVATAR_LABELS={rabbit:'小兔',carrot:'胡萝卜',star:'星星',moon:'月亮'};
export function stamp(doc,avatar){const image=doc.createElement('img');image.className='mailbox-stamp';image.width=image.height=32;image.src='/assets/mailbox/icons/'+avatar+'.svg';image.alt=AVATAR_LABELS[avatar];return image;}
/** Reply identity is fixed locally, never taken from a visitor or API author field. */
export function replyNote(doc,reply){
  const note=doc.createElement('section');note.className='mailbox-reply';note.setAttribute('aria-label','三月兔的公开回信');
  const heading=doc.createElement('div');heading.className='mailbox-reply-heading';const label=doc.createElement('strong');label.textContent='✉ 三月兔回复';
  const time=doc.createElement('time');time.dateTime=new Date(reply.updatedAt).toISOString();time.textContent=new Date(reply.updatedAt).toLocaleDateString('zh-CN');
  const text=doc.createElement('p');text.textContent=reply.text;heading.append(label,time);note.append(heading,text);return note;
}
/** Public and private forms are distinct. Drafts and receipt IDs live only in this page. */
export function mountMailbox(root,{hostWindow=window,getAPI=()=>loadMailboxAPI(),clientFactory=createMailboxClient,newId=()=>hostWindow.crypto?.randomUUID?.()??'letter-'+Date.now().toString(36)+'-'+Math.random().toString(36).slice(2)}={}){
  if(!root)return null;const doc=root.ownerDocument,$=id=>root.querySelector('#'+id),cleanups=[];let visible=false,mode='guestbook',client=null,available=false,connecting=false,sending=false,disposed=false,generation=0,listGeneration=0;
  const pageURL=new URL(hostWindow.location.href),localDemo=pageURL.searchParams.get('mailbox-demo')==='1'&&['localhost','127.0.0.1','[::1]'].includes(pageURL.hostname);
  if(localDemo)$('mail-admin-link')?.setAttribute('href','/mailbox-admin/?mailbox-demo=1');
  const intents={guestbook:null,treehole:null},prefix=kind=>kind==='guestbook'?'guest':'tree',say=text=>{$('mail-status').textContent=text;};
  const listen=(target,name,fn)=>{target.addEventListener(name,fn);cleanups.push(()=>target.removeEventListener(name,fn));},layout=()=>doc.dispatchEvent(new hostWindow.CustomEvent('arcade:doodle-layout'));
  function render(){
    for(const kind of ['guestbook','treehole']){const p=prefix(kind),intent=intents[kind];$('mail-'+p+'-form').hidden=mode!==kind;$('mail-'+p+'-tab').setAttribute('aria-selected',String(mode===kind));$('mail-'+p+'-tab').tabIndex=mode===kind?0:-1;$('mail-'+p+'-fields').disabled=sending||!!intent?.uncertain;$('mail-'+p+'-send').disabled=!available||connecting||sending||!$('mail-'+p+'-consent').checked;$('mail-'+p+'-send').textContent=sending?'正在投递…':intent?.uncertain?'用原编号重试':kind==='guestbook'?'投递公开留言 →':'把心事放进树洞 →';$('mail-'+p+'-count').textContent=`${[...$('mail-'+p+'-text').value].length} / ${LETTER_LIMIT} 字`;}
    $('mail-guest-tab').disabled=sending;$('mail-tree-tab').disabled=sending;$('mail-refresh').disabled=!available||connecting;$('mail-connect').disabled=connecting;$('mail-list-section').hidden=mode!=='guestbook';layout();
  }
  async function refresh(){if(!available||!client||disposed)return;const token=++listGeneration;try{const result=await client.list();if(disposed||token!==listGeneration)return;const cards=result.letters.map(e=>{const card=doc.createElement('article');card.className='mailbox-letter';const header=doc.createElement('div');header.className='mailbox-letter-heading';const name=doc.createElement('strong');name.textContent=e.nickname;const date=doc.createElement('time');date.dateTime=new Date(e.createdAt).toISOString();date.textContent=new Date(e.createdAt).toLocaleDateString('zh-CN');const text=doc.createElement('p');text.textContent=e.text;header.append(stamp(doc,e.avatar),name,date);card.append(header,text);if(e.reply)card.append(replyNote(doc,e.reply));return card;});$('mail-list').replaceChildren(...cards);$('mail-empty').hidden=cards.length>0;$('mail-list-count').textContent=`最近 ${cards.length} 张已审核留言`;say('公开留言已更新。这里只显示审核通过的留言，不读取树洞。');layout();}catch(error){if(!disposed&&token===listGeneration)say(error.message+' 已显示的留言保留，可能不是最新。');}}
  async function connect(){if(connecting||disposed)return;connecting=true;render();const token=++generation;try{const api=await getAPI();if(disposed||token!==generation)return;if(!api){client=null;available=false;say('共享信箱还未配置：现在可以写草稿，但不能投递；不会假装已发送。草稿只留在本页，不自动保存。');return;}client=clientFactory(api);const health=await client.health();if(disposed||token!==generation)return;available=health.ready;if(!available){say('共享信箱尚未就绪，暂时不能投递；草稿仍留在本页。');return;}$('mail-demo').hidden=!localDemo;await refresh();}catch(error){if(!disposed&&token===generation){available=false;say(error.message);}}finally{if(!disposed&&token===generation){connecting=false;render();}}}
  function open(){if(disposed)return;visible=true;$('mail-cover').hidden=true;$('mail-panel').hidden=false;render();if(!client&&!connecting)connect();layout();}
  function close(){visible=false;$('mail-panel').hidden=true;$('mail-cover').hidden=false;$('mail-open').focus({preventScroll:true});layout();}
  function setMode(next){if(sending||disposed)return;mode=next;$('mail-receipt').hidden=true;render();$('mail-'+prefix(mode)+'-text').focus({preventScroll:true});}
  async function submit(kind){
    if(!visible||disposed||kind!==mode||sending||!available||!client)return;const p=prefix(kind);if(!$('mail-'+p+'-consent').checked){say(kind==='guestbook'?'请先确认审核后会公开。':'请先确认树洞仅站长可读，以及匿名说明。');return;}
    let intent=intents[kind];try{if(!intent){const submission=validateSubmission({version:1,id:newId(),kind,text:$('mail-'+p+'-text').value,...(kind==='guestbook'?{nickname:$('mail-guest-name').value,avatar:$('mail-guest-avatar').value}:{})});intent={submission,uncertain:false};intents[kind]=intent;}}catch(error){say(error.message);return;}
    sending=true;render();say('正在投递，不要重复点击。');
    try{await client.submit(intent.submission);if(disposed)return;intents[kind]=null;$('mail-'+p+'-text').value='';$('mail-'+p+'-consent').checked=false;$('mail-receipt').hidden=false;$('mail-receipt-text').textContent=kind==='guestbook'?'小兔收到啦，审核通过后会出现在留言墙。':'小兔收到啦。心事已放进私密树洞，不会公开。';say($('mail-receipt-text').textContent);}
    catch(error){if(disposed)return;const uncertain=error.status>=500||!error.status||intent.uncertain&&error.status===409;if(uncertain){intent.uncertain=true;say(error.message+' 结果未确认，文字保留；请用原编号重试，避免重复投递。');}else{intents[kind]=null;say(error.message+' 没有确认投递成功，文字保留。');}}
    finally{if(!disposed){sending=false;render();}}
  }
  listen($('mail-open'),'click',open);listen($('mail-close'),'click',close);listen($('mail-connect'),'click',connect);listen($('mail-refresh'),'click',refresh);
  for(const kind of ['guestbook','treehole']){const p=prefix(kind);listen($('mail-'+p+'-tab'),'click',()=>setMode(kind));listen($('mail-'+p+'-form'),'submit',event=>{event.preventDefault();submit(kind);});listen($('mail-'+p+'-text'),'input',()=>{ $('mail-receipt').hidden=true;render();});listen($('mail-'+p+'-consent'),'change',render);listen($('mail-'+p+'-tab'),'keydown',event=>{if(!['ArrowLeft','ArrowRight','Home','End'].includes(event.key))return;event.preventDefault();const next=event.key==='Home'?'guestbook':event.key==='End'?'treehole':mode==='guestbook'?'treehole':'guestbook';setMode(next);$('mail-'+prefix(next)+'-tab').focus({preventScroll:true});});}
  listen(hostWindow,'pagehide',()=>{$('mail-tree-text').value='';intents.treehole=null;});render();
  return {open,close,connect,refresh,submit,get mode(){return mode;},get available(){return available;},get sending(){return sending;},dispose(){disposed=true;generation++;listGeneration++;$('mail-tree-text').value='';intents.treehole=null;for(const cleanup of cleanups)cleanup();}};
}
if(typeof document!=='undefined')mountMailbox(document.getElementById('rabbit-mailbox'));
