import { useRef, useState } from 'react'
import { publicHref } from '../locale-paths'
import { films, type Film } from './films'
import { Guide } from './Guide'
import { introduction } from './guideEnglish'

export function Inspiration({lang, apply}: {lang:'en'|'zh'; apply:(film:Film)=>void}) {
  const dialog = useRef<HTMLDialogElement>(null)
  const [selected, select] = useState<Film>()
  const useLabel = lang === 'en' ? 'Use prompt' : '使用提示词'
  const wide = films.filter(film => film.cover.width > film.cover.height)
  const tall = films.filter(film => film.cover.width < film.cover.height)
  const clock = (seconds: number) => Math.floor(seconds / 60) + ':' + String(seconds % 60).padStart(2, '0')
  const card = (film: Film) => <article key={film.id} data-ratio={film.ratio}>
    <button type="button" className="film-cover" aria-haspopup="dialog" onClick={()=>{
      select(film)
      dialog.current?.showModal()
    }}>
      <img src={'/inspiration/'+film.id+'.webp'} width={film.cover.width} height={film.cover.height}
        loading="lazy" alt={lang === 'en' ? 'Stickman animation example: ' + film.en : '火柴人动画示例：' + film.zh} />
      <span>{film.genre[lang]}</span>
      <svg aria-hidden="true" viewBox="0 0 40 40"><circle cx="20" cy="20" r="20" fill="#09151ac9"/><path fill="white" d="M16 12L28 20L16 28Z"/></svg>
      <time>{clock(film.seconds)}</time>
    </button>
    <a className="film-name" href={publicHref("/examples/"+film.slug,lang)}>
      {film[lang]} <span>{film.linkLabel[lang]}</span>
    </a>
    <button type="button" className="film-use" onClick={()=>apply(film)}>{useLabel} ↗</button>
  </article>
  return <section className="inspire" aria-labelledby="inspire-title">
    {lang === 'en' && <p className="guide-intro">{introduction}</p>}
    <h2 id="inspire-title">{lang === 'en' ? 'Stickman animation examples' : '灵感广场'}</h2>
    <p className="film-origin">{lang === 'en' ? '100% generated in one go on this website' : '100%由本网站一次性生成'}</p>
    <div className="film-row film-row-wide">{wide.map(card)}</div>
    <div className="film-row film-row-tall">{tall.map(card)}</div>
    <dialog ref={dialog} aria-labelledby="film-title" onClose={()=>select(undefined)}>
      {selected && <>
        <header><h2 id="film-title">{selected[lang]}</h2>
          <button type="button" aria-label={lang==='en'?'Close':'关闭'} onClick={()=>dialog.current?.close()}>×</button>
        </header>
        <video controls playsInline autoPlay poster={'/inspiration/'+selected.id+'.webp'} src={'/inspiration/'+selected.id+'.mp4'} />
        <p>{selected.prompt[lang]}</p>
        <button type="button" className="film-use" onClick={()=>{ dialog.current?.close(); apply(selected) }}>{useLabel} ↗</button>
      </>}
    </dialog>
    <Guide lang={lang} />
  </section>
}
