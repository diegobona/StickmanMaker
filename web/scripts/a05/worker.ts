import {DurableObject} from 'cloudflare:workers'

interface Env {
  S3: DurableObjectNamespace
  S4: DurableObjectNamespace
  A05_TOKEN: string
}

class Session extends DurableObject<Env> {
  async fetch(req: Request) {
    const box=this.ctx.container!
    const path=new URL(req.url).pathname
    if(path==='/stop'){
      const running=box.running
      if(running) await box.destroy()
      return Response.json({running,stop:Date.now()})
    }
    if(!box.running && path!=='/start')return Response.json({state:'off'},{status:409})
    const born=Date.now()
    if(!box.running)box.start({enableInternet:false})
    await box.setInactivityTimeout(90000)
    const port=box.getTcpPort(8080)
    if(path==='/start'){
      do {
        try{
          const res=await port.fetch('http://container/status',{signal:AbortSignal.timeout(2500)})
          if(res.ok)return Response.json({born,info:await res.json(),ready:Date.now()})
        }catch{}
        await new Promise(r=>setTimeout(r,300))
      }while(Date.now()-born<60000 && box.running)
      return Response.json({error:'start',running:box.running},{status:503})
    }
    const body=req.method==='PUT'?await req.arrayBuffer():undefined
    return port.fetch('http://container'+path,{method:req.method,body,headers:{Connection:'close'}})
  }
}
export class Bench3 extends Session {}
export class Bench4 extends Session {}
export default {
  async fetch(r:Request,env:Env){
    const match=new URL(r.url).pathname.match(/^\/(3|4)\/(status|start|part\/\d+|render\/(?:a439db20|b9b4b607)|movie|stop)$/)
    if(!env.A05_TOKEN || r.headers.get('Authorization')!=='Bearer '+env.A05_TOKEN || !match)
      return new Response(null,{status:404})
    const [,tier,path]=match
    const ns=tier==='3'?env.S3:env.S4
    const target=ns.get(ns.idFromName('a05'))
    return target.fetch('https://bench/'+path,{method:r.method,body:r.method==='PUT'?r.body:null})
  },
}
