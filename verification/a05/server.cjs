// Isolated, single-run benchmark. No SDK, payment config, external network or user API.
const http = require('node:http')
const fs = require('node:fs')
const {spawn, execFileSync} = require('node:child_process')
const {createHash} = require('node:crypto')
const cases = require('/bench/cases.json')
const hash = data => createHash('sha256').update(data).digest('hex')
const read = file => { try { return fs.readFileSync(file,'utf8').trim() } catch { return '' } }
const usage = () => read('/sys/fs/cgroup/cpu.stat').match(/usage_usec (\d+)/)?.[1]
function cpu(){
  const us=usage()
  if(us) return Number(us)/1e6
  // Linux user + system ticks of this process and reaped subprocesses.
  return read('/proc/self/stat').split(') ')[1].split(' ').slice(11,15).reduce((n,s)=>n+Number(s),0)/100
}
let result={state:'empty'}, offset=0, peak=0
function sample() {
  let rss=0
  for(const id of fs.readdirSync('/proc').filter(s=>/^\d+$/.test(s))) {
    rss+=Number(read('/proc/'+id+'/status').match(/VmRSS:\s+(\d+)/)?.[1]||0)
  }
  peak=Math.max(peak,rss)
}
function render(id){
  const t=cases[id]
  if(!t || result.state!=='empty' || offset!==t.bytes || hash(fs.readFileSync('/tmp/data'))!==t.archive)throw Error('input')
  execFileSync('tar',['-xzf','/tmp/data','--no-same-owner','-C','/work'])
  fs.unlinkSync('/tmp/data')
  for(const [file,sum] of Object.entries(t.files))if(hash(fs.readFileSync(file))!==sum)throw Error('input hash')
  if(fs.existsSync('movie.mp4')||t.argv[0]!=='node')throw Error('recipe')
  const from=cpu(), start=performance.now()
  result={state:'rendering',id,refs:t.refs,files:Object.keys(t.files).length}
  const child=spawn('node',['-r','/bench/text.cjs',...t.argv.slice(1)],{stdio:['ignore','ignore','pipe']})
  let detail=''
  child.stderr.on('data',b=>{detail=(detail+b).slice(-380)})
  const timer=setInterval(sample,100)
  child.on('close',code=>{
    clearInterval(timer)
    const elapsed=(performance.now()-start)/1000
    result={...result,elapsed,cpu:cpu()-from,peakRssKiB:peak,peakCgroup:Number(read('/sys/fs/cgroup/memory.peak'))||null,code}
    if(code===0 && fs.existsSync('movie.mp4')){
      result.mp4=hash(fs.readFileSync('movie.mp4'))
      result.bytes=fs.statSync('movie.mp4').size
      result.state='finished'
    }else Object.assign(result,{state:'failed',detail})
  })
}
http.createServer(async(req,res)=>{
  const send=obj=>res.end(JSON.stringify(obj))
  try{
    const [_,op,param]=req.url.split('/')
    if(op==='status')return send({...result,offset,cores:require('node:os').availableParallelism(),cpuTotal:cpu(),
      cpuSource:usage()?'cgroup':'proc',cpuMax:read('/sys/fs/cgroup/cpu.max'),memLimit:read('/sys/fs/cgroup/memory.max'),uid:process.getuid()})
    if(op==='part'&&req.method==='PUT'&&result.state==='empty'&&offset===Number(param)){
      const buf=[];let n=0
      for await (const b of req){if((n+=b.length)>8*1024**2)throw Error('chunk');buf.push(b)}
      if(offset+n>Math.max(...Object.values(cases).map(c=>c.bytes)))throw Error('size')
      fs.appendFileSync('/tmp/data',Buffer.concat(buf))
      return send({offset:offset+=n})
    }
    if(op==='render'&&req.method==='POST'){render(param);return send(result)}
    if(op==='movie'&&result.state==='finished') {
      res.setHeader('Content-Length',result.bytes)
      res.setHeader('Content-Type','video/mp4')
      return fs.createReadStream('movie.mp4').pipe(res)
    }
    res.writeHead(409);send({offset})
  } catch(e){res.writeHead(400);send({error:e.message.slice(0,180)})}
}).listen(8080,'0.0.0.0')
