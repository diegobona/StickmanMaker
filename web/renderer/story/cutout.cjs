// Local renderer only. Input is the job's binary asset, never a URL or SVG.
const {createCanvas,loadImage}=require('@napi-rs/canvas')
const fs=require('node:fs')
async function extract(key) {
 if(!/^prop-[a-z]{3,24}(?:-[a-z]{3,24})?$/.test(key))throw Error('bad key')
 const data=fs.readFileSync('props/'+key+'.img')
 if(data.length>8388608||data.length<32||
    !(data.readUInt32BE(0)===0x89504e47||data.readUInt16BE(0)===0xffd8))throw Error('format')
 const img=await loadImage(data)
 const {width:w,height:h}=img
 if(Math.abs(w-941)>1||h!==1672)throw Error('dimensions')
 const src=createCanvas(w,h),context=src.getContext('2d')
 context.drawImage(img,0,0)
 const pixels=context.getImageData(0,0,w,h),p=pixels.data
 // Only flood matte connected to the edges. A white dial inside a dark
 // contour must remain opaque. Reject clipped objects and noisy scenery.
 const queue=new Uint32Array(w*h),visited=new Uint8Array(w*h)
 let head=0,tail=0
 function visit(index) {
  if(visited[index])return
  visited[index]=1
  const i=index*4
  if(p[i+3]>15&&Math.min(p[i],p[i+1],p[i+2])<222)return
  p[i+3]=0
  queue[tail++]=index
 }
 for(let x=0;x<w;x++){visit(x);visit(x+(h-1)*w)}
 for(let i=0;i<w*h;i+=w){visit(i);visit(i+w-1)}
 while(head<tail){
  const i=queue[head++]
  if(i%w)visit(i-1)
  if((i+1)%w)visit(i+1)
  if(i>=w)visit(i-w)
  if(i<w*(h-1))visit(i+w)
 }
 let left=w,top=h,right=0,bottom=0,area=0
 for(let y=0;y<h;y++)for(let x=0;x<w;x++){
  if(!p[4*(y*w+x)+3])continue
  area++
  left=Math.min(x,left);right=Math.max(x,right);top=Math.min(y,top);bottom=Math.max(y,bottom)
 }
 const width=right-left+1,height=bottom-top+1
 if(area<w*h*.02||area>w*h*.8||left<3||top<3||right>=w-3||bottom>=h-3||
    area<width*height*.12||Math.max(width/height,height/width)>6)throw Error('silhouette')
 context.putImageData(pixels,0,0)
 const scale=384/Math.max(width,height)
 const target=createCanvas(Math.ceil(width*scale),Math.ceil(height*scale))
 target.getContext('2d').drawImage(src,left,top,width,height,0,0,target.width,target.height)
 fs.writeFileSync('props/'+key+'.png',target.toBuffer('image/png'),{flag:'wx'})
}
extract(process.argv[2]).catch(()=>{process.exitCode=1})
