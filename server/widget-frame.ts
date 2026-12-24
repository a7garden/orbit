// No project, cookie, identifiers or source in the frame URL. Transfer a private
// port before evaluating the user's document. Navigation destroys that port.
export const framePolicy =
  "sandbox allow-scripts; default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; img-src data: blob:; font-src data:; media-src blob: data:; connect-src 'none'; frame-src 'none'; base-uri 'none'; form-action 'none'; frame-ancestors 'self'"
export const frameDocument = `<!doctype html><meta charset="utf-8"><script>
(() => {
 if (parent === window) return;
 const channel = new MessageChannel(), port = channel.port1;
 const pending = new Map();
 let seq = 0;
 function apply(operation,input,request=false) {
   return new Promise((resolve,reject)=>{
     if (pending.size) return reject(Error('저장 중입니다.'));
     const id=++seq;
     port.postMessage({id,operation,input,request,revision:orbit.revision,stateRevision:orbit.stateRevision});
     pending.set(id,{resolve,reject});
   });
 }
 const orbit={apply:(operation,input)=>apply(operation,input),request:(method,input)=>apply(method,input,true),save:value=>apply('save',value),open:id=>port.postMessage({open:id})};
 port.onmessage = ({data})=>{
   if(data.reply){
     const p=pending.get(data.reply);
     pending.delete(data.reply);
     if(p) data.ok?p.resolve(data.value):p.reject(Error('저장하지 못했습니다. 최신 상태를 확인하세요.'));
   } else {
     Object.assign(orbit,data.context);
     if(typeof data.html==='string'){
       document.open();
       window.orbit=orbit;
       document.write(data.html);
       document.close();
     } else dispatchEvent(new Event('orbitchange'));
   }
 };
 parent.postMessage('orbit:ready','*',[channel.port2]);
})();
</script>`
