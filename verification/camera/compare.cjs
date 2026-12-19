// Same timestamps on both sides. Only the subtitle gutter and audio are removed.
const fs = require('node:fs')
const path = require('node:path')
const {execFileSync} = require('node:child_process')
const {createCanvas, GlobalFonts} = require('node:module').createRequire(path.resolve(process.argv[2], 'package.json'))('@napi-rs/canvas')
const font = process.env.STICKMAN_CN_FONT || '/usr/share/fonts/opentype/noto/NotoSansCJK-Bold.ttc'
if (!GlobalFonts.registerFromPath(font, 'Cn')) throw Error('Chinese font unavailable')
const tmp = fs.mkdtempSync(path.join(require('node:os').tmpdir(),'coverage-'))
const ff = (...args)=>execFileSync('ffmpeg',['-hide_banner','-loglevel','error','-y',...args],{cwd:tmp})
const scenes = [
 ['fall','对比实验',[[7.4,17.8],[20.4,25.3]]],
 ['water','容器剖面',[[9,12.6],[15.7,24.9]]],
 ['viewer','第一人称',[[9.9,20.4],[26.5,30]]],
 ['recording','录像回放',[[10.8,15.6],[17.4,28.8]]],
]
const files = []
for(const [key,name,spans] of scenes){
 const canvas = createCanvas(1208,84), ctx = canvas.getContext('2d')
 ctx.fillStyle='#101d2e'
 ctx.fillRect(0,0,1208,84)
 ctx.textAlign='center'
 ctx.font='29px Cn'
 ctx.fillStyle='#dce6f6'
 ctx.fillText('优化前',300,52)
 ctx.fillStyle='#4dedd3'
 ctx.fillText('优化后',908,52)
 ctx.font='22px Cn'
 ctx.fillStyle='#ffffff'
 ctx.fillText(name,604,50)
 fs.writeFileSync(path.join(tmp,'bar.png'),canvas.toBuffer('image/png'))
 for(const [start,end] of spans){
  const input = phase=>['-ss',String(start),'-t',String(end-start),'-i',path.join(__dirname,phase,key,'film.mp4')]
  const crop='crop=1080:1368:0:0,scale=600:760:flags=lanczos,setsar=1,setpts=PTS-STARTPTS'
  const stack='[0:v]'+crop+',pad=608:760:0:0:color=0x101d2e[l];[1:v]'+crop+'[r];[l][r]hstack=shortest=1[p];[2:v][p]vstack=shortest=1,fps=30[out]'
  const file=files.length+'.mp4'
  ff(...input('before'),...input('after'),'-loop','1','-framerate','30','-i','bar.png','-filter_complex',stack,'-map','[out]','-an','-pix_fmt','yuv420p','-c:v','libx264','-preset','veryfast','-crf','17',file)
  files.push("file '"+file+"'")
 }
}
fs.writeFileSync(path.join(tmp,'clips.txt'),files.join('\n')+'\n')
const out = path.join(__dirname,'compare.mp4')
ff('-f','concat','-i','clips.txt','-c','copy','-an','-movflags','+faststart',out)
ff('-i',out,'-vf','fps=1/2,scale=410:-2,tile=4x8','-frames:v','1','-q:v','2',path.join(__dirname,'silent.jpg'))
fs.rmSync(tmp,{recursive:true,force:true})
