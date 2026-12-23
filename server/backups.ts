import {backup,DatabaseSync} from 'node:sqlite'
import {createHash} from 'node:crypto'
import {chmodSync,constants,copyFileSync,createReadStream,existsSync,lstatSync,mkdirSync,mkdtempSync,readFileSync,readdirSync,realpathSync,renameSync,rmSync,writeFileSync} from 'node:fs'
import {basename,dirname,join,resolve,sep} from 'node:path'
import {homedir} from 'node:os'
import {z} from 'zod'

const uuid=/^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/i
const history=/^[0-9TZ_.:-]+_[0-9a-f-]{36}\.jsonl$/i
const allowed=(name:string)=>name==='conversation.sqlite'||name==='.submitted'||history.test(name)
const manifest=z.strictObject({
 format:z.literal('orbit-workspace'),version:z.literal(1),created:z.int().positive(),
 sessions:z.array(z.string().regex(uuid)),
 files:z.array(z.strictObject({path:z.string(),bytes:z.int().nonnegative(),sha256:z.string().regex(/^[a-f0-9]{64}$/)}))
})
type Manifest=z.infer<typeof manifest>
const invalid=()=>Error('백업 구조, 파일 무결성 또는 세션 연결을 확인하세요.')
function inspect(path:string,directory=false){
 const stat=lstatSync(path)
 if(stat.isSymbolicLink()||(directory?!stat.isDirectory():!stat.isFile()||stat.nlink!==1))throw invalid()
 return stat
}
function present(path:string){return lstatSync(path,{throwIfNoEntry:false})!==undefined}
function folder(path:string){inspect(path,true);return realpathSync(path)}
function fresh(dest:string,source:string){
 const path=join(realpathSync(dirname(resolve(dest))),basename(resolve(dest)))
 if(present(path)||path===source||path.startsWith(source+sep))throw Error('원본 밖의 아직 없는 새 폴더를 지정하세요.')
 return path
}
const sort=(list:string[])=>[...list].sort()
async function describe(root:string,path:string){
 const full=join(root,path)
 const bytes=inspect(full).size
 const hash=createHash('sha256')
 for await(const chunk of createReadStream(full,{flags:'r'}))hash.update(chunk)
 return {path,bytes,sha256:hash.digest('hex')}
}
function checkDatabase(db:DatabaseSync,main:boolean){
 db.exec('PRAGMA trusted_schema=OFF')
 if(db.prepare('PRAGMA integrity_check').get()?.integrity_check!=='ok'||db.prepare('PRAGMA foreign_key_check').get())throw invalid()
 if(!main)return
 const names=new Set(db.prepare("SELECT name FROM sqlite_schema WHERE type='table'").all().map(r=>String(r.name)))
 if(!['projects','threads','runs','automations','project_pages','project_apps'].every(n=>names.has(n)))throw invalid()
 if(db.prepare("SELECT 1 FROM runs WHERE phase IN ('queued','starting','running') LIMIT 1").get()||
   names.has('agent_jobs')&&db.prepare("SELECT 1 FROM agent_jobs WHERE phase IN ('running','stopping') LIMIT 1").get())throw Error('대기·실행 중인 작업을 먼저 종료하세요.')
}
function openFile(path:string){
 inspect(path)
 for(const ext of ['-wal','-shm','-journal'])if(present(path+ext))inspect(path+ext)
 return new DatabaseSync(path,{readOnly:true,allowExtension:false})
}
async function snapshot(path:string,target:string,main:boolean){
 const db=openFile(path)
 try{checkDatabase(db,main);await backup(db,target)}finally{db.close()}
 chmodSync(target,0o600)
 const copy=new DatabaseSync(target)
 try{copy.exec('PRAGMA journal_mode=DELETE')}finally{copy.close()}
}
function verifySessions(db:DatabaseSync,root:string,sessions:string[]){
 for(const table of ['threads','room_members','isolated_runs']){
  if(!db.prepare("SELECT 1 FROM sqlite_schema WHERE type='table' AND name=?").get(table))continue
  for(const {session} of db.prepare(`SELECT session FROM ${table} WHERE session IS NOT NULL`).iterate()){
    const id=String(session).split(':').at(-1)!
    if(!String(session).startsWith('pi:'))continue
    if(!uuid.test(id)||!sessions.includes(id))throw invalid()
    const dir=join(root,'sessions',id)
    if(existsSync(join(dir,'.submitted'))){
     const durable=String(session).startsWith('pi:durable:')
     if(durable?!existsSync(join(dir,'conversation.sqlite')):!readdirSync(dir).some(n=>n.endsWith('_'+id+'.jsonl')))throw invalid()
    }
  }
 }
}
async function verifyContents(root:string,description:Manifest,withManifest:boolean){
 const expected=['orbit.sqlite','sessions',...(withManifest?['manifest.json']:[])]
 if(JSON.stringify(sort(readdirSync(root)))!==JSON.stringify(sort(expected)))throw invalid()
 const dir=join(root,'sessions');inspect(dir,true)
 if(JSON.stringify(sort(readdirSync(dir)))!==JSON.stringify(description.sessions))throw invalid()
 const names=['orbit.sqlite']
 for(const session of description.sessions){
  const sub=join(dir,session);inspect(sub,true)
  for(const name of sort(readdirSync(sub))){
   if(!allowed(name))throw invalid()
   names.push('sessions/'+session+'/'+name)
  }
 }
 if(names.length!==description.files.length)throw invalid()
 for(const [index,path] of names.entries()){
   if(JSON.stringify(await describe(root,path))!==JSON.stringify(description.files[index]))throw invalid()
   if(!path.endsWith('.sqlite'))continue
   const db=openFile(join(root,path))
   try{
    checkDatabase(db,path==='orbit.sqlite')
    if(path==='orbit.sqlite')verifySessions(db,root,description.sessions)
   }finally{db.close()}
 }
}
const summary=(data:Manifest,digest:string)=>({format:data.format,created:data.created,files:data.files.length,sessions:data.sessions.length,bytes:data.files.reduce((sum,f)=>sum+f.bytes,0),digest})
async function verify(root:string){
 const file=join(root,'manifest.json')
 if(inspect(file).size>32*1024*1024)throw invalid()
 const bytes=readFileSync(file)
 const data=manifest.parse(JSON.parse(bytes.toString('utf8')))
 await verifyContents(root,data,true)
 return {data,digest:createHash('sha256').update(bytes).digest('hex')}
}
async function publish<T>(target:string,write:(stage:string)=>Promise<T>){
 const stage=mkdtempSync(join(dirname(target),'.orbit-stage-'))
 try{
   chmodSync(stage,0o700)
   const result=await write(stage)
   if(present(target))throw Error('대상 폴더가 이미 있습니다.')
   renameSync(stage,target)
   return result
 }catch(error){rmSync(stage,{recursive:true,force:true});throw error}
}
async function create(source:string,dest:string){
 const root=folder(source),target=fresh(dest,root)
 inspect(join(root,'orbit.sqlite'))
 if(present(join(root,'.deploying')))throw Error('업데이트가 끝난 뒤 백업하세요.')
 const file=join(root,'host.lock')
 if(present(file))inspect(file)
 const lock=new DatabaseSync(file)
 try{
  try{lock.exec('BEGIN EXCLUSIVE')}catch{throw Error('호스트를 중지한 뒤 백업하세요.')}
  return await publish(target,async stage=>{
    await snapshot(join(root,'orbit.sqlite'),join(stage,'orbit.sqlite'),true)
    mkdirSync(join(stage,'sessions'),{mode:0o700})
    const data:Manifest={format:'orbit-workspace',version:1,created:Date.now(),sessions:[],files:[await describe(stage,'orbit.sqlite')]}
    const sessions=join(root,'sessions')
    if(present(sessions)){
     inspect(sessions,true)
     for(const id of sort(readdirSync(sessions))){
      if(id==='.DS_Store')continue
      if(!uuid.test(id))throw invalid()
      const sub=join(sessions,id);inspect(sub,true)
      data.sessions.push(id);mkdirSync(join(stage,'sessions',id),{mode:0o700})
      for(const name of sort(readdirSync(sub))){
       const path='sessions/'+id+'/'+name
       const from=join(root,path),to=join(stage,path)
       inspect(from)
       if(name==='.DS_Store'||/^conversation\.sqlite-(wal|shm|journal)$/.test(name))continue
       if(!allowed(name))throw invalid()
       if(name==='conversation.sqlite')await snapshot(from,to,false)
       else{copyFileSync(from,to,constants.COPYFILE_EXCL);chmodSync(to,0o600)}
       data.files.push(await describe(stage,path))
      }
     }
    }
    writeFileSync(join(stage,'manifest.json'),JSON.stringify(data),{flag:'wx',mode:0o600})
    const checked=await verify(stage)
    return summary(checked.data,checked.digest)
  })
 }finally{lock.close()}
}
export async function backupCommand(action:string,path:string,flags:{data?:string;approve?:string}){
 if(!path)throw Error('백업 폴더를 지정하세요.')
 if(action==='create')return create(flags.data??join(homedir(),'.orbit'),path)
 if(!['verify','restore'].includes(action))throw Error('orbit backup create|verify|restore DIRECTORY')
 const root=folder(path)
 const {data,digest}=await verify(root)
 if(action==='verify')return summary(data,digest)
 if(!flags.data||digest!==flags.approve)throw Error('verify 결과의 digest와 새 --data 경로를 지정하세요.')
 return publish(fresh(flags.data,root),async stage=>{
   mkdirSync(join(stage,'sessions'),{mode:0o700})
   for(const id of data.sessions)mkdirSync(join(stage,'sessions',id),{mode:0o700})
   for(const {path} of data.files){
     const output=join(stage,path)
     copyFileSync(join(root,path),output,constants.COPYFILE_EXCL);chmodSync(output,0o600)
   }
   await verifyContents(stage,data,false)
   return summary(data,digest)
 })
}
