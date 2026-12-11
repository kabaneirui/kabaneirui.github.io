/** Shared validation only. No network, credentials, storage or game dependency. */
export const MAILBOX_VERSION=1,LETTER_LIMIT=240,NICKNAME_LIMIT=12;
export const AVATARS=Object.freeze(['rabbit','carrot','star','moon']);
export class MailboxError extends Error{constructor(message,status=400){super(message);this.status=status;}}
export const exactKeys=(v,names)=>!!v&&typeof v==='object'&&!Array.isArray(v)&&Object.keys(v).sort().join(',')===names;
export const validId=id=>typeof id==='string'&&/^[a-zA-Z0-9_-]{16,64}$/.test(id);
export const validTime=n=>Number.isSafeInteger(n)&&n>=0&&n<=8640000000000000;
export function letterText(value){
  if(typeof value!=='string')throw new MailboxError('请写一点文字。');const text=value.normalize('NFC').replace(/\r\n?/g,'\n').trim();
  if(!text||[...text].length>LETTER_LIMIT||/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f-\u009f\u202a-\u202e\u2066-\u2069]/.test(text))throw new MailboxError('纸条需要 1～240 个字，不能包含控制字符。');return text;
}
export function nicknameText(value){if(typeof value!=='string')throw new MailboxError('昵称需要是文字。');const name=value.normalize('NFC').trim()||'路过的兔友';if([...name].length>NICKNAME_LIMIT||/[\u0000-\u001f\u007f-\u009f\u202a-\u202e\u2066-\u2069]/.test(name))throw new MailboxError('昵称最多 12 个字，不能包含换行或控制字符。');return name;}
export function validateSubmission(value){
  if(value?.version!==1||!validId(value.id))throw new MailboxError('纸条版本或投递编号不正确。');
  if(value.kind==='treehole'&&exactKeys(value,'id,kind,text,version'))return {version:1,id:value.id,kind:'treehole',text:letterText(value.text)};
  if(value.kind==='guestbook'&&exactKeys(value,'avatar,id,kind,nickname,text,version')&&AVATARS.includes(value.avatar))return {version:1,id:value.id,kind:'guestbook',nickname:nicknameText(value.nickname),avatar:value.avatar,text:letterText(value.text)};
  throw new MailboxError('纸条类型或字段不正确；树洞不收集昵称。');
}
export function replyText(value){try{return letterText(value);}catch{throw new MailboxError('回信需要 1～240 个字，不能包含控制字符。');}}
export function validateReply(value){
  if(!exactKeys(value,'text,updatedAt')||!validTime(value.updatedAt))throw new MailboxError('回信数据不正确。',502);
  try{return {text:replyText(value.text),updatedAt:value.updatedAt};}catch{throw new MailboxError('回信内容不正确。',502);}
}
export function validateAction(value){
  const fields=value?.action==='delete-comment'?'action,commentId,id,letterId,revision,version':value?.action==='reply'?'action,id,letterId,revision,text,version':'action,id,letterId,revision,version';
  if(!exactKeys(value,fields)||value.version!==1||!validId(value.id)||!validId(value.letterId)||!['approve','delete','reply','withdraw-reply','delete-comment'].includes(value.action)||value.action==='delete-comment'&&!validId(value.commentId)||!Number.isSafeInteger(value.revision)||value.revision<1)throw new MailboxError('管理操作格式不正确。');
  return {...value,...(value.action==='reply'?{text:replyText(value.text)}:{})};
}
export function validatePublicLetters(value){
  if(!exactKeys(value,'letters,version')||value.version!==1||!Array.isArray(value.letters)||value.letters.length>20)throw new MailboxError('留言墙返回了不正确的数据。',502);const ids=new Set();
  return {version:1,letters:value.letters.map(e=>{if(!(exactKeys(e,'avatar,createdAt,id,nickname,text')||exactKeys(e,'avatar,createdAt,id,nickname,reply,text'))||!validId(e.id)||ids.has(e.id)||!validTime(e.createdAt)||!AVATARS.includes(e.avatar))throw new MailboxError('留言墙数据不正确。',502);ids.add(e.id);return {id:e.id,nickname:nicknameText(e.nickname),avatar:e.avatar,text:letterText(e.text),createdAt:e.createdAt,...('reply' in e?{reply:e.reply===null?null:validateReply(e.reply)}:{})};})};
}
export function validateAdminLetters(value,kind){
  if(!exactKeys(value,'kind,letters,version')||value.version!==1||value.kind!==kind||!Array.isArray(value.letters)||value.letters.length>100)throw new MailboxError('管理列表返回了不正确的数据。',502);const ids=new Set();
  return {version:1,kind,letters:value.letters.map(e=>{const names=kind==='guestbook'?'avatar,createdAt,id,kind,nickname,revision,status,text':'createdAt,id,kind,revision,status,text';if(!(exactKeys(e,names)||kind==='guestbook'&&exactKeys(e,'avatar,createdAt,id,kind,nickname,reply,revision,status,text'))||e.kind!==kind||!validId(e.id)||ids.has(e.id)||!validTime(e.createdAt)||!Number.isSafeInteger(e.revision)||e.revision<1||kind==='guestbook'&&!AVATARS.includes(e.avatar)||!(kind==='guestbook'?['pending','approved']:['private']).includes(e.status))throw new MailboxError('管理列表内容不正确。',502);if('reply' in e&&e.reply!==null&&e.status!=='approved')throw new MailboxError('未审核留言不能带回信。',502);ids.add(e.id);return {...e,...('reply' in e?{reply:e.reply===null?null:validateReply(e.reply)}:{}),text:letterText(e.text),...(kind==='guestbook'?{nickname:nicknameText(e.nickname)}:{})};})};
}
export function validateReceipt(value,submission){if(!exactKeys(value,'accepted,id,kind,receivedAt,replay,version')||value.version!==1||value.accepted!==true||value.id!==submission.id||value.kind!==submission.kind||!validTime(value.receivedAt)||typeof value.replay!=='boolean')throw new MailboxError('投递结果无法确认，请用原编号重试。',502);return {...value};}

/** Community DTOs are separate so old cached clients retain their privacy contract. */
export const PUBLIC_PAGE_SIZE=6,ADMIN_PAGE_SIZE=10,COMMENT_PAGE_SIZE=5;
export function validateCommunity(v){if(!exactKeys(v,'comments,pagination,posting,ready,version')||v.version!==1||typeof v.ready!=='boolean'||v.posting!=='direct'||v.comments!==true||v.pagination!==true)throw new MailboxError('社区能力无法确认。',502);return {...v};}
export function validatePublishedReceipt(v,s){if(!exactKeys(v,'accepted,id,kind,published,receivedAt,replay,version')||v.published!==true||s.kind!=='guestbook')throw new MailboxError('公开发布结果无法确认，请用原编号重试。',502);const {published,...legacy}=v;return {...validateReceipt(legacy,s),published};}
export function validateCommentSubmission(v){if(!exactKeys(v,'avatar,id,letterId,nickname,text,version')||v.version!==1||!validId(v.id)||!validId(v.letterId)||!AVATARS.includes(v.avatar))throw new MailboxError('评论格式不正确。');return {...v,nickname:nicknameText(v.nickname),text:letterText(v.text)};}
export function validateCommentReceipt(v,s){if(!exactKeys(v,'accepted,id,letterId,receivedAt,replay,version')||v.version!==1||v.accepted!==true||v.id!==s.id||v.letterId!==s.letterId||!validTime(v.receivedAt)||typeof v.replay!=='boolean')throw new MailboxError('评论结果无法确认，请用原编号重试。',502);return {...v};}
function pagination(v,limit,length){if(!Number.isSafeInteger(v.total)||v.total<0||!Number.isSafeInteger(v.page)||v.page<1||v.pages!==Math.max(1,Math.ceil(v.total/limit))||v.page>v.pages||v.limit!==limit||length!==Math.min(limit,Math.max(0,v.total-(v.page-1)*limit)))throw new MailboxError('分页数据不正确。',502);return {page:v.page,pages:v.pages,total:v.total,limit};}
export function validatePagedLetters(v,kind){const admin=kind!==undefined;if(!exactKeys(v,admin?'kind,letters,limit,page,pages,total,version':'letters,limit,page,pages,total,version'))throw new MailboxError('分页留言数据不正确。',502);const base=admin?validateAdminLetters({version:v.version,kind:v.kind,letters:v.letters},kind):validatePublicLetters({version:v.version,letters:v.letters});return {...base,...pagination(v,admin?ADMIN_PAGE_SIZE:PUBLIC_PAGE_SIZE,base.letters.length)};}
export function validateComments(v,letterId,admin=false){if(!exactKeys(v,admin?'comments,letterId,limit,page,pages,revision,total,version':'comments,letterId,limit,page,pages,total,version')||v.version!==1||v.letterId!==letterId||!validId(letterId)||!Array.isArray(v.comments)||admin&&(!Number.isSafeInteger(v.revision)||v.revision<1))throw new MailboxError('评论列表不正确。',502);const ids=new Set();const comments=v.comments.map(c=>{if(!exactKeys(c,admin?'avatar,createdAt,id,nickname,revision,text':'avatar,createdAt,id,nickname,text')||!validId(c.id)||ids.has(c.id)||!AVATARS.includes(c.avatar)||!validTime(c.createdAt)||admin&&(!Number.isSafeInteger(c.revision)||c.revision<1||c.revision>v.revision))throw new MailboxError('评论内容不正确。',502);ids.add(c.id);return {...c,nickname:nicknameText(c.nickname),text:letterText(c.text)};});return {...v,comments,...pagination(v,COMMENT_PAGE_SIZE,comments.length)};}
