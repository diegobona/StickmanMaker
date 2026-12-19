// Offline inputs by default. Quote first. Explicit run starts 9 paid jobs, resumable with the same local IDs.
const fs=require('node:fs'),{parseEnv}=require('node:util'),{createHash}=require('node:crypto');
const shared='Single uninterrupted locked-off shot. Smooth expressive 2D stick figure animation matching the supplied illustration. Keep round white heads, thin dark stick limbs, mitten hands, flat colors and accessories exactly consistent. No new objects or characters, no cuts, no dialogue, no music, no text.';
const actions=[
'The red-scarf figure takes a small step, draws the yellow paper airplane back, then throws it up and to screen right with a sharp flick. The plane clearly leaves the open hand and glides out of the right edge of frame. The empty arm follows through. The figure looks up after it, scarf fluttering.',
'The incoming yellow paper airplane glides from the left toward the character wearing round glasses and a teal beanie. They reach forward and catch the plane gently between both hands. Bend both elbows to absorb the catch, then hold that same folded airplane close to the chest and smile proudly. Keep it visible.',
'The two friends raise their inner hands high and lean toward one another for one joyful high five. Palms visibly meet once in the middle, pause in contact, then separate and drop. Both smile at each other. The teal hat figure keeps the yellow paper airplane still in the other hand at screen right the entire time.'
];
const items=actions.flatMap((a,i)=>['swift','fast','standard'].map((tier,t)=>{
 const img=fs.readFileSync('shot'+(i+1)+'.png'),name=(i+1)+'-'+tier,seed=283701+i;
 const cfg={model:'base',tier,duration:5,resolution:'768p',aspect_ratio:'9:16',seed,prompt_optimization:{mode:'raw'},deoil:false,prompt:a+' '+shared};
 const body={...cfg,frame_images:[{type:'image_url',image_url:{url:'data:image/png;base64,'+img.toString('base64')},frame_type:'first_frame'}]};
 const hash=x=>createHash('sha256').update(x).digest('hex');
 return {name,body,expected:[65000,100000,150000][t],sig:hash(JSON.stringify(body)),input:{...cfg,sha256:hash(img)}}
}));
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
const write=(file,x)=>{fs.writeFileSync(file+'.tmp',JSON.stringify(x,null,2));fs.renameSync(file+'.tmp',file)};
const load=f=>fs.existsSync(f)?JSON.parse(fs.readFileSync(f)):null;
async function api(path,b,id){
 const key=process.env.VGENV_API_KEY||parseEnv(fs.readFileSync(process.env.VGENV_TEST_FILE,'utf8')).VGENV_API_KEY;
 if(!key)throw Error('key missing');
 let r=await fetch('https://api.vgenv.com/v4/videos'+path,{signal:AbortSignal.timeout(45000),redirect:'error',method:b?'POST':'GET',headers:{Authorization:'Bearer '+key,'Content-Type':'application/json',...(id?{'Idempotency-Key':id}:{})},body:b?JSON.stringify(b):undefined});
 let j=await r.json(); if(!r.ok)throw Error([r.status,j.error?.code,String(j.error?.message||'').replace(/data:.+/g,'').slice(0,132)].join(' '));return j
}
async function job(it){
 const {name,sig,body,expected}=it,file=name+'.job.json';let state=load(file);
 let q=load(name+'.quote.json');if(q?.sig!==sig||q.price?.currency!=='CNY'||q.price.amount_micros!==expected)throw Error('quote check failed');
 if(state&&state.sig!==sig)throw Error('input changed');
 if(state?.status==='succeeded'&&fs.existsSync(name+'.mp4'))return;
 if(!state){state={sig,sent:Date.now(),changes:[]};write(file,state)}
 let errors=0;
 for(let i=0;i<500;i++){
 try{
 let j=state.id?await api('/'+encodeURIComponent(state.id)):await api('',body,'stick-v1-'+sig.slice(0,44));
 if(!j.id)throw Error('missing id');
 const {id,status,created_at,queued_at,started_at,completed_at,price}=j;
 if(!state.id)state.ack=Date.now();
 if(status!==state.status){state.changes.push([Date.now(),status]);console.log(name,status,price?.amount_micros)}
 Object.assign(state,{id,status,created_at,queued_at,started_at,completed_at,price,code:j.error?.code,last:Date.now()});write(file,state);
 if(status==='succeeded'){
 const out=await fetch(j.output.url,{signal:AbortSignal.timeout(90000)});
 if(!out.ok)throw Error('download '+out.status);
 const buf=Buffer.from(await out.arrayBuffer());if(buf.toString('ascii',4,8)!=='ftyp')throw Error('bad video');
 fs.writeFileSync(name+'.mp4',buf);state.saved=Date.now();write(file,state);console.log(name,'saved',buf.length);return
 }
 if(['failed','cancelled','canceled'].includes(status)){console.log(name,state.code);return}
 errors=0
 }catch(e){console.log(name,e.message.slice(0,155));if(++errors>=5||/^4(?!29)/.test(e.message))return}
 await sleep(Math.min(5000+i*1000,13500)+Math.random()*1300);
 }
}
(async()=>{
 const mode=process.argv[2];
 if(mode==='quote'){
 for(const it of items){const j=await api('/quote',it.body);const {name,sig,input}=it;write(name+'.quote.json',{sig,input,price:j.price});console.log(name,j.price?.currency,j.price?.amount_micros);if(j.price?.amount_micros!==it.expected||j.price.currency!=='CNY'){console.log(Object.keys(j));return}}
 }else if(mode==='run'){
 for(const it of items)if(load(it.name+'.quote.json')?.sig!==it.sig)throw Error('missing quote');
 await Promise.all([0,4,8,1,5,6,2,3,7].map(async(idx,n)=>{await sleep(n*400);await job(items[idx])}))
 }else console.log('quote or run')
})().catch(e=>{console.error(e.message.slice(0,190));process.exitCode=1})
