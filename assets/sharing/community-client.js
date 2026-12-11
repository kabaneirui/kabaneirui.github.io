import {SharingError,exact,shareId,validatePublicShare,validateShare,validateShareList,validateShareReceipt,validateShareDelete,validateShareDeleted} from './community-schema.js?community-v1';
import {loadMailboxAPI} from '../mailbox/client.js?mailbox-community-v1';
export {loadMailboxAPI as loadSharingAPI};
export function createSharingClient(api,{fetcher=fetch,timeout=12000}={}){
  async function request(path,{body,token}={}){
    if(!api)throw new SharingError('公共分享尚未启用。',503);const controller=new AbortController(),timer=setTimeout(()=>controller.abort(),timeout);
    try{
      const response=await fetcher(api+'/sharing'+path,{method:body?'POST':'GET',headers:{...(body?{'Content-Type':'application/json'}:{}),...(token?{Authorization:'Bearer '+token}:{})},...(body?{body:JSON.stringify(body)}:{}),credentials:'omit',cache:'no-store',referrerPolicy:'no-referrer',signal:controller.signal});
      const reader=response.body?.getReader();if(!reader)throw new SharingError('公共分享响应无法确认。',502);let size=0,raw='';const decoder=new TextDecoder('utf-8',{fatal:true});
      try{while(true){const {done,value}=await reader.read();if(done)break;size+=value.byteLength;if(size>65536)throw new SharingError('公共分享响应过大。',502);raw+=decoder.decode(value,{stream:true});}raw+=decoder.decode();}catch(e){await reader.cancel().catch(()=>{});throw e;}finally{reader.releaseLock();}
      if(response.status===404){
        let missing;try{missing=JSON.parse(raw);}catch{/* Legacy servers can return HTML. */}
        const detail=path.startsWith('/item?'),deleted=detail&&missing?.error==='这条推荐不存在或已被站长删除。';
        // An old backend's missing route is not evidence that a recommendation was deleted.
        const message=deleted?missing.error:detail?'公共分享详情尚未启用，需要先发布共享后端。':'公共分享尚未启用，需要先发布共享后端。';
        throw new SharingError(message,detail&&!deleted?503:404);
      }
      let data;try{data=JSON.parse(raw);}catch{throw new SharingError('公共分享响应无法确认，请保留原稿重试。',502);}
      if(!response.ok)throw new SharingError(typeof data.error==='string'?data.error.slice(0,300):'公共分享暂时无法处理。',response.status);return data;
    }catch(e){if(e instanceof SharingError)throw e;throw new SharingError(body?'网络中断，发布结果未确认；请保留原稿，用原编号重试。':'网络中断，暂时无法读取公共分享，请稍后重试。',503);}finally{clearTimeout(timer);}
  }
  return {
    async health(){const r=await request('/health');if(!exact(r,'posting,ready,version')||r.version!==1||r.posting!=='direct'||typeof r.ready!=='boolean')throw new SharingError('公共分享状态无法确认。',502);return r;},
    async list(type='all',page=1,token){return validateShareList(await request((token?'/admin':'')+'/posts?type='+encodeURIComponent(type)+'&page='+page,{token}),type);},
    async item(id){if(!shareId(id))throw new SharingError('推荐编号不正确。');const s=validatePublicShare(await request('/item?id='+encodeURIComponent(id)));if(s.id!==id)throw new SharingError('推荐编号与内容不一致。',502);return s;},
    async post(s){s=validateShare(s);return validateShareReceipt(await request('/post',{body:s}),s);},
    async remove(c,token){c=validateShareDelete(c);return validateShareDeleted(await request('/admin/delete',{body:c,token}),c);},
  };
}
