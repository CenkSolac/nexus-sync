const fs=require('node:fs')
const path=require('node:path')
const p=file=>path.join(__dirname,file)
fs.copyFileSync(p('../src/index.js'),p('library.mjs'))
fs.copyFileSync(p('../LICENSE'),p('LICENSE'))
fs.copyFileSync(p('../demo/logo.svg'),p('ui/logo.svg'))
const {PNG}=require('pngjs')
const icon=new PNG({width:256,height:256})
for(let y=0;y<256;y++)for(let x=0;x<256;x++){
 const a=x/4,b=y/4
 const d=(x1,y1,x2,y2)=>{
   const t=Math.max(0,Math.min(1,((a-x1)*(x2-x1)+(b-y1)*(y2-y1))/((x2-x1)**2+(y2-y1)**2)))
   return Math.hypot(a-x1-t*(x2-x1),b-y1-t*(y2-y1))
 }
 const color=Math.min(d(14,46,14,17),d(14,17,50,46),d(50,46,50,17))<3?[112,226,192]:
   Math.min(d(14,46,25,34),d(39,29,50,17))<3?[169,185,255]:[18,36,59]
 icon.data.set([...color,Math.hypot(Math.max(0,Math.abs(a-32)-17),Math.max(0,Math.abs(b-32)-17))<15?255:0],4*(256*y+x))
}
fs.writeFileSync(p('icon.png'),PNG.sync.write(icon))
