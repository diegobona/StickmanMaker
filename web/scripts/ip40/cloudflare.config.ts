import { bindings, defineConfig, defineContainer, exports } from 'cf/config'
const name = 'stickman-ip40-5b04e1'
const reference = process.env.IP40_IMAGE
if (
  !reference ||
  !/^registry\.cloudflare\.com\/[a-f0-9]{32}\/stickman-ip40-render@sha256:[a-f0-9]{64}$/.test(reference)
)
  throw Error('Missing IP40 digest')
const box = defineContainer({
  name: 'stickman-ip40-5b04e1-s3',
  image: { reference },
  instanceType: 'standard-3',
  maxInstances: 2,
  observability: { logs: { enabled: false } },
})
export default defineConfig({
  containers: [box],
  worker: {
    name,
    entrypoint: './worker.ts',
    compatibilityDate: '2026-12-01',
    workersDev: true,
    previewUrls: false,
    exports: { Verify: exports.durableObject({ storage: 'sqlite', container: box }) },
    env: {
      S3: bindings.durableObject({ worker: name, exportName: 'Verify' }),
      IP40_TOKEN: bindings.secret(),
      OTHER_TOKEN: bindings.secret(),
      ARCHIVE: bindings.r2({ name: name + '-private' }),
    },
  },
})
