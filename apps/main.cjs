const {app,BrowserWindow,ipcMain,shell,dialog}=require('electron')
const fs=require('node:fs/promises')
const path=require('node:path')
const {hub}=require('./hub.cjs')
const smoke=process.argv.includes('--sync-smoke')
if(smoke)app.setPath('userData',require('node:fs').mkdtempSync(path.join(app.getPath('temp'),'sync-check-')))
app.setAppUserModelId('io.github.cenksolac.sync')
let win,service
if(!smoke&&!app.requestSingleInstanceLock())app.quit()
else app.whenReady().then(async()=>{
  service=await hub(app.getPath('userData'))
  win=new BrowserWindow({width:1130,height:790,minWidth:760,minHeight:600,show:!smoke,
    backgroundColor:'#0b1120',autoHideMenuBar:true,icon:path.join(__dirname,'icon.png'),
    webPreferences:{preload:path.join(__dirname,'preload.cjs'),sandbox:true,contextIsolation:true,nodeIntegration:false}})
  win.removeMenu()
  win.webContents.on('will-navigate',e=>e.preventDefault())
  win.webContents.setWindowOpenHandler(()=>({action:'deny'}))
  win.webContents.session.setPermissionRequestHandler((wc,p,cb)=>cb(false))
  ipcMain.handle('sync',async(e,cmd,value)=>{
    if(!win||e.sender!==win.webContents||e.senderFrame!==win.webContents.mainFrame)throw Error('sender')
    if(cmd==='state')return service.state()
    if(['start','stop','lang','auto','revoke','pair','cancel'].includes(cmd))return service[cmd](value)
    if(cmd==='folder')return shell.openPath(service.shared)
    if(cmd==='refresh')return service.scan()
    if(cmd==='send'){
      const pick=await dialog.showOpenDialog(win,{properties:['openFile','multiSelections']})
      if(!pick.canceled)for(const filename of pick.filePaths)await service.share(filename)
    }
    if(cmd==='restore'){
      const row=service.state().history.find(r=>r.id&&r.id===value)
      if(!row)throw Error('file')
      const dest=await dialog.showSaveDialog(win,{defaultPath:path.join(app.getPath('downloads'),row.name)})
      if(!dest.canceled)await fs.copyFile(service.archive(value),dest.filePath,require('node:fs').constants.COPYFILE_EXCL)
    }
  })
  await win.loadFile(path.join(__dirname,'ui/index.html'))
  if(smoke){
    const test=await win.webContents.executeJavaScript("(async()=>{await window.ready;return document.body.innerText.includes('Nexus Sync') && !!document.querySelector('[data-act=start]')})()")
    if(!test)throw Error('render')
    console.log('Nexus Sync UI OK')
    app.quit()
  }
}).catch(err=>{console.error(err);if(!smoke)dialog.showErrorBox('Nexus Sync',err.message);app.exit(1)})
app.on('second-instance',()=>{win?.restore();win?.focus()})
app.on('window-all-closed',()=>app.quit())
app.on('before-quit',()=>service?.close())
