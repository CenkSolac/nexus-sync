'use strict'
const fs = require('node:fs')
const f = fs.promises
const path = require('node:path')
const os = require('node:os')
const https = require('node:https')
const {randomBytes, createHash, X509Certificate} = require('node:crypto')
const {pipeline} = require('node:stream/promises')
const {Transform} = require('node:stream')
const secret = () => randomBytes(32).toString('hex')
const hash = s => createHash('sha256').update(s).digest('hex')
const max = 256*1024*1024
const valid = n => typeof n === 'string' && n.length<=160 && !!n &&
  !/[<>:"/\\|?*\x00-\x1f\u202a-\u202e\u2066-\u2069]/.test(n) &&
  !/^[. ]|[ .]$|^(con|prn|aux|nul|com[0-9]|lpt[0-9])(\.|$)/i.test(n)
const addresses = () => Object.values(os.networkInterfaces()).flat().filter(i =>
  !i.internal && i.family==='IPv4' && /^(192\.168\.|10\.|172\.(1[6-9]|2[0-9]|3[01])\.)/.test(i.address)
).map(i=>i.address)
function reply(res,status,data={}) {
  res.writeHead(status,{'content-type':'application/json','cache-control':'no-store'})
  res.end(JSON.stringify(data))
}

async function hub(root, network=addresses) {
  const {snapshot,revision}=await import('./library.mjs')
  const stateFile=path.join(root,'hub.json')
  const vault=path.join(root,'vault')
  const shared=path.join(root,'Shared')
  for(const dir of [vault,shared])await f.mkdir(dir,{recursive:true})
  let data=fs.existsSync(stateFile)?JSON.parse(await f.readFile(stateFile,'utf8')):
    {devices:[],history:[],lang:'tr',auto:false}
  function save(){
    fs.writeFileSync(stateFile+'.tmp',JSON.stringify(data),{mode:0o600})
    fs.renameSync(stateFile+'.tmp',stateFile)
  }
  const identity=path.join(root,'identity.json')
  if(!fs.existsSync(identity)){
    const keys=await require('selfsigned').generate([{name:'commonName',value:'Nexus Sync'}],
      {keyType:'ec',curve:'P-256',algorithm:'sha256',notAfterDate:new Date(Date.now()+3650*86400000)})
    await f.writeFile(identity,JSON.stringify({key:keys.private,cert:keys.cert}),{mode:0o600,flag:'wx'})
  }
  const keys=JSON.parse(await f.readFile(identity,'utf8'))
  const pin=hash(new X509Certificate(keys.cert).raw)
  let server,origin,invite,manifest=[],skipped=0,scanning=false,scanError=false
  const live=new Map(), seen=new Map(), sessions=new Map()
  function log(row){
    data.history.unshift({time:Date.now(),...row})
    save()
  }
  async function scan(){
    if(scanning)return
    scanning=true
    try{
      const rows=[]
      let omitted=0
      const base=await f.lstat(shared)
      if(!base.isDirectory()||base.isSymbolicLink())throw Error('folder')
      for(const ent of await f.readdir(shared,{withFileTypes:true})){
        if(!ent.isFile()||!valid(ent.name)||rows.length>=500){omitted++;continue}
        const st=await f.lstat(path.join(shared,ent.name)).catch(()=>null)
        if(!st?.isFile()||st.nlink!==1||st.size>max){omitted++;continue}
        const id=hash(ent.name)
        const rev=await revision(snapshot('files',[{id,size:st.size,modified:st.mtimeMs,changed:st.ctimeMs}]))
        rows.push({name:ent.name,size:st.size,id,rev})
      }
      manifest=rows
      skipped=omitted
      scanError=false
    }catch{manifest=[];scanError=true}finally{scanning=false}
  }
  const timer=setInterval(scan,5000)
  timer.unref()
  await scan()
  async function share(src) {
    const name=path.basename(src)
    if(!valid(name)||(await f.stat(src)).size>max)throw Error('file')
    const tmp=path.join(shared,'.'+secret())
    try{
      await f.copyFile(src,tmp,fs.constants.COPYFILE_EXCL)
      await f.link(tmp,path.join(shared,name))
    }finally{await f.rm(tmp,{force:true})}
    await scan()
  }
  async function move(input,output,item,peer,dir){
    const key=secret(),start=Date.now()
    const progress={name:item.name,size:item.size,bytes:0,speed:0,dir}
    live.set(key,progress)
    try{
      await pipeline(input,new Transform({transform(chunk,enc,cb){
        progress.bytes+=chunk.length
        progress.speed=Math.round(progress.bytes*1000/Math.max(1,Date.now()-start))
        if(progress.bytes>item.size||!data.devices.includes(peer))return cb(Error('transfer'))
        cb(null,chunk)
      }}),output)
      if(progress.bytes!==item.size)throw Error('short')
      return progress.speed
    }finally{live.delete(key)}
  }
  async function handle(req,res,current){
    if(server!==current||req.headers.origin)return reply(res,403)
    const route=req.url,auth=req.headers.authorization||''
    if(route==='/pair' && req.method==='POST'){
      if(!invite||invite.expires<Date.now()||auth!=='Bearer '+invite.code)return reply(res,403)
      invite=null
      const name=decodeURIComponent(req.headers['x-device']||'Android').slice(0,54)
      const token=secret(),id=secret()
      data.devices.push({id,name,token:hash(token)})
      save()
      return reply(res,200,{token,name:os.hostname()})
    }
    const peer=data.devices.find(p=>auth.startsWith('Bearer ')&&hash(auth.slice(7))===p.token)
    if(!peer)return reply(res,401)
    sessions.set(req.socket,peer.id)
    seen.set(peer.id,Date.now())
    if(route==='/files' && req.method==='GET')return reply(res,200,{files:manifest,auto:data.auto})
    if(live.size>=4)return reply(res,429)
    if(route.startsWith('/file/')&&req.method==='GET'){
      const row=manifest.find(x=>route==='/file/'+x.rev)
      if(!row)return reply(res,404)
      const filename=path.join(shared,row.name)
      if((await f.lstat(shared)).isSymbolicLink())return reply(res,409)
      const st=await f.lstat(filename)
      if(!st.isFile()||st.nlink!==1||await revision(snapshot('files',[{id:row.id,size:st.size,modified:st.mtimeMs,changed:st.ctimeMs}]))!==row.rev)return reply(res,409)
      const file=await f.open(filename,'r')
      try{
        const opened=await file.stat()
        if(opened.ino!==st.ino||opened.dev!==st.dev||opened.size!==st.size)return reply(res,409)
        res.writeHead(200,{'content-length':row.size,'content-type':'application/octet-stream'})
        const speed=await move(file.createReadStream(),res,row,peer,'out')
        log({dir:'out',name:row.name,size:row.size,speed,peer:peer.name})
      }finally{await file.close()}
      return
    }
    if(route==='/upload' && req.method==='POST'){
      const name=decodeURIComponent(req.headers['x-name']||''),size=Number(req.headers['content-length'])
      if(!valid(name)||!Number.isSafeInteger(size)||size<0||size>max)return reply(res,400)
      const id=secret(),dest=path.join(vault,id)
      try{
        const speed=await move(req,fs.createWriteStream(dest,{flags:'wx'}),{name,size},peer,'in')
        log({id,name,size,speed,dir:'in',peer:peer.name})
      }catch(e){await f.rm(dest,{force:true});throw e}
      return reply(res,201)
    }
    reply(res,404)
  }
  function stop(){
    const current=server
    server=null;invite=null;origin=null;seen.clear()
    current?.close()
    current?.closeAllConnections()
    for(const s of sessions.keys())s.destroy()
    sessions.clear()
  }
  async function start(ip){
    if(!network().includes(ip))throw Error('network')
    stop()
    const current=https.createServer({...keys,minVersion:'TLSv1.2'},(req,res)=>{
      handle(req,res,current).catch(()=>res.headersSent?res.destroy():reply(res,500))
    })
    current.on('secureConnection',s=>s.once('close',()=>sessions.delete(s)))
    current.maxConnections=16
    current.requestTimeout=300000
    await new Promise((resolve,reject)=>current.once('error',reject).listen(49162,ip,resolve))
    server=current
    origin='https://'+ip+':'+current.address().port
    data.ip=ip;save()
  }
  async function pair(){
    if(!origin)throw Error('network')
    const code=secret()
    const text=JSON.stringify({url:origin,pin,code})
    const qr=await require('qrcode').toDataURL(text,{width:336,margin:3,errorCorrectionLevel:'M'})
    invite={code,expires:Date.now()+120000}
    return {text,qr,expires:invite.expires}
  }
  function revoke(id){
    data.devices=data.devices.filter(d=>d.id!==id)
    for(const [s,pid] of sessions)if(pid===id)s.destroy()
    save()
  }
  function state(){
    return {platform:'win',name:os.hostname(),ip:data.ip,ips:network(),online:!!origin,auto:data.auto,
      lang:data.lang,inviting:!!invite&&invite.expires>Date.now(),skipped,scanError,
      devices:data.devices.map(({id,name})=>({id,name,online:Date.now()-(seen.get(id)||0)<20000})),
      files:manifest,history:data.history.slice(0,500),live:[...live.values()]}
  }
  return {start,stop,pair,share,scan,revoke,state,shared,cancel:()=>{invite=null},
    archive:id=>{if(!data.history.some(r=>r.id&&r.id===id))throw Error('file');return path.join(vault,id)},
    auto:value=>{data.auto=!!value;save()},lang:l=>{data.lang=l==='en'?'en':'tr';save()},
    close:()=>{clearInterval(timer);stop()}}
}
module.exports={hub,valid}
