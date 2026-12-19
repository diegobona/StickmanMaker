// Only the runtime chooses a font file. No file or font name comes from a script.
if(plan?.language==='zh'){
 const file=process.env.STICKMAN_CN_FONT||'/usr/share/fonts/opentype/noto/NotoSansCJK-Bold.ttc'
 if(!fs.existsSync(file)||!GlobalFonts.registerFromPath(file,'Mandarin'))throw Error('missing Chinese font')
}
function nativeCaption(){
 if(plan.actionOnly)return
 const a=plan.captions.find(v=>t>=v.a&&t<v.b)
 if(!a)return
 const internal=plan.thoughts?.some(v=>v.i<=a.i&&a.i<v.j)
 const marks=plan.speechWords.slice(a.i,a.j),focus=max(0,marks.findLastIndex(w=>t>=w.a-.025))
 const stripes=marks.map(w=>w.word.replace(/[“”「」"]/g,'').replace(/[，。；、：,;:.]$/,''))
 const size=min(42,450/stripes.join('').length)
 font(size,'Mandarin')
 const widths=stripes.map(v=>c.measureText(v).width)
 let x=270-widths.reduce((a,b)=>a+b,0)/2
 for(let i=0;i<stripes.length;i++){
  const word=stripes[i],cx=x+widths[i]/2,y=756-(i===focus?3*sin(PI*go(t,marks[i].a,marks[i].b)):0)
  str(word,cx,y+3,size,ink,'Mandarin','center',8,ink)
  str(word,cx,y,size,internal?(i===focus?'#83fffa':'#e6f8ff'):i===focus?lemon:white,'Mandarin','center',6,ink)
  x+=widths[i]
 }
}
