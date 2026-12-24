// Shipped apps are ordinary, editable HTML releases. They get the same frame API as copies.
const style = `<!doctype html><html lang="ko"><meta charset="utf-8">
<style>
html { color-scheme: light dark }
body { margin:0; padding:16px; font:14px/1.5 system-ui; color:CanvasText; background:Canvas }
button, input, select { font:inherit; color:inherit; border:1px solid color-mix(in srgb, CanvasText 20%, transparent); border-radius:6px; padding:6px 9px; background:Canvas }
button {cursor:pointer}
button:hover {background:color-mix(in srgb, CanvasText 8%, Canvas)}
small {opacity:.7}
nav,article,form {display:flex; gap:6px; align-items:center}
nav {justify-content:space-between}
p {overflow-wrap:anywhere; white-space:pre-wrap}
input {flex:1; min-width:0}
main {display:grid; gap:16px}
h3 {font-size:14px; margin:0 0 10px}
article {justify-content:space-between; padding-block:10px; border-top:1px solid color-mix(in srgb, CanvasText 15%, transparent)}
article button {text-align:left; overflow-wrap:anywhere}
</style><main></main><script>
const main=document.querySelector('main')
function element(tag,text){
 const el=document.createElement(tag)
 if(text!=null)el.textContent=text
 return el
}
function button(label,action){
 const el=element('button',label)
 el.onclick=action
 return el
}
function render(){
 main.replaceChildren()
 if(orbit.view==='home'){
  for (const page of orbit.pages) main.append(button(page.name,()=>orbit.open(page.id)))
  if(!orbit.pages.length)main.textContent='아직 페이지가 없습니다.'
 }else draw()
}
`
const end = `
render()
addEventListener('orbitchange',render)
</script></html>`

const tasks =
  style +
  `
const drafts=new Map()
function draw(){
 const columns=orbit.columns ?? ['할 일','진행 중','완료']
 main.style.gridTemplateColumns='repeat(auto-fit,minmax(min(100%,170px),1fr))'
 columns.forEach((name,column)=>{
  const section=element('section')
  const rows=orbit.items.filter(row=>row.column===column)
  section.append(element('h3',name+' · '+rows.length))
  for(const row of rows){
   const item=element('article')
   item.style.display='block'
   const select=element('select')
   select.setAttribute('aria-label',row.title+' 상태')
   columns.forEach((label,index)=>select.add(new Option(label,index,false,index===column)))
   select.onchange=()=>orbit.apply('update',{item:row.id,title:row.title,column:Number(select.value)}).catch(render)
   const controls=element('nav')
   const remove=button('삭제',()=>orbit.apply('drop',{item:row.id}))
   remove.setAttribute('aria-label',row.title+' 삭제')
   controls.append(select,remove)
   item.append(element('p',row.title),controls)
   section.append(item)
  }
  const form=element('nav')
  const input=element('input')
  input.placeholder='항목 추가'
  input.setAttribute('aria-label',name+' 항목 추가')
  input.maxLength=240
  input.value=drafts.get(column)||''
  input.oninput=()=>drafts.set(column,input.value)
  const add=element('button','추가')
  add.setAttribute('aria-label',name+'에 저장')
  input.onkeydown=event=>{
   if(event.key==='Enter'&&!event.isComposing){event.preventDefault();add.click()}
  }
  add.onclick=async ()=>{
   const title=input.value.trim()
   if(!title)return
   drafts.delete(column)
   input.value=''
   try{await orbit.apply('add',{title,column})}
   catch{drafts.set(column,title);render()}
  }
  form.append(input,add)
  section.append(form)
  main.append(section)
 })
}
` +
  end

const listing =
  style +
  `
function draw(){
 if(!orbit.items.length)main.append(element('p','아직 기록이 없습니다.'))
 for(const row of orbit.items){
  const line=element('article')
  line.append(button(row.title||row.name,()=>orbit.open(row.thread||row.id)))
  if(row.phase)line.append(element('small',row.status||row.phase))
  main.append(line)
 }
}
` +
  end

const review =
  style +
  `
function draw(){
 main.append(element('h3','검토할 내용'),element('p',orbit.instructions||'프로젝트 변경 사항을 검토합니다.'))
 main.append(element('small','아래에서 대화를 선택하고 요청을 보내세요.'))
}
` +
  end

export const starters = [
  {
    id: 'aa22590b-f5bf-4072-90e2-cd036a99f341',
    app: 'boards',
    action: 'tasks',
    name: '작업 보드',
    html: tasks,
  },
  {
    id: 'aa22590b-f5bf-4072-90e2-cd036a99f342',
    app: 'coding',
    action: 'threads',
    name: '프로젝트 대화',
    html: listing,
  },
  {
    id: 'aa22590b-f5bf-4072-90e2-cd036a99f343',
    app: 'coding',
    action: 'recent',
    name: '최근 작업',
    html: listing,
  },
  {
    id: 'aa22590b-f5bf-4072-90e2-cd036a99f344',
    app: 'coding',
    action: 'review',
    name: '변경 검토',
    html: review,
  },
]
