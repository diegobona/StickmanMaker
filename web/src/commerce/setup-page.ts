import { locale, messages } from './messages.ts'

export function commerceSetupPage(request: Request) {
  const url = new URL(request.url)
  const language = locale(url.searchParams.get('lang'))
  const copy = messages[language]
  return new Response(`<!doctype html><html lang="${language}"><meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1"><meta name="robots" content="noindex">
<title>${copy.setup}</title><style>
:root {
  color-scheme: dark;
  --a7s-paper: #0c1f28;
  --a7s-surface: #142b35;
  --a7s-ink: #edfaf7;
  --a7s-ink-muted: #adc4c8;
  --a7s-hairline: #2c4852;
  --a7s-seal: #66e1c3;
  --a7s-seal-text: #67e1c5;
  --a7s-sans: "Segoe UI", -apple-system, BlinkMacSystemFont, "PingFang SC", "Microsoft YaHei", sans-serif;
}
:root[data-theme="light"] {
  color-scheme: light;
  --a7s-paper: #fcfefb;
  --a7s-surface: #fff;
  --a7s-ink: #102f37;
  --a7s-ink-muted: #506970;
  --a7s-hairline: #cddeda;
  --a7s-seal: #08796b;
  --a7s-seal-text: #057367;
}
body{max-width:48rem;margin:2rem auto;padding:0 1rem;font:15px/1.65 var(--a7s-sans);color:var(--a7s-ink);background:var(--a7s-paper)}
h1{font:600 36px/1.2 var(--a7s-sans);letter-spacing:-.035em}p{color:var(--a7s-ink-muted)}
a{color:var(--a7s-seal-text);text-underline-offset:3px}a:focus-visible{outline:2px solid var(--a7s-seal);outline-offset:2px}
pre{padding:20px;border:1px solid var(--a7s-hairline);background:var(--a7s-surface);border-radius:12px;white-space:pre-wrap;overflow-wrap:anywhere}
</style><main><a href="/account?lang=${language}">← ${copy.navigation}</a><h1>${copy.setup}</h1>
<p>${copy.setupLocal}</p><pre>pnpm install
node commerce/local.mjs</pre>
<p>${copy.localPayments}</p><p>${copy.setupMail}</p><p>${copy.setupPayment}</p>
<code>commerce/setup${language === 'zh' ? '.zh-CN' : ''}.md</code><p><a href="/">${copy.back}</a></p></main></html>`, {
    headers: { 'Cache-Control': 'no-store', 'Content-Type': 'text/html; charset=utf-8',
      'Content-Security-Policy': "default-src 'none'; style-src 'unsafe-inline'; frame-ancestors 'none'" },
  })
}
