const path=require('node:path'),fs=require('node:fs'),{execFileSync}=require('node:child_process')
if(process.platform!=='win32'||process.arch!=='x64')throw Error('Build on Windows x64')
const dir=path.resolve('dist','Nexus Sync')
const app=path.join(dir,'resources','app')
if(fs.existsSync(dir))throw Error('Move the previous dist/Nexus Sync folder before packaging')
fs.cpSync('node_modules/electron/dist',dir,{recursive:true})
fs.renameSync(path.join(dir,'electron.exe'),path.join(dir,'Nexus Sync.exe'))
fs.mkdirSync(app,{recursive:true})
for(const name of ['main.cjs','preload.cjs','hub.cjs','package.json','package-lock.json','library.mjs','icon.png','ui','LICENSE']){
  fs.cpSync(name,path.join(app,name),{recursive:true})
}
execFileSync(process.execPath,[process.env.npm_execpath,'ci','--omit=dev','--ignore-scripts','--no-audit','--no-fund'],{cwd:app,stdio:'inherit',windowsHide:true})
execFileSync(path.join(dir,'Nexus Sync.exe'),['--sync-smoke'],{stdio:'inherit',timeout:60000,windowsHide:true})
execFileSync('tar.exe',['-a','-cf','Nexus-Sync-Windows-x64.zip','Nexus Sync'],{cwd:'dist',windowsHide:true})
