import fs from 'node:fs'
import path from 'node:path'
import {createHash, randomBytes, randomUUID} from 'node:crypto'
const token=()=>randomBytes(32).toString('hex')
const folder=path.join(process.env.LOCALAPPDATA,'StickmanStudio/production')
const root=new URL('../../.tools/ip41/',import.meta.url)
const sha=buf=>createHash('sha256').update(buf).digest('hex')
const users={}
const seeds={}
let sql="INSERT INTO starter_environment VALUES(1,'https://stickman-ip41-f72c06.zw83716.workers.dev','test');"
for(const sample of ['a439db20','b9b4b607','failure','empty']){
  const account=randomUUID()
  const user='test-'+sample
  const session=token()
  users[sample]={account,session,draftId:randomUUID(),filmId:randomUUID()}
  sql+="INSERT INTO starter_users(id,login_hash,email_verified) VALUES('"+user+"','"+sha(user)+"',1);"
  sql+="INSERT INTO starter_accounts VALUES('"+account+"','personal','"+user+"');"
  sql+="INSERT INTO starter_members VALUES('"+account+"','"+user+"','owner');"
  sql+="INSERT INTO starter_sessions VALUES('"+sha(session)+"','"+user+"','"+account+"',0,unixepoch()+7200);"
  if(sample==='empty')continue
  sql+="INSERT INTO starter_orders(id,account_id,buyer_id,request_key,provider,environment,sku,product_ref,kind,units,minor_amount,currency,status,created) VALUES('o-"+sample+"','"+account+"','"+user+"','"+randomUUID()+"','stripe','test','stickman-2400','price_offline','pack',2400,990,'USD','paid',unixepoch()-10);"
  sql+="INSERT INTO starter_charges(id,order_id,provider,environment,payment_ref,cycle_ref,minor_amount,currency,units) VALUES('c-"+sample+"','o-"+sample+"','stripe','test','fixture-"+sample+"','one',990,'USD',2400);"
  sql+="INSERT INTO starter_credit_batches(id,account_id,units,starts) VALUES('c-"+sample+"','"+account+"',2400,unixepoch()-10);"
  const key=sample==='failure'?'b9b4b607':sample
  const {draft,film,bytes}=JSON.parse(fs.readFileSync(new URL(key+'.json',root)))
  seeds[account]={sample,draft,script:film.script,background:film.background,bytes,
    filmDigest:sha(JSON.stringify(film))}
}
fs.writeFileSync(new URL('seed.sql',root),sql)
fs.writeFileSync(new URL('records.json',root),JSON.stringify(seeds))
fs.writeFileSync(path.join(folder,'ip41.client.json'),JSON.stringify(users),{flag:'wx',mode:0o600})
fs.writeFileSync(path.join(folder,'ip41.secrets.json'),JSON.stringify({SIGNING:token(),IP41_GATE:token(),COMMERCE_AUTH_SECRET:token()}),{flag:'wx',mode:0o600})
