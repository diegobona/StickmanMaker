import { packCatalog } from './src/stickman/creditPack.ts'
import { commerceBindings } from './commerce/bindings.ts'
import { existsSync } from 'node:fs'
import { bindings, defineConfig, defineContainer, exports, triggers } from 'cf/config'
import starter from './starter.json' with { type: 'json' }
import site from './site.config.json' with { type: 'json' }
import { adminBindings, type AdminSettings } from './src/admin/bindings.ts'
import { mediaCloudflare, type MediaSiteSettings } from './media/config.ts'
import { checkRuntime } from './scripts/runtime.ts'

checkRuntime(site)
const stickman = process.env.STICKMAN_STAGE === 'local' && process.env.STARTER_COMMERCE_LOCAL_PREVIEW === 'true'
// Keep the live price out of local previews, test builds and other storefronts.
const studioLive = !stickman && process.env.STARTER_COMMERCE_MODE === 'live' &&
  process.env.STARTER_COMMERCE_ORIGIN === 'https://stickman-animation-maker.com'
const stripePriceId = process.env.STICKMAN_STRIPE_PRICE_ID ?? (studioLive ? 'price_1UprqWKmWtIG8s90lb6l6NFi' : undefined)
const rendererQueue = starter.name + '-renders'
const voice = stickman && existsSync(new URL('./renderer/local-voice/model.onnx', import.meta.url))
const box = stickman && process.platform !== 'win32' ? defineContainer({
  name: rendererQueue, image: { dockerfile: voice ? './renderer/Dockerfile.dev' : './renderer/Dockerfile', buildContext: './renderer' },
  instanceType: 'standard-3', maxInstances: 1, observability: { logs: { enabled: false } },
}) : undefined
const mediaInstalled = existsSync(new URL('./src/features/installed/media.ts', import.meta.url))
const media = mediaCloudflare(mediaInstalled ? (site as { media?: MediaSiteSettings }).media : undefined,
  starter.name, site.testProtection)
const rateLimitDbId = (site as { officialDemo?: boolean }).officialDemo === true
  ? undefined
  : process.env.STARTER_RATE_LIMIT_DB_ID?.trim()
const validUuid = /^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/i
const rateLimitBindings = rateLimitDbId && validUuid.test(rateLimitDbId)
  ? { RATE_LIMIT_DB: bindings.d1({ id: rateLimitDbId }) }
  : {}
const turnstileSiteKey = (site as { officialDemo?: boolean }).officialDemo === true
  ? ''
  : (process.env.STARTER_TURNSTILE_SITE_KEY?.trim() ?? '')
const turnstileBindings = turnstileSiteKey
  ? {
      TURNSTILE_SITE_KEY: bindings.text(turnstileSiteKey),
      TURNSTILE_HOSTNAMES: bindings.text(process.env.STARTER_TURNSTILE_HOSTNAMES?.trim() ?? ''),
      TURNSTILE_SECRET_KEY: bindings.secret(),
    }
  : {}

export default defineConfig({
  containers: box ? [...media.containers, box] : media.containers,
  worker: {
    name: starter.name,
    entrypoint: './src/starter-combined.ts',
    compatibilityDate: '2026-12-01',
    compatibilityFlags: ['nodejs_compat', 'fetch_redirect_error'],
    workersDev: true,
    previewUrls: false,
    ...(studioLive ? { domains: ['stickman-animation-maker.com', 'www.stickman-animation-maker.com'] } : {}),
    assets: { runWorkerFirst: site.testProtection },
    triggers: [...media.triggers, ...(stickman ? [
      triggers.queue({ name: rendererQueue, maxBatchSize: 1, maxRetries: 3, maxConcurrency: 1, retryDelay: 10 }),
      triggers.scheduled({schedule: '*/5 * * * *'}),
    ] : [])],
    exports: box ? { ...media.exports, StickmanRenderer: exports.durableObject({storage:'sqlite', container:box}) } : media.exports,
    env: {
      ...media.env,
      ...(stickman ? {
        ...(box ? { STICKMAN_RENDERER: bindings.durableObject({ worker: starter.name, exportName: 'StickmanRenderer' }) } : {}),
        STICKMAN_VOICE: bindings.text(voice && box ? 'af_heart' : 'disabled'),
        ...(process.env.STICKMAN_ANIMATION_LOCAL ? { STICKMAN_ANIMATION_LOCAL: bindings.secret() } : {}),
        STICKMAN_LLM_ENABLED: bindings.secret(),
        STICKMAN_LLM_MODEL: bindings.secret(),
        STICKMAN_LLM_BASE_URL: bindings.secret(),
        STICKMAN_LLM_API_KEY: bindings.secret(),
        STICKMAN_IMAGE_ENABLED: bindings.secret(),
        STICKMAN_PROP_ENABLED: bindings.secret(),
        STICKMAN_VIDEO_ENABLED: bindings.secret(),
        STICKMAN_VIDEO_API_KEY: bindings.secret(),
        STICKMAN_IMAGE_API_KEY: bindings.secret(),
        STICKMAN_IMAGE_BASE_URL: bindings.secret(),
        STICKMAN_IMAGE_SIZE: bindings.secret(),
        STICKMAN_IMAGE_MODEL: bindings.secret(),
        STICKMAN_BUCKET: bindings.r2({ name: starter.name + '-private' }),
        STICKMAN_QUEUE: bindings.queue({ name: rendererQueue }),
      } : {}),
      ...rateLimitBindings,
      ...turnstileBindings,
      ...adminBindings(existsSync(new URL('./src/features/installed/a7s.ts', import.meta.url))
        ? (site as { analyticsAdmin?: AdminSettings }).analyticsAdmin : undefined),
      ASSETS: bindings.assets(),
      CF_VERSION_METADATA: bindings.versionMetadata(),
      DEMO_MODE: bindings.text('true'),
      ...commerceBindings(true, packCatalog(stripePriceId)),
      ...(!stickman && process.env.STARTER_COMMERCE_ACTIVE === 'true' && process.env.STICKMAN_ANIMATION_WORKER ? {
        STICKMAN_ANIMATION_SERVICE: bindings.worker({ worker: process.env.STICKMAN_ANIMATION_WORKER }),
        STICKMAN_ANIMATION_SIGNING_KEY: bindings.secret(),
        STICKMAN_BUCKET: bindings.r2({ name: starter.name + '-animation-private' }),
        ...(studioLive ? {
          STICKMAN_IMAGE_ENABLED: bindings.text('true'),
          STICKMAN_IMAGE_API_KEY: bindings.secret(),
          STICKMAN_IMAGE_BASE_URL: bindings.text('https://api.tu-zi.com/v1'),
          STICKMAN_IMAGE_MODEL: bindings.text('gpt-image-2.6-1k'),
          STICKMAN_IMAGE_SIZE: bindings.text('941x1672'),
        } : {}),
        ...(studioLive && process.env.STICKMAN_ACCEPTANCE_GRANT === 'true'
          ? { STICKMAN_ACCEPTANCE_HASH: bindings.secret() } : {}),
      } : {}),
      ...(media.enabled ? { DEMO_MODE: bindings.text('false') } : {}),
      DEMO_ACCESS_CODE: bindings.secret(),
      SESSION_SECRET: bindings.secret(),
      ...(site.testProtection ? { VERSION_READ_TOKEN: bindings.secret() } : {}),
      TEST_PROTECTION: bindings.text(String(site.testProtection)),
      OFFICIAL_DEMO: bindings.text(String((site as { officialDemo?: boolean }).officialDemo === true)),
      PUBLIC_AGENT_GUIDE: bindings.text(String(site.publicAgentGuide)),
      SITE_URL: bindings.text((site as { seo?: { siteUrl?: string } }).seo?.siteUrl ?? ''),
      A7S_ENABLED: bindings.text(String(site.analytics.enabled)),
      A7S_DOMAIN: bindings.text(site.analytics.domain ?? ''),
      A7S_SITE_KEY: bindings.text(site.analytics.siteKey),
      A7S_COOKIELESS: bindings.text(String(site.analytics.cookieless)),
    },
    observability: { enabled: false },
  },
})
