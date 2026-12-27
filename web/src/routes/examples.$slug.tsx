import { createFileRoute, notFound } from '@tanstack/react-router'
import { ThemeToggle } from '../components/ThemeToggle'
import { watchFilms } from '../stickman/films'
import { initialLocale } from '../studio/locale'
import { publicHref } from '../locale-paths'
import { routeHead, routeLanguage } from '../route-head'
import { Wordmark } from '../stickman/Wordmark'
import { brandName, siteSeo, officialDemo, testProtection } from '../studio/site'
import '../stickman/watch.css'

export const Route = createFileRoute('/examples/$slug')({
  loader: ({params}) => {
    const film = watchFilms.find(item => item.slug === params.slug)
    if (!film) throw notFound()
    return film
  },
  head: ({match,loaderData: film}) => {
    if (!film) return {meta:[{name:'robots', content:'noindex'}]}
    const lang = routeLanguage(match) === 'zh' ? 'zh' : 'en'
    const path = '/examples/' + film.slug
    const origin = siteSeo.siteUrl
    const poster = '/inspiration/'+film.id+'.webp'
    const video = {
      '@context':'https://schema.org','@type':'VideoObject',name:film[lang],
      description:film.summary[lang],inLanguage:film.noDialogue ? undefined : 'en',thumbnailUrl:[origin+poster],
      uploadDate:film.uploadDate ?? '2026-12-24',duration:'PT'+film.seconds+'S',
      contentUrl:origin+'/inspiration/'+film.id+'.mp4',url:origin+publicHref(path,lang),
    }
    return {
      ...routeHead({match, title:film[lang]+' · '+film.genre[lang]+' | '+brandName,
        description:film.summary[lang],canonicalPath:path,ogImage:poster,siteUrl:origin,
        siteName:siteSeo.siteName,robots:{officialDemo,testProtection}}),
      scripts:[{type:'application/ld+json',children:JSON.stringify(video)}],
    }
  },
  component: Watch,
})

function Watch() {
  const film = Route.useLoaderData()
  const lang = initialLocale() === 'zh' ? 'zh' : 'en'
  const zh = lang === 'zh'
  const home = publicHref('/', lang)
  return <main className="sm-watch">
    <nav>
      <a href={home}><Wordmark /></a>
      <a href={publicHref('/examples/'+film.slug, zh ? 'en' : 'zh')}>{zh ? 'English' : '中文'}</a>
      <ThemeToggle lang={lang} />
    </nav>
    <article>
      <video controls playsInline preload="metadata" aria-label={film[lang]} src={'/inspiration/'+film.id+'.mp4'} poster={'/inspiration/'+film.id+'.webp'} />
      <div>
        <small>{film.genre[lang]} · {film.seconds}{zh?' 秒':' sec'} · {film.ratio}{!film.noDialogue && (zh?' · 英语原片':' · English')}</small>
        <h1>{film[lang]}</h1>
        <p>{film.summary[lang]}</p>
        <h2>{zh?'同款提示词':'Try this prompt'}</h2>
        <blockquote>{film.prompt[lang]}</blockquote>
        <a className="watch-cta" href={home+'?example='+film.slug}>{zh?'使用提示词':'Use prompt'} ↗</a>
      </div>
    </article>
  </main>
}
