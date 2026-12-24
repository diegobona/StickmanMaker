// Freeze only the pixels changed by native text draws. The scripts still draw all
// frames, characters and scenery. Do not ship an operating-system font in an image.
const fs = require('node:fs'), z = require('node:zlib'), crypto = require('node:crypto')
const {createCanvas} = require('@napi-rs/canvas')
const proto = Object.getPrototypeOf(createCanvas(1,1).getContext('2d'))
const measure = proto.measureText
const record = process.env.TEXT_CAPTURE === '1'
const file = '/work/labels.bin'
const fd = fs.openSync(file,record?'wx':'r')
const metrics = record?{}:JSON.parse(fs.readFileSync('/work/metrics.json'))
const tmp = Buffer.alloc(24)
const read = buf => { if(fs.readSync(fd,buf)!==buf.length) throw Error('short label stream') }
let count = 0
proto.measureText = function(s) {
  const key = JSON.stringify([this.font,s])
  if(record) metrics[key]=measure.call(this,s).width
  if(metrics[key]===undefined) throw Error('unknown measure')
  return {width:metrics[key]}
}
for(const method of ['fillText','strokeText']) {
  const draw = proto[method]
  proto[method]=function(s,x,y,...args){
    const id=crypto.createHash('sha256').update(JSON.stringify([method,s,this.font])).digest().readUInt32LE()
    count++
    if(record){
      const m=this.getTransform(), w=measure.call(this,s).width, h=parseFloat(this.font.match(/[\d.]+(?=px)/)[0])
      const cx=m.a*x+m.c*y+m.e, cy=m.b*x+m.d*y+m.f
      const dx=Math.ceil((w+2*h)*Math.abs(m.a)+2*h*Math.abs(m.c)+24)
      const dy=Math.ceil((w+2*h)*Math.abs(m.b)+2*h*Math.abs(m.d)+24)
      const X=Math.max(0,Math.floor(cx-dx)),Y=Math.max(0,Math.floor(cy-dy))
      const W=Math.min(this.canvas.width, Math.ceil(cx+dx))-X
      const H=Math.min(this.canvas.height,Math.ceil(cy+dy))-Y
      const sample=()=>new Uint32Array(this.getImageData(X,Y,W,H).data.buffer)
      const a=W>0&&H>0?sample():null
      draw.call(this,s,x,y,...args)
      let bytes=Buffer.alloc(0)
      if(a){
        const b=sample()
        let l=W,r=-1,t=H,u=-1
        for(let i=0;i<a.length;i++) if(a[i]!==b[i]){
          const col=i%W, row=(i/W)|0
          l=Math.min(l,col); r=Math.max(r,col); t=Math.min(t,row); u=Math.max(u,row)
        }
        if(r>=0){
          const width=r-l+1,height=u-t+1
          const patch=new Uint32Array(width*height)
          for(let j=0;j<height;j++) for(let k=0;k<width;k++){
            const ix=(t+j)*W+l+k
            if(a[ix]!==b[ix]) patch[j*width+k]=b[ix]
          }
          bytes=z.deflateRawSync(Buffer.from(patch.buffer),{level:1})
          ;[X+l,Y+t,width,height].forEach((v,i)=>tmp.writeUInt32LE(v,8+4*i))
        }
      }
      tmp.writeUInt32LE(id);tmp.writeUInt32LE(bytes.length,4)
      fs.writeSync(fd,tmp); if(bytes.length)fs.writeSync(fd,bytes)
    } else {
      read(tmp)
      if(tmp.readUInt32LE()!==id) throw Error('wrong label order')
      const size=tmp.readUInt32LE(4)
      if(!size)return
      const [X,Y,W,H]=[8,12,16,20].map(i=>tmp.readUInt32LE(i))
      const buf=Buffer.alloc(size);read(buf)
      const data=z.inflateRawSync(buf)
      const patch=new Uint32Array(data.buffer,data.byteOffset,W*H)
      const frame=this.getImageData(X,Y,W,H)
      const pixels=new Uint32Array(frame.data.buffer)
      for(let i=0;i<patch.length;i++) if(patch[i]) pixels[i]=patch[i]
      this.save();this.resetTransform();this.putImageData(frame,X,Y);this.restore()
    }
  }
}
process.on('exit',()=>{
  if(record)fs.writeFileSync('/work/metrics.json',JSON.stringify(metrics))
  else if(fs.readSync(fd,tmp)!==0)process.exitCode=1
  fs.closeSync(fd)
  console.log('text draws',count)
})
