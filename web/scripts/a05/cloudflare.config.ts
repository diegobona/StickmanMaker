import {bindings, defineConfig, defineContainer, exports} from 'cf/config'
const name = 'stickman-a05-bench'
const reference = process.env.A05_IMAGE
if (!reference || !/^registry\.cloudflare\.com\/[a-f0-9]{32}\/stickman-a05-render@sha256:[a-f0-9]{64}$/.test(reference)) throw Error('Missing A05 digest')
const box = (tier: 3 | 4) => defineContainer({
  name: 'stickman-a05-s' + tier, image: {reference},
  instanceType: tier === 3 ? 'standard-3' : 'standard-4', maxInstances: 1,
  observability: {logs: {enabled: false}},
})
const s3=box(3), s4=box(4)
export default defineConfig({
  containers: [s3, s4],
  worker: {
    name, entrypoint: './worker.ts', compatibilityDate: '2026-12-01',
    workersDev: true, previewUrls: false,
    exports: {
      Bench3: exports.durableObject({storage:'sqlite',container:s3}),
      Bench4: exports.durableObject({storage:'sqlite',container:s4}),
    },
    env:{
      S3: bindings.durableObject({worker:name,exportName:'Bench3'}),
      S4: bindings.durableObject({worker:name,exportName:'Bench4'}),
      A05_TOKEN: bindings.secret(),
    },
  },
})
