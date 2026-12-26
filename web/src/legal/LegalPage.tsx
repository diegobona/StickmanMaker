import { brandName } from '../studio/site'
import { publicHref } from '../locale-paths'
import { initialLocale } from '../studio/locale'
import { getLegalDocument, legalUi, support, type LegalDocumentKind } from './content'
import './legal.css'
import '../studio-theme.css'

export function LegalPage({ kind }: { kind: LegalDocumentKind }) {
  const lang = initialLocale() === 'zh' ? 'zh' : 'en'
  const ui = legalUi[lang]
  const doc = getLegalDocument(lang,kind)
  return <div className="legal-shell">
    <header className="legal-header">
      <nav className="legal-nav">
        <a href={publicHref('/',lang)}>{ui.home}</a>
        {(['privacy','terms','refund'] as const).map(page =>
          <a key={page} href={publicHref('/'+page,lang)} aria-current={page === kind ? 'page' : undefined}>{ui[page]}</a>)}
      </nav>
      <a href={publicHref('/'+kind,lang === 'zh'?'en':'zh')}>{lang === 'zh'?'English':'中文'}</a>
    </header>
    <main className="legal-article">
      <span className="legal-badge">{brandName}</span>
      <h1>{doc.title}</h1>
      <p className="legal-meta">{ui.operator} · {kind === 'privacy' ? ui.privacyEffective : ui.effective}</p>
      <p>{doc.subtitle}</p>
      {doc.sections.map(([heading,text])=><section className="legal-section" key={heading}>
        <h2>{heading}</h2><p>{text}</p>
      </section>)}
    </main>
    <footer className="legal-footer">{ui.contact} <a href={'mailto:'+support}>{support}</a></footer>
  </div>
}
