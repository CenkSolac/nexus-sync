const {contextBridge,ipcRenderer}=require('electron')
contextBridge.exposeInMainWorld('desktop',{run:(cmd,value)=>ipcRenderer.invoke('sync',cmd,value)})
