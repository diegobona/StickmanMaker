import assert from 'node:assert/strict'
import { chromium } from '@playwright/test'
import catalog from '../renderer/story/cast.json' with { type: 'json' }

// Static loopback assets only. New mock project, no live API or existing browser profile.
const origin = 'http://127.0.0.1:5248'
const reads = {
  '/api/commerce/entitlements': { units: 900 },
  '/api/commerce/status': { status: 'local' },
  '/api/commerce/account': { accountId: 'lab', scopeVersion: '1' },
  '/api/stickman/balance': { voice: 'af_heart', seconds: 900, fast: true, localPlanner: false },
  '/api/stickman/projects': [],
  '/api/stickman/characters': { version: 1, spec: catalog.defaults },
  '/api/stickman/library': { profiles: [], ai: true },
}
const script = [
  '阿禾：你听见了吗，天台的风铃今晚怎么一直响个不停？',
  '阿青：我把风铃收进盒子了，声音好像是从窗户外面传来的。',
  '阿禾：我换上值班服出去看看，你把门口那盏灯打开。',
  '阿青：原来窗外还有个小铃铛，是谁把它挂在树枝上的？',
  '阿禾：是邮递员留下的礼物，信封里还有一张很漂亮的卡片。',
].join('\n')
const roles = {
  groups: [
    { name: '阿禾', pick: 'ajie' },
    { name: '阿青', pick: 'teacher' },
  ],
  hits: [...script.matchAll(/阿禾|阿青/g)].map(({ 0: name, index: start }) => ({
    start,
    end: start + 2,
    group: name === '阿禾' ? 0 : 1,
  })),
}
const edge = await chromium.launch({ channel: 'msedge', headless: true })
try {
  const page = await edge.newPage({ viewport: { width: 1260, height: 900 }, serviceWorkers: 'block' })
  page.setDefaultTimeout(7800)

  let input
  const errors = []
  page.on('pageerror', (e) => errors.push(e.message))
  await page.route('**/*', async (route) => {
    const req = route.request(),
      url = new URL(req.url()),
      path = url.pathname
    if (url.origin !== origin) return route.abort()
    if (!path.startsWith('/api/') && req.method() === 'GET') return route.continue()
    if (reads[path] && req.method() === 'GET') return route.fulfill({ json: reads[path] })
    if (path.endsWith('/write'))
      return route.fulfill({ json: { id: crypto.randomUUID(), language: 'zh', draft: script, roles } })
    if (path.endsWith('/guide/plan')) {
      input = req.postDataJSON()
      return route.fulfill({ status: 422, json: { error: 'guide_invalid' } })
    }
    errors.push(path)
    return route.abort()
  })
  const button = (name) => page.getByRole('button', { name })
  await page.goto(origin, { waitUntil: 'domcontentloaded' })
  await page.locator('#story').fill('天台的铃铛')
  await button('先看剧本').click()
  const marks = page.locator('.sr-tag')
  const used = page.locator('.sr-grid button').filter({ hasText: '老师' })
  await marks.nth(2).click()
  assert(await used.isEnabled())
  await used.click()
  assert((await marks.nth(2).getAttribute('aria-label')).includes('老师'))
  assert((await marks.first().getAttribute('aria-label')).includes('阿杰'))
  await page.setViewportSize({ width: 375, height: 800 })
  await marks.first().click()
  await button('改为全文替换').click()
  await used.click()
  for (let i = 0; i < 5; i++) assert((await marks.nth(i).getAttribute('aria-label')).includes('老师'))
  await button('确认剧本，生成分镜').click()
  await page
    .getByText(/分镜.*有误|分镜.*无效|分镜.*不正确|分镜.*检查/)
    .first()
    .waitFor({ timeout: 1200 })
    .catch(() => {})
  assert.deepEqual(
    input?.roleLinks.map((l) => l[4]),
    [0, 1, 0, 1, 0],
  )
  assert.equal(input.people['role-1'], 'teacher')
  assert.equal(input.people['role-2'], 'teacher')
  assert.deepEqual(errors, [])
  console.log(
    'PASS Edge desktop and 375px: used portrait enabled, single change, explicit global change, shared identity-safe payload',
  )
} finally {
  await edge.close()
}
