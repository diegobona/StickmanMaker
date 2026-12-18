#!/usr/bin/env bash
set -eu
ffmpeg -hide_banner -y -v error -ss 4.52 -i courage/ai/film.mp4 -frames:v 1 -threads 2 classroom-day/frame.png
ffmpeg -hide_banner -y -v error -ss 3.18 -i mystery/ai/film.mp4 -frames:v 1 -threads 2 train-station-night/frame.png
ffmpeg -hide_banner -y -v error -ss 23.66 -i courage/ai/film.mp4 -frames:v 1 -threads 2 gym-day/frame.png
ffmpeg -hide_banner -y -v error -ss 5.42 -i kindness/ai/film.mp4 -frames:v 1 -threads 2 bakery-day/frame.png
ffmpeg -hide_banner -y -v error -ss 17.98 -i kindness/ai/film.mp4 -frames:v 1 -threads 2 hospital-day/frame.png
ffmpeg -hide_banner -y -v error -ss 17.8 -i mystery/ai/film.mp4 -frames:v 1 -threads 2 castle-night/frame.png
node - <<'JS'
const {createCanvas,loadImage,GlobalFonts}=require('/app/node_modules/@napi-rs/canvas'),fs=require('fs')
const ids=JSON.parse(fs.readFileSync('batch.json')).ids
GlobalFonts.registerFromPath('/app/vendor/engine/assets/Poppins-ExtraBold.ttf','P')
GlobalFonts.registerFromPath('/app/vendor/engine/assets/Poppins-SemiBold.ttf','S')
const w=354,h=629,b=18,top=84,row=h+70
const W=w*3+b*4, H=row*2+top
const board=createCanvas(W,H), c=board.getContext('2d')
const label=(s,x,y,size,col,font='S')=>{c.fillStyle=col;c.font=size+'px '+font;c.fillText(s,x,y)}
c.fillStyle='#101b2d';c.fillRect(0,0,W,H)
label('Six scenes in motion',b,51,34,'#fbf8ee','P')
label('FILM FRAMES    /    1080 × 1920    /    9 : 16',W-428,47,19,'#87e5d4')
const info={}
;(async()=>{
for(const [i,id] of ids.entries()){
 const x=b+i%3*(w+b),y=top+Math.floor(i/3)*row
 const file=['frame.png'].find(f=>fs.existsSync(id+'/'+f))
 if(file){
  const img=await loadImage(fs.readFileSync(id+'/'+file))
  info[id]=[img.width,img.height]
  c.drawImage(img,x,y,w,h)
 }else{info[id]=null;label('No image',x+25,y+158,22,'#f4be9a')}
 const a=id.split('-'),light=a.pop(),name=a.map(v=>v[0].toUpperCase()+v.slice(1)).join(' ')
 label('0'+(i+1),x,y+h+36,19,'#82e6d3')
 label(name,x+37,y+h+36,21,'#faf7f0','P')
 label(light.toUpperCase(),x+w-66,y+h+36,16,'#bac9dc')
}
fs.writeFileSync('in-scene.jpg',board.toBuffer('image/jpeg',95))
fs.writeFileSync('frame-sizes.json',JSON.stringify(info,null,2));console.log(info)
})()
JS
