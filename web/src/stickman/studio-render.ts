import { projectAssets } from './videoAssets.ts'
import { openClip } from './videoDownload.ts'
import { videoApi, encoded, type VideoEnv } from './fast.ts'
import { loadReferences } from './keyframes.ts'
import { studioPrompt, inspectStudio, type StudioPlan } from './studio.ts'
import { hex } from '../commerce/db.ts'
import type { Bucket } from './service.ts'

type Check = (stage:string)=>Promise<void>
const pause=(ms:number)=>new Promise(r=>setTimeout(r,ms))

export async function renderStudio(plan:StudioPlan,env:VideoEnv,bucket:Bucket,base:string,id:string,
  output:string,check:Check,send:typeof fetch=fetch,personal?:(id:string)=>Promise<Blob>){
  if(env.STICKMAN_VIDEO_ENABLED!=='true'||!env.STICKMAN_VIDEO_API_KEY?.trim())throw Error('video_disabled')
  if(inspectStudio(plan,plan.uploads,plan.profiles))throw Error('video_reference')
  const assets=projectAssets(env,send,check)
  let failure='video_reference'
  try{
    const image=(url:string)=>({type:'image_url',image_url:{url}})
    const files=await loadReferences([plan.ids],env.ASSETS,personal)
    const refs=[],frames=[],audio=[]
    let video:{asset_id:string}|undefined
    for(const file of files.values())refs.push(image(encoded(new Uint8Array(await file.arrayBuffer()))))
    for(const [i,meta] of plan.uploads.entries()){
      const source=await bucket.get(base+'input/'+i)
      if(!source)throw Error('video_reference')
      const bytes=await source.arrayBuffer()
      if(hex(await crypto.subtle.digest('SHA-256',bytes))!==meta.hash)throw Error('video_reference')
      if(meta.kind==='video'||meta.kind==='audio'){
        failure='video_asset'
        const media=await assets.upload(meta.type,bytes)
        if(meta.kind==='video')video=media
        else audio.push(media)
      }else{
        const item=image(encoded(new Uint8Array(bytes),meta.type))
        if(meta.kind==='image')refs.push(item)
        else if(meta.kind==='first')frames.unshift({...item,frame_type:'first_frame'})
        else frames.push({...item,frame_type:'last_frame'})
      }
    }
    const body=JSON.stringify({
      model:'base',tier:'fast',resolution:'768p',duration:plan.duration,aspect_ratio:plan.ratio,
      prompt:studioPrompt(plan,plan.profiles),prompt_optimization:{mode:plan.enhance?'enhance':'raw'},deoil:false,
      frame_images:frames.length?frames:undefined,reference_images:refs.length?refs:undefined,
      reference_video:video,reference_audios:audio.length?audio:undefined
    })
    const expected=plan.duration*20000
    failure='video_price'
    await check('studioquote')
    const quote=await videoApi(env,send,failure,'/quote',body)
    if(quote.price?.currency!=='CNY'||quote.price.amount_micros!==expected)throw Error(failure)
    failure='video_submit'
    await check('filming')
    let job=await videoApi(env,send,failure,'',body,'studio-'+id)
    const ticket=job.id
    if(!ticket)throw Error(failure)
    failure='video_failed'
    const start=Date.now()
    for(let n=0;job.status!=='succeeded';n++){
      if(job.id!==ticket||['failed','cancelled'].includes(job.status))throw Error(failure)
      if(Date.now()-start>660000)throw Error('video_timeout')
      await pause(Math.min(12000,4000+n*1000))
      await check('filming')
      job=await videoApi(env,send,failure,'/'+encodeURIComponent(ticket))
    }
    if(job.id!==ticket||job.price?.currency!=='CNY'||job.price.amount_micros!==expected)throw Error('video_price')
    failure='video_download'
    await check('studiosave')
    const response=await openClip(send,job.output!.url,90000)
    const length=Number(response.headers.get('content-length'))
    if(!response.ok||!response.body||!Number.isSafeInteger(length)||length>96*1024*1024)throw Error(failure)
    // Keep the known-length origin stream intact for R2. Bound chunked downloads separately.
    let size=length
    if(length){
      await bucket.put(output,response.body)
    }else{
      const reader=response.body.getReader()
      const parts:Uint8Array<ArrayBuffer>[]=[]
      for(;;){
        const {done,value}=await reader.read()
        if(done)break
        size+=value.length
        if(size>32*1024*1024){await reader.cancel();throw Error(failure)}
        parts.push(new Uint8Array(value))
      }
      await bucket.put(output,await new Blob(parts).arrayBuffer())
    }
    if(size<16||(await bucket.head(output))?.size!==size)throw Error(failure)
    const header=await bucket.get(output,{range:{offset:0,length:16}})
    if(!header||String.fromCharCode(...new Uint8Array(await header.arrayBuffer(),4,4))!=='ftyp')throw Error(failure)
    return size
  }catch(e){
    if(e instanceof Error && /^(inactive|video_[a-z]+)$/.test(e.message))throw e
    throw Error(failure)
  }finally{
    await assets.cleanup()
  }
}
