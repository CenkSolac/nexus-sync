'use strict'
const $=id=>document.getElementById(id)
const modal=document.querySelector('dialog')
const mobile=!!window.Mobile
const call=async(cmd,val='')=>mobile?(cmd==='state'?JSON.parse(Mobile.state()):Mobile.action(cmd,String(val))):window.desktop.run(cmd,val)
let s={},page='home',last='',invitation=null,locked=false,reading=false
const t=(tr,en)=>s.lang==='en'?en:tr
const esc=x=>String(x??'').replaceAll('&','&amp;').replaceAll('<','&lt;').replaceAll('>','&gt;').replaceAll('"','&quot;')
const marks={
 home:'M3 10 12 3l9 7v11h-6v-7H9v7H3Z',
 files:'M3 5h7l2 3h9v12H3Z',
 devices:'M3 16V4h14v4M2 19h8M13 10h8v11h-8Z',
 history:'M3 5v5h5M3 10a9 9 0 1 1 1 7M12 7v6l3 2',
 send:'M3 9 21 3l-6 18-4-8ZM11 13 21 3',
 in:'M12 3v13M6 10l6 6 6-6M3 17v4h18v-4',
 pair:'M3 3h7v7H3ZM14 3h7v7h-7ZM3 14h7v7H3ZM14 14h3v3h4M14 21h3M21 21h.1',
 sync:'M21 4v6h-6M3 20v-6h6M20 10a8 8 0 0 0-15-3M4 14a8 8 0 0 0 15 3',
 next:'M9 5l7 7-7 7'
}
const svg=k=>'<svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round" stroke-linecap="round"><path d="'+marks[k]+'"/></svg>'
const icon=k=>'<span class="icon '+(['in','sync','pair'].includes(k)?'mint':'')+'">'+svg(k)+'</span>'
const btn=(act,label,id='',style='quiet',mark='')=>'<button class="'+style+'" data-act="'+act+'" data-id="'+esc(id)+'">'+(mark?svg(mark):'')+label+'</button>'
const size=n=>n<1024?n+' B':n<1048576?(n/1024).toFixed(1)+' KB':(n/1048576).toFixed(1)+' MB'
const row=(k,title,sub,right='')=>'<div class="row">'+icon(k)+'<div><b>'+esc(title)+'</b><small>'+esc(sub)+'</small></div>'+right+'</div>'
const empty=(k,a,b)=>'<div class="empty">'+icon(k)+'<b>'+a+'</b><small>'+b+'</small></div>'
const block=x=>'<div class="card">'+x+'</div>'
const heading=(a,b='')=>'<div class="heading"><h2>'+a+'</h2>'+b+'</div>'
const tile=(k,title,sub)=>'<button class="tile" data-act="page" data-id="'+k+'">'+icon(k)+'<div><b>'+title+'</b><small>'+sub+'</small></div>'+svg('next')+'</button>'
const art='<svg class="art" viewBox="0 0 300 200" fill="none" stroke-width="2"><circle cx="155" cy="100" r="94" stroke="#84dbff22"/><circle cx="155" cy="100" r="70" stroke="#84dbff33"/><circle cx="155" cy="100" r="46" stroke="#84dbff33"/><path d="M57 99H263" stroke="#82e9cb" class="flow"/><g stroke="#a4baff" fill="#162941"><rect x="12" y="63" width="94" height="63" rx="7"/><path d="M4 128h110l-6 8H10Z"/><path d="M40 105V82l34 24V82" stroke="#79edce" stroke-width="5" stroke-linejoin="round"/></g><rect x="222" y="49" width="55" height="101" rx="10" fill="#162941" stroke="#7de5c8"/><path d="M240 58h20M243 140h13" stroke="#7de5c8"/><path d="M239 99l7 7 14-15" stroke="#99e5ce" stroke-width="4"/><circle cx="160" cy="100" r="23" fill="#74e6c2"/><path d="M147 96h24l-6-6m8 15h-24l6 6" stroke="#0c3237" stroke-width="3" stroke-linejoin="round"/></svg>'
const pairButton=()=>btn('pair',mobile?t('QR tara','Scan QR'):t('Cihaz eşleştir','Pair device'),'','primary','pair')
const sendButton=()=>btn('send',mobile?t('Dosya gönder','Send file'):t('Dosya ekle','Add files'),'','primary','send')
function render(){
 const tabs={home:t('Genel bakış','Overview'),files:t('Dosyalar','Files'),devices:t('Cihazlar','Devices'),history:t('Geçmiş','History')}
 document.documentElement.lang=s.lang
 $('lang').textContent=t('EN','TR')
 $('os').textContent=mobile?'Android':'Windows'
 $('nav').innerHTML=Object.keys(tabs).map(k=>btn('page',tabs[k],k,page===k?'on':'',k)).join('')
 const paired=s.devices.length>0
 const start=btn('start',t('Bağlantıyı aç','Start sharing'),'','primary','sync')
 const active=s.devices.filter(d=>d.online).length
 const messages={denied:t('Kod geçersiz veya erişim kaldırıldı. Yeniden eşleştir.','Code invalid or access revoked. Pair again.'),failed:t('İşlem tamamlanamadı. Bağlantıyı, dosya boyutunu ve boş alanı kontrol et.','Operation failed. Check connection, file size and available space.'),sent:t('Dosya gönderildi.','File sent.'),saved:t('Kopya kaydedildi.','Copy saved.'),storage:t('Depolama hatası','Storage error')}
 $('notice').textContent=messages[s.error]||''
 const state=s.online?(mobile?t('Bağlı','Connected'):t('Paylaşım açık','Sharing on')):t('Çevrimdışı','Offline')
 const title=!paired?t('Cihazlarını bağla','Connect your devices'):s.online?t('Aktarıma hazır','Ready to transfer'):t('Bağlantı bekleniyor','Waiting for a connection')
 const msg=mobile?(paired?esc(s.devices[0].name)+' · '+t('Aynı Wi-Fi ağına bağlan.','Use the same Wi-Fi network.'):t('Bilgisayarda Nexus Sync’i aç ve eşleştirme kodunu tara.','Open Nexus Sync on your PC and scan the pairing code.')):
 s.online?t('Paylaşım klasörü tüm eşleşmiş cihazlara açık.','All paired devices have access to the shared folder.'):t('Telefonunla aynı yerel ağı kullan. Sadece paylaşım klasöründeki dosyalar görünür.','Use the same local network. Only files in the shared folder are visible.')
 const primary=mobile?(paired?sendButton():pairButton()):(!s.online?start:paired?sendButton():pairButton())
 const second=mobile?(paired?btn('refresh',t('Tümünü al','Get all')):btn('manual',t('Kod gir','Enter code'))):
 s.online?btn('stop',t('Durdur','Stop')):btn('folder',t('Klasörü aç','Open folder'))
 const hero='<div class="hero">'+art+'<span class="badge '+(s.online?'yes':'')+'">'+state+' · '+esc(mobile?s.name:s.online?s.ip:s.name)+'</span><h1>'+title+'</h1><p>'+msg+'</p><div class="actions">'+primary+second+'</div></div>'
 const live=s.live.length?block(s.live.map(i=>row(i.dir==='in'?'in':'send',i.name,size(i.bytes)+' / '+size(i.size)+' · '+size(i.speed)+'/s','<progress max="'+(Number(i.size)||1)+'" value="'+Number(i.bytes)+'"></progress>')).join('')):''
 const history=rows=>block(rows.map(r=>row(r.dir==='in'?'in':'send',r.name,
   (r.dir==='in'?t('Alındı','Received'):t('Gönderildi','Sent'))+' · '+r.peer+' · '+size(r.size)+' · '+size(r.speed)+'/s · '+new Date(r.time).toLocaleString(t('tr-TR','en-GB')),
   r.id?btn('restore',t('Kopya kaydet','Save copy'),r.id):'')).join('')||empty('history',t('Henüz aktarım yok','No transfers yet'),t('Tamamlanan aktarımlar ve alınan sürümler burada görünür.','Completed transfers and received versions appear here.')))
 let content=''
 if(page==='home'){
   content=hero+'<div class="tiles">'+tile('devices',tabs.devices+' · '+s.devices.length,active+' '+t('bağlı cihaz','connected'))+
    tile('files',tabs.files+' · '+s.files.length,s.auto?t('Otomatik eşitleme açık','Auto sync on'):t('Elle eşitleme','Manual sync'))+'</div>'+
    heading(t('Son aktarımlar','Recent transfers'),btn('page',t('Tümü','View all'),'history'))+history(s.history.slice(0,4))
 }
 if(page==='history')content='<h1>'+tabs.history+'</h1><p class="hint">'+t('Alınan her sürüm ayrı saklanır. Geri yüklemek için bir kopya kaydet. Son 500 işlem gösterilir.','Each received version is stored separately. Save a copy to restore it. Showing the latest 500 transfers.')+'</p><br>'+history(s.history)
 if(page==='devices')content='<h1>'+tabs.devices+'</h1><div class="actions">'+(!mobile&&!s.online?start:pairButton())+(mobile?btn('manual',t('Kod gir','Enter code')):s.online?btn('stop',t('Durdur','Stop')):'')+'</div>'+
   heading(t('Eşleşmiş cihazlar','Paired devices'))+block(s.devices.map(d=>row('devices',d.name,d.online?t('Bağlı','Connected'):t('Çevrimdışı','Offline'),btn('ask',t('Kaldır','Remove'),d.id,'danger'))).join('')||
   empty('pair',t('Eşleşmiş cihaz yok','No paired devices'),t('Yalnızca güvendiğin cihazları eşleştir.','Only pair devices you trust.')))
 if(page==='files'){
   const note=mobile?t('Windows → Android · Her iki cihazda açıldığında uygulama ön plandayken 10 saniyede bir yeni sürümleri alır.','Windows → Android · Enable on both devices to fetch versions every 10 seconds while open.'):
    t('Windows → Android · Telefon da izin verdiğinde paylaşım klasöründeki yeni sürümler otomatik alınır.','Windows → Android · New versions are fetched automatically if the phone opts in too.')
   content='<h1>'+tabs.files+'</h1><div class="actions">'+(!mobile||paired?sendButton():'')+(mobile?paired?btn('refresh',t('Tümünü al','Get all')):'':btn('folder',t('Klasörü aç','Open folder')))+'</div><br>'+
   block(row('sync',t('Otomatik eşitleme','Automatic sync'),note,btn('auto',s.auto?t('Açık','On'):t('Kapalı','Off'),'',s.auto?'primary':'quiet')))+
   (mobile&&s.auto&&!s.remoteAuto?'<small class="hint">'+t('Bilgisayarda da otomatik eşitlemeyi aç.','Enable automatic sync on the PC too.')+'</small>':'')+
   heading(t('Paylaşım klasörü','Shared folder'))+block(s.files.map(r=>row('files',r.name,size(r.size),mobile?(r.saved?btn('restore',t('Kopya kaydet','Save copy'),r.rev):btn('get',t('Al','Get'),r.rev)):'')).join('')||
   empty('files',t('Gösterilecek dosya yok','No files to show'),mobile?t('Önce bilgisayara bağlan.','Connect to your computer first.'):t('Bu klasöre dosya ekle. Aynı adlı bir sürüm için klasördeki dosyayı güncelle.','Add a file here. For a new version update the file in the folder.')))+
   '<small class="hint">'+t('En fazla 500 dosya · Dosya başına 256 MiB · Alt klasörler ve gizli nokta dosyaları hariç.','Up to 500 files · 256 MiB each · Subfolders and dotfiles excluded.')+(s.skipped?' · '+s.skipped+t(' öğe atlandı',' skipped'):'')+(s.scanError?t(' · Klasör okunamadı',' · Folder unavailable'):'')+'</small>'
 }
 $('panel').innerHTML=live+content
}
function popup(title,html){
 $('modal').innerHTML='<h2>'+title+'</h2>'+html
 if(!modal.open)modal.showModal()
}
async function update(){
 if(reading)return
 reading=true
 try{
   s=await call('state')
   if(invitation&&(!s.inviting||invitation.expires<=Date.now()))modal.close()
   const key=JSON.stringify(s)+page
   if(key!==last){render();last=key}
 }finally{reading=false}
}
modal.onclose=()=>{if(invitation){invitation=null;call('cancel')}}
const startServer=async ip=>{await call('start',ip);await update();if(!s.devices.length)await showPair()}
async function showPair(){
 if(mobile)return call('pair')
 invitation=await call('pair')
 popup(t('Telefonu eşleştir','Pair your phone'),'<p>'+t('Android’de QR tara düğmesine dokun. Kod iki dakika geçerli ve tek kullanımlık.','Tap Scan QR on Android. Single use, expires in two minutes.')+'</p><img alt="QR" src="'+invitation.qr+'"><details><summary>'+t('Elle eşleştirme kodu','Manual pairing code')+'</summary><textarea rows="4" readonly>'+esc(invitation.text)+'</textarea></details>')
}
document.addEventListener('click',async e=>{
 const button=e.target.closest('[data-act]')
 if(!button||locked)return
 const {act,id}=button.dataset
 locked=true
 try{
   if(act==='close')modal.close()
   else if(act==='page')page=id
   else if(act==='lang')await call('lang',t('en','tr'))
   else if(act==='auto')await call('auto',!s.auto)
   else if(act==='start'){
     if(!s.ips.length)throw Error('offline')
     if(s.ips.length===1)await startServer(s.ips[0])
     else popup(t('Yerel ağ seç','Choose a network'),'<select id="ip">'+s.ips.map(ip=>'<option>'+esc(ip)+'</option>').join('')+'</select>'+btn('connect',t('Başlat','Start'),'','primary'))
   }else if(act==='connect'){const ip=$('ip').value;modal.close();await startServer(ip)}
   else if(act==='pair')await showPair()
   else if(act==='manual')popup(t('Bilgisayardaki kod','Code from your PC'),'<textarea id="code" rows="5"></textarea>'+btn('join',t('Eşleştir','Pair'),'','primary'))
   else if(act==='join'){await call('join',$('code').value);modal.close()}
   else if(act==='ask')popup(t('Eşleşmeyi kaldır?','Remove pairing?'),'<p>'+t('Alınan dosyalar saklanır.','Received files are kept.')+'</p>'+btn('revoke',t('Kaldır','Remove'),id,'danger'))
   else {if(act==='revoke')modal.close();await call(act,id)}
   await update()
 }catch(err){
   popup(t('İşlem tamamlanamadı','Could not complete action'),'<p>'+(act==='start'||act==='connect'?t('Wi-Fi bağlantısını ve 49162 bağlantı noktasını kontrol et.','Check Wi-Fi and port 49162.'):t('Dosya adını, boyutunu ve aynı isimde başka bir dosya olup olmadığını kontrol et.','Check file name, size and duplicate names.'))+'</p>')
 }finally{locked=false}
})
window.ready=update()
setInterval(update,800)
