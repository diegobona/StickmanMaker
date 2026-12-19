// Shared by the worker and the local pilot. No Node filesystem or environment access.
import places from '../../renderer/story/backdrops.json' with { type: 'json' }

const maxSize = 8*1024*1024
export const descriptions = new Map<string,string>()
export const endpoint = 'https://api.tu-zi.com/v1'
// Exact CDN origins observed in authenticated generation responses. No wildcard
// subdomains, credential forwarding, query logging or redirects.
const assetOrigins = new Set([
  new URL(endpoint).origin,
  ...[3, 15, 19, 21, 27, 31].map((id) => 'https://apioss' + id + '.sydney-ai.com'),
])
export const model = 'gpt-image-2.5-1k'
export const size = '941x1672'

// Private cutouts are never inserted into the public background catalogue.
// The renderer supplies only normalized, unquoted common nouns.
export function propPrompt(key: string) {
  if (!/^prop-[a-z]{3,24}(?:-[a-z]{3,24})?$/.test(key)) throw Error('invalid_prop')
  const noun = key.slice(5).replace('-', ' ')
  return 'Draw one isolated ' + noun + ' as a small recognizable prop for 2D cel animation. ' +
    'Centered, front three-quarter view, upright. One whole object, compact silhouette with a thick closed dark navy outline. ' +
    'Bold flat shapes, bright warm amber, coral and turquoise colors, sparse cream highlights. ' +
    'Solid pure white (#FFFFFF) blank background, completely white corners and margins. ' +
    'Fill 75 percent of the width while leaving clear white space on ALL sides. ' +
    'No scene, people, hands, shadows, floor, gradients, reflections, text, labels, numbers, logo, watermark, frame, or second object.'
}


for (const [name, place] of Object.entries(places)) {
  const skyline = name === 'island coast' || name === 'lake shore'
  for (const light of ['day', 'night'])
    descriptions.set(
      name.replaceAll(' ', '-') + '-' + light,
      'Create a polished full-bleed vertical 9:16 background plate for a 2D animated short. A single establishing shot of ' +
        place +
        ' at ' +
        light +
        '. Straight-on eye level. Clean hand-drawn cel animation artwork, bold simplified forms, restrained highlights, deep navy ink outlines, luminous turquoise, cream and warm coral accents, atmospheric depth. ' +
        (skyline
          ? 'This is the distant backdrop of an animation. Compose the entire island skyline as a horizontal band in the middle third between 38% and 66% from the top. A dramatic sky fills the top half. Low hills on the right. A flat stretch of pale dry sand along the bottom third. No water, ocean, waves, boats, birds or buildings. '
          : 'Keep the focal details high and towards the edges, quiet in the middle. Show an uninterrupted level floor spanning the entire bottom third, starting 65% down from the top of the image. ') +
        'No people, stick figures, signage, text, labels, logos, borders, panels or foreground objects. No photographic or 3D styling.',
    )
}


export type Evidence = { request?:string; host?:string }
async function bytes(response:Response,limit:number){
 if(!response.ok||!response.body||Number(response.headers.get('content-length'))>limit) throw Error('bad_response')
 const parts:Uint8Array[]=[]
 const stream=response.body.getReader()
 let length=0
 try{
  for(;;){
   const part=await stream.read()
   if(part.done)break
   length+=part.value.byteLength
   if(length>limit){await stream.cancel();throw Error('invalid')}
   parts.push(part.value)
  }
 }finally{stream.releaseLock()}
 const out=new Uint8Array(length)
 let offset=0
 for(const part of parts){out.set(part,offset);offset+=part.length}
 return out
}

export function valid(b:Uint8Array,prop=false){
 if(b.length<32||b.length>maxSize)return false
 // Some PNG providers round an odd width to the adjacent even pixel.
 // A cropped prop tolerates that. Background projection still requires an exact size.
 const dimensions=(w:number,h:number)=>h===1672&&(w===941||prop&&Math.abs(w-941)===1)
 const v=new DataView(b.buffer,b.byteOffset,b.byteLength)
 if(v.getUint32(0)===0x89504e47&&v.getUint32(4)===0x0d0a1a0a){
  return v.getUint32(8)===13&&v.getUint32(12)===0x49484452&&dimensions(v.getUint32(16),v.getUint32(20))&&
  v.getUint32(b.length-8)===0x49454e44
 }
 if(v.getUint16(0)!==0xffd8||v.getUint16(b.length-2)!==0xffd9)return false
 for(let pos=2;pos+9<b.length&&b[pos]===255;){
  const marker=b[pos+1],len=v.getUint16(pos+2)
  if(len<2||pos+len+2>b.length)return false
  if([192,193,194].includes(marker))return dimensions(v.getUint16(pos+7),v.getUint16(pos+5))
  pos+=len+2
 }
 return false
}

export async function generate(cfg:{key:string;inline?:boolean},prompt:string,send:typeof fetch,evidence:Evidence={},timeout=120000){
 const signal=AbortSignal.timeout(timeout)
 const reply=await send(endpoint+'/images/generations',{
  signal,method:'POST',redirect:'error',
  headers:{Authorization:'Bearer '+cfg.key,'Content-Type':'application/json'},
  body:JSON.stringify({model,prompt,size,n:1,...(cfg.inline?{response_format:'b64_json'}:{})})
 })
 const request=reply.headers.get('x-oneapi-request-id')??reply.headers.get('x-request-id')??reply.headers.get('x-new-api-request-id')
 if(request&&/^[a-zA-Z0-9_.:-]{1,128}$/.test(request))evidence.request=request
 if(!reply.ok)throw Error('rejected')
 const json=JSON.parse(new TextDecoder().decode(await bytes(reply,12*1024*1024)))
 if(json.error||json.success===false||!Array.isArray(json.data)||json.data.length!==1)throw Error('invalid')
 const item=json.data[0]
 if(typeof item.b64_json==='string'&&item.b64_json){
   const bin=atob(item.b64_json)
   if(bin.length>maxSize)throw Error('invalid')
   const buf=new Uint8Array(bin.length)
   for(let i=0;i<bin.length;i++)buf[i]=bin.charCodeAt(i)
   return buf
 }
 const url=new URL(item.url)
 // Record diagnostics only for provider CDN names, never the signed URL.
 if(/^apioss[0-9]{1,4}\.sydney-ai\.com$/.test(url.hostname))evidence.host=url.hostname
 if(!assetOrigins.has(url.origin)||url.username||url.password)throw Error('unverified_origin')
 return bytes(await send(url.href,{method:'GET',redirect:'error',signal,credentials:'omit'}),maxSize)
}
