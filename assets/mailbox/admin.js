import {loadMailboxAPI,createMailboxClient} from './client.js?mailbox-community-v1';
import {replyText,LETTER_LIMIT} from './schema.js?mailbox-community-v1';
import {stamp,replyNote} from './ui.js?mailbox-community-v1';

/** Credentials, reply drafts and uncertain commands live only in this page. */
export function mountMailboxAdmin(root,{hostWindow=window,getAPI=()=>loadMailboxAPI(),clientFactory=createMailboxClient,newId=()=>hostWindow.crypto.randomUUID()}={}){
  if(!root)return null;
  const doc=root.ownerDocument,$=id=>root.querySelector('#'+id),cleanups=[];
  const pageURL=new URL(hostWindow.location.href);
  if(pageURL.searchParams.get('mailbox-demo')==='1'&&['localhost','127.0.0.1','[::1]'].includes(pageURL.hostname))$('admin-home-link')?.setAttribute('href','/?mailbox-demo=1#rabbit-mailbox');
  let token=null,client=null,kind='guestbook',letters=[],pending=null,replyDraft=null,busy=false,disposed=false,generation=0,community=null,page=1,pages=1,total=0,commentParent=null,comments=[],commentPage=1,commentPages=1,commentGeneration=0,commentLoading=false;
  const listen=(target,name,fn)=>{target.addEventListener(name,fn);cleanups.push(()=>target.removeEventListener(name,fn));};
  const say=text=>{$('admin-status').textContent=text;};
  const canReply=entry=>entry.kind==='guestbook'&&entry.status==='approved'&&client?.supportsReplies!==false;
  function clearReply(){replyDraft=null;$('admin-reply-text').value='';$('admin-reply-title').textContent='';}
  function render(){
    $('admin-login').hidden=!!token;$('admin-panel').hidden=!token;
    $('admin-guest-tab').setAttribute('aria-pressed',String(kind==='guestbook'));
    $('admin-tree-tab').setAttribute('aria-pressed',String(kind==='treehole'));
    for(const id of ['admin-guest-tab','admin-tree-tab','admin-refresh'])$(id).disabled=busy||!!pending||!!replyDraft;
    $('admin-confirm-yes').disabled=busy||!!pending?.blocked;
    $('admin-confirm-no').disabled=busy;
    const cards=letters.map(entry=>{
      const card=doc.createElement('article');card.className='mailbox-letter';
      const header=doc.createElement('div');header.className='mailbox-letter-heading';
      const title=doc.createElement('strong');title.textContent=kind==='treehole'?'匿名心事':entry.nickname;
      const status=doc.createElement('span');status.textContent=kind==='treehole'?'仅站长可读':entry.status==='approved'?'已公开':community?'旧版待审核（不会自动公开）':'等待审核';
      const time=doc.createElement('time');time.dateTime=new Date(entry.createdAt).toISOString();time.textContent=new Date(entry.createdAt).toLocaleString('zh-CN');
      const text=doc.createElement('p');text.textContent=entry.text;
      const actions=doc.createElement('div');actions.className='mailbox-actions';
      header.append(stamp(doc,kind==='treehole'?'moon':entry.avatar),title,status,time);
      const choices=community||entry.kind==='treehole'||entry.status==='approved'?['delete']:['approve','delete'];
      if(community&&entry.kind==='guestbook'&&entry.status==='approved')choices.unshift('comments');
      if(canReply(entry)){choices.unshift('write-reply');if(entry.reply)choices.push('withdraw-reply');}
      const labels={comments:'查看 / 管理评论',approve:'审核通过并公开',delete:'删除这张信','write-reply':entry.reply?'修改回信':'写一封回信','withdraw-reply':'撤下回信'};
      for(const action of choices){
        const button=doc.createElement('button');button.type='button';button.dataset.mailAction=action;button.dataset.mailId=entry.id;
        button.textContent=labels[action];button.disabled=busy||!!pending||!!replyDraft;actions.append(button);
      }
      card.append(header,text,actions);
      if(entry.kind==='guestbook'&&entry.status==='approved'&&entry.reply)card.append(replyNote(doc,entry.reply));
      return card;
    });
    $('admin-list').replaceChildren(...cards);
    $('admin-count').textContent=`共 ${community?total:letters.length} 张${kind==='treehole'?'私密树洞信':community?'留言（含旧版未公开信）':'公开留言（含待审核）'}`;
    $('admin-confirm').hidden=!pending;$('admin-login-button').disabled=busy;
    $('admin-reply-editor').hidden=!replyDraft;
    $('admin-reply-fields').disabled=busy||!!pending;
    $('admin-reply-cancel').disabled=busy||!!pending;
    $('admin-reply-send').disabled=busy||!!pending||!replyDraft||!$('admin-reply-text').value.trim();
    $('admin-reply-count').textContent=`${[...$('admin-reply-text').value].length} / ${LETTER_LIMIT} 字`;
    $('admin-prev').disabled=busy||!!pending||!!replyDraft||!community||page<=1||commentLoading;$('admin-next').disabled=busy||!!pending||!!replyDraft||!community||page>=pages||commentLoading;$('admin-page').textContent=community?`第 ${page} / ${pages} 页`:'旧版管理列表';renderComments();
    $('admin-replies-unavailable').hidden=!token||kind!=='guestbook'||client?.supportsReplies!==false;
  }
  function lock(message='管理端已锁定，密钥和私密内容已从本页移除。'){
    generation++;closeComments(true);community=null;page=pages=1;total=0;token=null;client=null;letters=[];pending=null;busy=false;clearReply();
    $('admin-token').value='';$('admin-confirm-text').textContent='';render();say(message);
  }
  async function login(){
    if(busy||disposed)return;
    const candidate=$('admin-token').value.trim();$('admin-token').value='';
    if(!/^[a-f0-9]{64}$/.test(candidate)){say('请输入配置好的 64 位十六进制站长密钥，不是 Cloudflare API Token。');return;}
    const current=++generation;busy=true;render();
    try{
      const api=await getAPI();if(disposed||current!==generation)return;
      if(!api)throw Error('共享信箱尚未配置，管理端未连接。');
      const connection=clientFactory(api),health=await connection.health();if(disposed||current!==generation)return;
      if(!health.ready)throw Error('共享信箱尚未就绪。');
      $('admin-destination').textContent='密钥仅通过请求头发送到：'+new URL(api,hostWindow.location.href).origin;
      const capability=connection.community?await connection.community():null;if(disposed||current!==generation)return;
      if(capability&&!capability.ready)throw Error('社区后端尚未就绪。');
      const result=await connection.adminList('guestbook',candidate,capability?1:undefined);if(disposed||current!==generation)return;
      client=connection;community=capability;token=candidate;kind='guestbook';letters=result.letters;page=result.page??1;pages=result.pages??1;total=result.total??letters.length;
      say('已验证站长权限。默认显示公开留言；树洞需主动打开。');
    }catch(error){if(!disposed&&current===generation)lock(error.message);}
    finally{if(!disposed&&current===generation){busy=false;render();}}
  }
  async function refresh(next=kind,nextPage=next===kind?page:1){
    if(!token||!client||busy||pending||replyDraft||disposed)return;
    closeComments(true);kind=next;letters=[];busy=true;const current=++generation;render();
    try{
      const result=await client.adminList(kind,token,community?nextPage:undefined);
      if(!disposed&&current===generation){letters=result.letters;page=result.page??1;pages=result.pages??1;total=result.total??letters.length;say(kind==='treehole'?'私密树洞，仅站长可读；没有公开或回信入口。':'公开留言已刷新。');}
    }catch(error){if(!disposed&&current===generation){if(error.status===401||error.status===403)lock(error.message);else say(error.message);}}
    finally{if(!disposed&&current===generation){busy=false;render();}}
  }
  function editReply(entry){
    if(busy||pending||replyDraft||!token||disposed||!canReply(entry))return;
    replyDraft={entry:{...entry}};
    $('admin-reply-text').value=entry.reply?.text??'';
    $('admin-reply-title').textContent=`给「${entry.nickname}」的公开回信`;
    render();$('admin-reply-text').focus({preventScroll:true});
    say('回信将署名「三月兔」，发布后所有访客可见；还没有发送。');
  }
  function ask(entry,action,text){
    if(busy||pending||!token||disposed)return;
    if(!['approve','delete','reply','withdraw-reply','delete-comment'].includes(action)||action==='approve'&&community)return;
    if(['reply','withdraw-reply'].includes(action)&&!canReply(entry))return;
    if(action==='withdraw-reply'&&!entry.reply)return;
    if(replyDraft&&action!=='reply')return;
    pending={entry,command:{version:1,id:newId(),action,letterId:entry.id,revision:entry.revision,...(action==='reply'?{text}:action==='delete-comment'?{commentId:text}:{})},blocked:false};
    const messages={
      approve:`确认公开「${entry.nickname}」的这张留言？访客随后能在留言墙看到内容。`,
      'delete-comment':'确认永久删除选中的这一条评论？原留言与其他评论保留，此操作不可撤销。',
      delete:'确认永久删除这一张信及其回信、全部评论？只删除选中的信，不影响其他内容；此操作不可撤销。',
      reply:`确认公开给「${entry.nickname}」的回信？将署名「三月兔」，所有访客可见。`,
      'withdraw-reply':'确认撤下这一封回信？原留言仍保留，其他留言和树洞不受影响。',
    };
    $('admin-confirm-text').textContent=messages[action];render();$('admin-confirm-no').focus({preventScroll:true});
  }
  function prepareReply(){
    if(!replyDraft||busy||pending||disposed)return;
    try{const text=replyText($('admin-reply-text').value);$('admin-reply-text').value=text;ask(replyDraft.entry,'reply',text);}
    catch(error){say(error.message);}
  }
  async function confirm(){
    if(!pending||pending.blocked||!token||busy||disposed)return;
    const action=pending,current=generation;busy=true;render();
    try{
      const result=await client.action(action.command,token);if(disposed||current!==generation)return;
      pending=null;$('admin-confirm-text').textContent='';clearReply();
      if(['delete','approve'].includes(action.command.action))letters=letters.filter(entry=>entry.id!==action.entry.id);else letters=letters.map(e=>e.id===action.entry.id?{...e,revision:result.revision}:e);
      if(action.command.action==='delete')closeComments(true);else if(commentParent?.id===action.entry.id)commentParent={...commentParent,revision:result.revision};
      const messages={'delete-comment':'这条评论已删除，原留言保留。',approve:'审核已通过，留言可公开显示；刷新列表查看状态。',delete:'这一张信及其回信、评论已删除。',reply:'回信已发布，访客刷新留言墙后可以看到。','withdraw-reply':'回信已撤下，原留言仍保留。'};
      const message=messages[action.command.action];say(message);
      if(action.command.action==='delete-comment'&&commentParent){commentParent={...commentParent,revision:result.revision};comments=comments.filter(c=>c.id!==action.command.commentId);await loadComments(commentPage,true);if(disposed||current!==generation)return;}
      if(community||['reply','withdraw-reply'].includes(action.command.action)){
        // A confirmed write is never treated as failed just because this read fails.
        try{const result=await client.adminList(kind,token,community?page:undefined);if(!disposed&&current===generation){letters=result.letters;page=result.page??1;pages=result.pages??1;total=result.total??letters.length;}}
        catch(error){if(!disposed&&current===generation){if(error.status===401||error.status===403)lock(message+' '+error.message);else say(message+' 管理列表刷新失败，请手动刷新查看；不要重复发布。');}}
      }
    }catch(error){
      if(!disposed&&current===generation){
        if(error.status===401||error.status===403)lock(error.message);
        else{const uncertain=!error.status||error.status>=500;pending.blocked=!uncertain;say(error.message+(uncertain?' 结果未确认，可重试当前同一操作。':(replyDraft?' 请取消确认，再取消编辑并刷新列表，之后重新确认。':' 请取消并刷新列表，再重新确认。')));}
      }
    }finally{if(!disposed&&current===generation){busy=false;render();}}
  }
  function closeComments(force=false){if(!force&&(busy||pending))return;commentGeneration++;commentParent=null;comments=[];commentLoading=false;commentPage=commentPages=1;$('admin-comments-list').replaceChildren();$('admin-comments-title').textContent='';$('admin-comments-count').textContent='';$('admin-comments-panel').hidden=true;}
  function renderComments(){$('admin-comments-panel').hidden=!commentParent;$('admin-comments-title').textContent=commentParent?`「${commentParent.nickname}」的公开评论`:'';const cards=comments.map(c=>{const card=doc.createElement('article');card.className='mailbox-letter mailbox-comment';const header=doc.createElement('div');header.className='mailbox-letter-heading';const name=doc.createElement('strong');name.textContent=c.nickname;const time=doc.createElement('time');time.dateTime=new Date(c.createdAt).toISOString();time.textContent=new Date(c.createdAt).toLocaleString('zh-CN');const text=doc.createElement('p');text.textContent=c.text;const button=doc.createElement('button');button.type='button';button.dataset.mailAction='delete-comment';button.dataset.mailId=c.id;button.textContent='删除这条评论';button.disabled=busy||!!pending||!!replyDraft||commentLoading;header.append(stamp(doc,c.avatar),name,time);card.append(header,text,button);return card;});$('admin-comments-list').replaceChildren(...cards);$('admin-comments-page').textContent=`第 ${commentPage} / ${commentPages} 页`;$('admin-comments-prev').disabled=commentPage<=1||busy||!!pending||commentLoading;$('admin-comments-next').disabled=commentPage>=commentPages||busy||!!pending||commentLoading;$('admin-comments-close').disabled=busy||!!pending;$('admin-comments-refresh').disabled=busy||!!pending||!!replyDraft||commentLoading||!commentParent;}
  async function loadComments(next=commentPage,confirmed=false){if(!token||!community||!commentParent||disposed||!confirmed&&(busy||pending||replyDraft))return;const parent=commentParent,current=generation,query=++commentGeneration;commentLoading=true;renderComments();try{const r=await client.comments(parent.id,next,token);if(disposed||current!==generation||query!==commentGeneration)return;comments=r.comments;commentPage=r.page;commentPages=r.pages;commentParent={...parent,revision:r.revision};letters=letters.map(e=>e.id===parent.id?{...e,revision:r.revision}:e);$('admin-comments-count').textContent=`共 ${r.total} 条评论`;}catch(e){if(disposed||current!==generation||query!==commentGeneration)return;if(e.status===401||e.status===403)lock(e.message);else say((confirmed?'评论已删除，但刷新失败；不要重复删除。 ':'')+e.message);}finally{if(!disposed&&current===generation&&query===commentGeneration){commentLoading=false;render();}}}
  function openComments(entry){if(!token||!community||busy||pending||replyDraft||disposed||entry.kind!=='guestbook'||entry.status!=='approved')return;closeComments(true);commentParent={...entry};render();loadComments(1);}
  listen($('admin-prev'),'click',()=>{if(page>1)refresh(kind,page-1);});listen($('admin-next'),'click',()=>{if(page<pages)refresh(kind,page+1);});listen($('admin-comments-prev'),'click',()=>{if(commentPage>1)loadComments(commentPage-1);});listen($('admin-comments-next'),'click',()=>{if(commentPage<commentPages)loadComments(commentPage+1);});listen($('admin-comments-refresh'),'click',()=>loadComments());listen($('admin-comments-close'),'click',()=>{closeComments();render();});
  listen($('admin-comments-list'),'click',event=>{const b=event.target.closest('[data-mail-action]');if(b&&$('admin-comments-list').contains(b)&&b.dataset.mailAction==='delete-comment'&&comments.some(c=>c.id===b.dataset.mailId)&&commentParent&&!commentLoading)ask(commentParent,'delete-comment',b.dataset.mailId);});
  listen($('admin-login'),'submit',event=>{event.preventDefault();login();});
  listen($('admin-lock'),'click',()=>lock());listen($('admin-refresh'),'click',()=>refresh());
  listen($('admin-guest-tab'),'click',()=>refresh('guestbook'));listen($('admin-tree-tab'),'click',()=>refresh('treehole'));
  listen($('admin-list'),'click',event=>{
    const button=event.target.closest('[data-mail-action]');if(!button||!$('admin-list').contains(button))return;
    const entry=letters.find(item=>item.id===button.dataset.mailId);if(!entry)return;
    if(button.dataset.mailAction==='comments')openComments(entry);else if(button.dataset.mailAction==='write-reply')editReply(entry);else ask(entry,button.dataset.mailAction);
  });
  listen($('admin-reply-form'),'submit',event=>{event.preventDefault();prepareReply();});
  listen($('admin-reply-text'),'input',render);
  listen($('admin-reply-cancel'),'click',()=>{if(busy||pending)return;clearReply();render();say('已取消编辑，没有发布回信。');});
  listen($('admin-confirm-no'),'click',()=>{if(busy)return;pending=null;$('admin-confirm-text').textContent='';render();say('已取消，没有修改信件；回信草稿仍留在本页。');});
  listen($('admin-confirm-yes'),'click',confirm);
  listen(doc,'visibilitychange',()=>{if(doc.hidden)lock();});listen(hostWindow,'pagehide',()=>lock());
  render();
  return {login,refresh,confirm,prepareReply,lock,openComments,loadComments,get authenticated(){return !!token;},get busy(){return busy;},dispose(){lock();disposed=true;for(const cleanup of cleanups)cleanup();}};
}
if(typeof document!=='undefined')mountMailboxAdmin(document.getElementById('mailbox-admin'));
