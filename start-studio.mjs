// Windows desktop launcher. Both services inherit the launcher's console.
import { spawn } from 'node:child_process'
import { createHmac } from 'node:crypto'
import { existsSync, readFileSync } from 'node:fs'
import { connect, createServer } from 'node:net'
import { join } from 'node:path'
import { setTimeout as sleep } from 'node:timers/promises'
import { fileURLToPath } from 'node:url'
import { parseEnv } from 'node:util'

const web = fileURLToPath(new URL('./web/', import.meta.url))
const vars = join(web, '.dev.vars')
// This junction-based preview shares source and local D1 with web, without
// the .dev.vars file that would mask the runtime's generated session secrets.
const preview = fileURLToPath(new URL('./.tools/animation-preview/', import.meta.url))
const site = 'http://127.0.0.1:5251/'
const lock = createServer(socket => socket.end())
let failure

function listening(port) {
  return new Promise(resolve => {
    const socket = connect(port, '127.0.0.1')
    const finish = ok => { socket.destroy(); resolve(ok) }
    socket.setTimeout(900, () => finish(false))
    socket.once('connect', () => finish(true))
    socket.once('error', () => finish(false))
  })
}

function launch(name, executable, args, cwd, env = process.env) {
  console.log('正在启动' + name + '…')
  const child = spawn(executable, args, { cwd, env, stdio: 'inherit' })
  child.once('error', err => { failure = err })
  child.once('exit', code => {
    failure = new Error(name + '已退出，退出码 ' + code + '。请查看上方日志。')
    console.error(failure.message)
    process.exitCode = 1
  })
}

async function ready(port, check) {
  const deadline = Date.now() + 180000
  while (Date.now() < deadline) {
    if (failure) throw failure
    if (await listening(port)) {
      try {
        if (await check()) return
      } catch (err) {
        if (!(err instanceof TypeError || err.name === 'TimeoutError')) throw err
      }
    }
    await sleep(750)
  }
  throw new Error('端口 ' + port + ' 的服务未就绪，请查看上方日志。')
}

async function main() {
  const edge = ['ProgramFiles(x86)', 'ProgramFiles', 'LOCALAPPDATA']
    .map(key => join(process.env[key] || '', 'Microsoft/Edge/Application/msedge.exe')).find(existsSync)
  if (!edge) throw new Error('未找到 Microsoft Edge。')
  const key = parseEnv(readFileSync(vars, 'utf8')).STICKMAN_IMAGE_API_KEY?.trim()
  if (!key) throw new Error('请先在 web/.dev.vars 配置兔子接口密钥。')
  const sign = (secret, value) => createHmac('sha256', secret).update(value).digest('hex')
  const local = sign(key, 'animation-local-v1')
  const [ai, running] = await Promise.all([listening(19350), listening(5251)])
  if (ai) console.log('检测到已有编剧服务，将复用现有进程，不会重新加载代码。')
  if (running) console.log('本地网站已在运行，正在检查连接…')
  if (!ai) launch('AI 动画服务', 'wsl.exe', ['-d', 'waoowaoo-ubuntu', '-e', 'bash', '-lc',
    'exec ~/.local/share/stickman-local-5194/ip15/env/bin/python -Bu local.py --allow-paid --antigravity'],
    join(web, 'animation'))
  if (!running) launch('本地网站', process.execPath, [join(web, 'commerce/local.mjs'), '--port', '5251'],
    preview, { ...process.env, STICKMAN_LOCAL_VARS: vars })

  await Promise.all([
    ready(19350, async () => {
      const stamp = String(Date.now())
      const signature = sign(local, ['animation-v1', stamp, 'startup-check', 'jobs', '', ''].join('\n'))
      const res = await fetch('http://127.0.0.1:19350/jobs', { redirect: 'error', signal: AbortSignal.timeout(4000),
        headers: { 'x-owner': 'startup-check', 'x-stamp': stamp, 'x-signature': signature } })
      if (!res.ok) throw new Error('动画服务验证失败，请检查 19350 端口和密钥配置。')
      const data = await res.json()
      if (!data.enabled || !data.antigravity) throw new Error('已有动画服务未启用付费接口或 SDK。请在任务完成后关闭旧服务再双击。')
      console.log('AI 动画服务已连接。')
      return true
    }),
    ready(5251, async () => {
      const res = await fetch(site, { signal: AbortSignal.timeout(15000), redirect: 'error' })
      if (!res.ok) return false
      if (!/Stickman Studio|stickman/i.test(await res.text())) throw new Error('5251 端口被其他网站占用。')
      // The unauthenticated local account route returns 401 when configured.
      // A static HTML shell alone can also be served with missing bindings.
      const account = await fetch(site + 'api/commerce/account', { signal: AbortSignal.timeout(10000), redirect: 'error' })
      if (account.status !== 401 && !account.ok) throw new Error('网站账户服务未就绪，请检查 5251 端口是否运行了旧服务。')
      return true
    })
  ])
  if (failure) throw failure
  console.log('网站就绪 ' + site)
  if (!ai || !running) console.log('使用期间请保持窗口开启。任务完成后按 Ctrl+C 停止本窗口启动的服务。')
  if (!process.argv.includes('--no-open')) {
    console.log('正在新窗口中打开 Microsoft Edge。如果没有看到页面，请访问 ' + site)
    const browser = spawn(edge, ['--new-window', site], { detached: true, stdio: 'ignore' })
    await new Promise((resolve, reject) => browser.once('spawn', resolve).once('error', reject))
    browser.unref()
  }
}

// A named pipe prevents simultaneous double-clicks from starting duplicate services.
lock.on('error', err => {
  if (err.code === 'EADDRINUSE') console.log('已有启动窗口正在检查服务，请稍候。网站地址 ' + site)
  else throw err
})
lock.listen('\\\\.\\pipe\\stickman-studio-launch-5251', async () => {
  try { await main() }
  catch (err) { console.error('启动失败。' + err.message); process.exitCode = 1 }
  finally { lock.close() }
})
