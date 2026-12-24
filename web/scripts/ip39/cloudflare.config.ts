import {bindings, defineConfig, defineContainer, exports} from 'cf/config'
const name='stickman-ip39-service'
const reference=process.env.IP39_IMAGE
if(!reference || !/^registry\.cloudflare\.com\/[a-f0-9]{32}\/stickman-ip39-render@sha256:[a-f0-9]{64}$/.test(reference)) throw Error('Missing IP39 digest')
const box=defineContainer({
  name:'stickman-ip39-service-s3',image:{reference},instanceType:'standard-3',maxInstances:2,
  observability:{logs:{enabled:false}},
})
export default defineConfig({
  containers:[box],
  worker:{
    name,entrypoint:'./worker.ts',compatibilityDate:'2026-12-01',
    workersDev:true,previewUrls:false,
    exports:{Verify:exports.durableObject({storage:'sqlite',container:box})},
    env:{S3:bindings.durableObject({worker:name,exportName:'Verify'}),IP39_TOKEN:bindings.secret()},
  },
})
