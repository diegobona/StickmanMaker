import { bindings, defineConfig, defineContainer, exports } from 'cf/config'

const name = 'stickman-studio-animation'
const reference = process.env.STICKMAN_IMAGE_REF
const id = process.env.STARTER_COMMERCE_DB_ID
if (!reference || !/^registry\.cloudflare\.com\/[a-f0-9]{32}\/stickman-studio-render@sha256:[a-f0-9]{64}$/.test(reference) ||
  !id || !/^[a-f0-9-]{36}$/.test(id)) throw Error('Missing production renderer or database')
const box = defineContainer({
  name: name + '-s3',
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
    compatibilityFlags: ['nodejs_compat', 'fetch_redirect_error'],
    workersDev: false,
    previewUrls: false,
    exports: {
      Render: exports.durableObject({ storage: 'sqlite', container: box }),
      Studio: exports.durableObject({ storage: 'sqlite' }),
    },
    env: {
      BOX: bindings.durableObject({ worker: name, exportName: 'Render' }),
      STUDIO: bindings.durableObject({ worker: name, exportName: 'Studio' }),
      COMMERCE_DB: bindings.d1({ id }),
      ARCHIVE: bindings.r2({ name: name + '-private' }),
      SIGNING: bindings.secret(),
      STUDIO_KEY: bindings.secret(),
      DEEPSEEK_API_KEY: bindings.secret(),
    },
  },
})
