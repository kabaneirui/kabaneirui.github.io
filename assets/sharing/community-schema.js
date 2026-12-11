/** Public sharing contracts. Text only; never accept identities, status or media uploads. */
export const COMMUNITY_TYPES=Object.freeze({novel:'小说',anime:'动画',game:'游戏'});
export const COMMUNITY_PAGE_SIZE=6,COMMUNITY_CAPACITY=200;
export class SharingError extends Error{constructor(message,status=400){super(message);this.status=status;}}
export const exact=(v,keys)=>!!v&&typeof v==='object'&&!Array.isArray(v)&&Object.keys(v).sort().join(',')===keys;
export const shareId=v=>typeof v==='string'&&/^[a-zA-Z0-9_-]{16,64}$/.test(v);
const positive=v=>Number.isSafeInteger(v)&&v>0;
const time=v=>Number.isSafeInteger(v)&&v>=0&&v<=8640000000000000;
export function sharingText(value,label,max,{optional=false,multiline=false}={}){
  if(typeof value!=='string')throw new SharingError(`${label}需要是文字。`);
  const text=value.normalize('NFC').replace(/\r\n?/g,'\n').trim();
  if(!optional&&!text||[...text].length>max||/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f-\u009f\u202a-\u202e\u2066-\u2069]/.test(text)||!multiline&&/[\n\t]/.test(text))throw new SharingError(`${label}${optional?'最多':`需要 1～`}${max} 个字，不能包含控制字符。`);
  return text;
}
export function sharingLink(value){
  const text=sharingText(value,'来源链接',700,{optional:true});if(!text)return '';
  let url;try{url=new URL(text);}catch{throw new SharingError('来源链接需要是完整的 HTTPS 地址。');}
  if(url.protocol!=='https:'||url.username||url.password||!url.hostname||url.href.length>700)throw new SharingError('只接受不带账号密码的 HTTPS 来源链接。');
  return url.href;
}
export function validateShare(v){
  if(!exact(v,'creator,id,link,nickname,reason,summary,title,type,version')||v.version!==1||!shareId(v.id)||!Object.hasOwn(COMMUNITY_TYPES,v.type))throw new SharingError('分享类型、版本或字段不正确。');
  return {version:1,id:v.id,type:v.type,title:sharingText(v.title,'作品名',100),creator:sharingText(v.creator,'作者 / 制作方',100,{optional:true}),nickname:sharingText(v.nickname,'昵称',24,{optional:true})||'路过的兔友',summary:sharingText(v.summary,'无剧透介绍',500,{multiline:true}),reason:sharingText(v.reason,'推荐理由',600,{optional:true,multiline:true}),link:sharingLink(v.link)};
}
export function validatePublicShare(v){
  if(!exact(v,'createdAt,creator,id,link,nickname,reason,revision,summary,title,type,version')||!time(v.createdAt)||!positive(v.revision))throw new SharingError('公共分享内容无法确认。',502);
  const {createdAt,revision,...s}=v;return {...validateShare(s),createdAt,revision};
}
export function validateShareList(v,type='all'){
  if(!exact(v,'items,limit,page,pages,total,type,version')||v.version!==1||v.type!==type||!['all',...Object.keys(COMMUNITY_TYPES)].includes(type)||!Array.isArray(v.items)||!Number.isSafeInteger(v.total)||v.total<0||v.total>COMMUNITY_CAPACITY||!positive(v.page)||v.pages!==Math.max(1,Math.ceil(v.total/COMMUNITY_PAGE_SIZE))||v.page>v.pages||v.limit!==COMMUNITY_PAGE_SIZE||v.items.length!==Math.min(COMMUNITY_PAGE_SIZE,Math.max(0,v.total-(v.page-1)*COMMUNITY_PAGE_SIZE)))throw new SharingError('公共分享分页无法确认。',502);
  const ids=new Set(),items=v.items.map(raw=>{const s=validatePublicShare(raw);if(ids.has(s.id)||type!=='all'&&s.type!==type)throw new SharingError('公共分享分类无法确认。',502);ids.add(s.id);return s;});return {...v,items};
}
export function validateShareReceipt(v,s){
  if(!exact(v,'accepted,id,published,receivedAt,replay,version')||v.version!==1||v.accepted!==true||v.published!==true||v.id!==s.id||!time(v.receivedAt)||typeof v.replay!=='boolean')throw new SharingError('发布结果未确认，请保留原稿并用原编号重试。',502);return {...v};
}
export function validateShareDelete(v){
  if(!exact(v,'id,postId,revision,version')||v.version!==1||!shareId(v.id)||!shareId(v.postId)||!positive(v.revision))throw new SharingError('删除操作格式不正确。');return {...v};
}
export function validateShareDeleted(v,c){
  if(!exact(v,'id,ok,revision,version')||v.version!==1||v.ok!==true||v.id!==c.id||!positive(v.revision))throw new SharingError('删除结果未确认，请用原操作重试。',502);return {...v};
}
