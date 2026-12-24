import {DurableObject} from 'cloudflare:workers'

interface Env {
  S3: DurableObjectNamespace
  IP39_TOKEN: string
}

export class Verify extends DurableObject<Env> {
  private movie?: ArrayBuffer
  async fetch(req: Request) {
    const box=this.ctx.container!
    const path=new URL(req.url).pathname
    if(path==='/stop'){
      this.movie=undefined
      const running=box.running
      if(running) await box.destroy()
      return Response.json({running,stop:Date.now()})
    }
    if(!box.running && path!=='/start')return Response.json({state:'off'},{status:409})
    const born=Date.now()
    try{
      if(!box.running){this.movie=undefined;box.start({enableInternet:false})}
      await box.setInactivityTimeout(105000)
    }catch(e){return Response.json({error:String(e).slice(0,260)},{status:503})}
    const port=box.getTcpPort(8080)
    if(path==='/start'){
      do {
        try{
          const res=await port.fetch('http://container/status',{signal:AbortSignal.timeout(2500)})
          if(res.ok)return Response.json({born,info:await res.json(),ready:Date.now()})
        }catch{}
        await new Promise(r=>setTimeout(r,300))
      }while(Date.now()-born<60000 && box.running)
      let reason='start'
      if(!box.running)try{await box.monitor()}catch(e){reason=String(e).slice(0,260)}
      return Response.json({error:reason,running:box.running},{status:503})
    }
    if(path==='/movie'||path.startsWith('/movie/')){
      if(!this.movie){
        const output=await port.fetch('http://container/movie')
        if(!output.ok)return new Response(null,{status:409})
        const size=Number(output.headers.get('Content-Length'))
        if(!size||size>28*1024*1024)return new Response(null,{status:413})
        const bytes=await output.arrayBuffer()
        if(bytes.byteLength!==size)return new Response(null,{status:502})
        this.movie=bytes
      }
      if(path==='/movie')return new Response(this.movie,{headers:{'Content-Type':'video/mp4','Cache-Control':'no-store'}})
      const start=Number(path.slice(7))
      if(start>=this.movie.byteLength)return new Response(null,{status:416})
      return new Response(this.movie.slice(start,start+2097152),{headers:{'Cache-Control':'no-store'}})
    }
    const body=req.method==='PUT'?await req.arrayBuffer():undefined
    return port.fetch('http://container'+path,{method:req.method,body,headers:{Connection:'close'}})
  }
}
export default {
  async fetch(r:Request,env:Env){
    const match=new URL(r.url).pathname.match(/^\/(probe|a439db20|b9b4b607)\/(status|start|probe|part\/\d+|render\/(?:a439db20|b9b4b607)|movie(?:\/\d+)?|stop)$/)
    if(!env.IP39_TOKEN || r.headers.get('Authorization')!=='Bearer '+env.IP39_TOKEN || !match)
      return new Response(null,{status:404})
    const [,tier,path]=match
    const ns=env.S3
    const target=ns.get(ns.idFromName('ip39-'+tier))
    try{return await target.fetch('https://bench/'+path,{method:r.method,body:r.method==='PUT'?r.body:null})}
    catch(e){return Response.json({error:String(e).slice(0,260)},{status:503})}
  },
}
