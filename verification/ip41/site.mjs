import {readFileSync,writeFileSync} from 'node:fs'
import path from 'node:path'
import {createHash} from 'node:crypto'
import {setTimeout as delay} from 'node:timers/promises'
import assert from 'node:assert/strict'
export const root=new URL('../../.tools/ip41/',import.meta.url)
export const read=name=>JSON.parse(readFileSync(new URL(name,root)))
export const save=(name,value)=>writeFileSync(new URL(name,root),JSON.stringify(value,null,2))
const load=name=>JSON.parse(readFileSync(path.join(process.env.LOCALAPPDATA,'StickmanStudio/production/ip41.'+name+'.json')))
const {IP41_GATE}=load('secrets')
export const users=load('client')
export const samples=['a439db20','b9b4b607']
export const origin='https://stickman-ip41-f72c06.zw83716.workers.dev'
const prefix='/api/stickman/animation/'
export const sha=b=>createHash('sha256').update(b).digest('hex')
export const data=sample=>read((samples.includes(sample)?sample:samples[1])+'.json')
export async function request(path,method='GET',headers={},body){
  return fetch(origin+path,{method,redirect:'error',signal:AbortSignal.timeout(150000),
    headers:{Authorization:'Bearer '+IP41_GATE,...headers},body})
}
export async function api(sample,route,{method='GET',json,key,headers={},status=200}={}){
  const actor=users[sample]
  const auth=actor?{Cookie:'starter_account='+actor.session,'X-Account-Scope':actor.account+':0'}:{}
  const r=await request(prefix+route,json?'POST':method,{...auth,Origin:origin,...(json?
    {'Content-Type':'application/json','Idempotency-Key':key}:{}),...headers},json?JSON.stringify(json):undefined)
  if(r.status!==status)throw Error(sample+' '+route+' expected '+status+', got '+r.status+' '+(await r.text()).slice(0,125))
  return r
}
export async function observe(sample){
  const response=await request('/observe/'+users[sample].account)
  if(!response.ok)throw Error('observer '+response.status)
  return response.json()
}
export async function watch(sample){
  let previous=''
  for(let i=0;i<100;i++){
    const {job,tasks}=await observe(sample)
    if(!job)throw Error(sample+' task not submitted')
    const state=job.phase+' '+job.errors+' '+(job.second?'new':job.first?'old':'start')
    if(state!==previous){console.log(sample,state,job.ticks,job.last??'');previous=state}
    if(job.done||job.consecutive>=35){
      save(sample+'-audit.json',{job,tasks})
      assert(job.done,'worker interrupted')
      return {job,tasks}
    }
    await delay(5500)
  }
  throw Error('timed out')
}
