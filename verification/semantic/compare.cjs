const {createCanvas,GlobalFonts}=require('/app/node_modules/@napi-rs/canvas')
const {writeFileSync}=require('node:fs')
GlobalFonts.registerFromPath('/app/vendor/engine/assets/Poppins-ExtraBold.ttf','Title')
const w=1160,h=1080
const board=createCanvas(w,h),c=board.getContext('2d')
c.fillStyle='#131f31'
c.fillRect(0,0,w,h)
c.textAlign='center'
for(const [i,txt] of ['BEFORE','AFTER'].entries()){
 const x=290+580*i
 c.fillStyle=i?'#77e1bf':'#f8edcf'
 c.font='32px Title'
 c.fillText(txt,x,63)
}
writeFileSync('/tmp/labels.png',board.toBuffer('image/png'))
