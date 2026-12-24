// Pass the binding selector, never HTML or data, in the URL. Transfer a private
// port before evaluating the user's document. Navigation destroys that port.
import { readFileSync } from 'node:fs'

const kit = readFileSync(new URL('./app-ui.js', import.meta.url), 'utf8')
const styles = readFileSync(new URL('../shared/orbit-ui.css', import.meta.url), 'utf8')
export const framePolicy =
  "sandbox allow-scripts; default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; img-src data: blob:; font-src data:; media-src blob: data:; connect-src 'none'; frame-src 'none'; base-uri 'none'; form-action 'none'; frame-ancestors 'self'"
export function policyFor(origins: string[]) {
  if (!origins.length) return framePolicy
  const allow = origins.join(' ')
  return framePolicy
    .replace("script-src 'unsafe-inline'", "script-src 'unsafe-inline' " + allow)
    .replace("style-src 'unsafe-inline'", "style-src 'unsafe-inline' " + allow)
    .replace('img-src data: blob:', 'img-src data: blob: ' + allow)
    .replace('font-src data:', 'font-src data: ' + allow)
    .replace('media-src blob: data:', 'media-src blob: data: ' + allow)
    .replace("connect-src 'none'", 'connect-src ' + allow)
}
export const frameDocument = `<!doctype html><meta charset="utf-8"><script>
(() => {
 if (parent === window) return;
 const channel = new MessageChannel(), port = channel.port1;
 const pending = new Map();
 let seq = 0, dirty=false;
 function notify(){
   if(pending.size){dirty=true;return}
   dirty=false;dispatchEvent(new Event('orbitchange'));
 }
 function apply(operation,input,request=false) {
   return new Promise((resolve,reject)=>{
     if (pending.size) return reject(Error('저장 중입니다.'));
     const id=++seq;
     port.postMessage({id,operation,input,request,revision:orbit.revision,stateRevision:orbit.stateRevision});
     pending.set(id,{resolve,reject});
   });
 }
 let peers=[];
 const watchers=new Set();
 const presence={
   watch(fn){watchers.add(fn);port.postMessage({live:'watch'});fn(peers);return ()=>watchers.delete(fn)},
   set(value){port.postMessage({live:'set',value})}
 };
 const components = (${kit})(${JSON.stringify(styles)});
 const orbit={ui:components.ui,get saving(){return pending.size>0},presence,rows:(table,query)=>apply(table,query,'rows'),ask:prompt=>apply('ask',prompt,'agent'),apply:(operation,input)=>apply(operation,input),request:(method,input)=>apply(method,input,true),save:value=>apply('save',value),open:id=>port.postMessage({open:id})};
 port.onmessage = ({data})=>{
   if(data.appearance){
     components.preferences(data.appearance);
   } else if(data.peers){
     peers=data.peers;
     for(const fn of watchers)fn(peers);
   } else if(data.reply){
     const p=pending.get(data.reply);
     pending.delete(data.reply);
     if(p) data.ok?p.resolve(data.value):p.reject(Error('요청을 처리하지 못했거나 취소했습니다.'));
     if(dirty)queueMicrotask(notify);
   } else {
     Object.assign(orbit,data.context);
     if(typeof data.html==='string'){
       document.open();
       window.orbit=orbit;
       const log=value=>port.postMessage({live:'error',value:String(value).slice(0,400)});
       addEventListener('error',e=>log(e.message||'리소스 로드 실패'));
       addEventListener('unhandledrejection',e=>log(e.reason));
       document.write(data.html);
       document.close();
     } else notify();
   }
 };
 parent.postMessage('orbit:ready','*',[channel.port2]);
})();
</script>`
