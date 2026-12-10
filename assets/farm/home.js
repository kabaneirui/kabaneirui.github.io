/** The iframe is created only on request; the homepage never mutates a shared save. */
const open=document.getElementById('home-manor-open'),cover=document.getElementById('home-manor-cover'),host=document.getElementById('home-manor-host'),tools=document.getElementById('home-manor-tools');
let frame=null;
open?.addEventListener('click',()=>{
  if(!frame){frame=document.createElement('iframe');frame.className='home-manor-frame';frame.title='三月兔的小庄园 · 共享农牧场游戏';frame.loading='lazy';frame.referrerPolicy='strict-origin-when-cross-origin';const url=new URL('../../farm/?embed=1',import.meta.url);if(new URLSearchParams(window.location.search).get('manor-demo')==='1')url.searchParams.set('demo','1');frame.src=url.href;host.append(frame);}
  frame.hidden=false;cover.hidden=true;tools.hidden=false;
});
document.getElementById('home-manor-close')?.addEventListener('click',()=>{
  // Unmounting this game cannot remove its authoritative world or stop real-time growth.
  frame?.remove();frame=null;cover.hidden=false;tools.hidden=true;open.focus({preventScroll:true});
});
