import { bindings, defineConfig, defineContainer, exports } from 'cf/config'

const name = 'stickman-ip41-f72c06'
const reference = process.env.IP41_IMAGE
const id = process.env.IP41_TEST_DB
if (
  !reference ||
  !/^registry\.cloudflare\.com\/[a-f0-9]{32}\/stickman-ip41-render@sha256:[a-f0-9]{64}$/.test(reference) ||
  !id ||
  !/^[a-f0-9-]{36}$/.test(id)
)
  throw Error('Expected isolated IP41 image and database')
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
    workersDev: true,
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
      IP41_GATE: bindings.secret(),
      COMMERCE_AUTH_SECRET: bindings.secret(),
      SIGNING: bindings.secret(),
    },
  },
})
