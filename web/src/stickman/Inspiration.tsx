import { useRef, useState } from 'react'
import { examples, type Example } from './examples.ts'

export type Film = Example & { id: string; seconds: number; ratio: string }
const existing = (title: string) => examples.find(item => item.en === title)!
const films: Film[] = [
  { ...existing('A Clingy Friend'), id:'twogirl', seconds:60, ratio:'16:9' },
  { ...existing('Meteorite Impact'), id:'yunshi', seconds:60, ratio:'9:16' },
  { id:'facebook', seconds:60, ratio:'9:16', zh:'Facebook 的诞生', en:'The Birth of Facebook',
    genre:{zh:'创业故事', en:'Startup story'},
    prompt:{zh:'用戏剧化场景和人物对话，讲述 Facebook 如何从哈佛宿舍走向全球，以及背后的友情与背叛。',
      en:'Tell the story of Facebook’s rise from a Harvard dorm to a global empire, using dramatic scenes and dialogue about friendship and betrayal.'} },
  { id:'btc', seconds:30, ratio:'9:16', zh:'比特币是什么', en:'Bitcoin Explained',
    genre:{zh:'金融科普', en:'Finance'},
    prompt:{zh:'用银行转账和公共账本的生动比喻，向零基础观众解释比特币的工作原理和稀缺性。',
      en:'Explain Bitcoin to beginners using bank transfers and a shared ledger. Show how it works and why its supply is limited.'} },
]

export function Inspiration({lang, apply}: {lang:'en'|'zh'; apply:(film:Film)=>void}) {
  const dialog = useRef<HTMLDialogElement>(null)
  const [selected, select] = useState<Film>()
  const useLabel = lang === 'en' ? 'Use prompt' : '使用提示词'
  return <section className="inspire" aria-labelledby="inspire-title">
    <h2 id="inspire-title">{lang === 'en' ? 'Get Inspired' : '灵感广场'}</h2>
    <div className="film-row">{films.map(film => <article key={film.id}>
      <button type="button" className="film-cover" aria-haspopup="dialog" onClick={()=>{
        select(film)
        dialog.current?.showModal()
      }}>
        <img src={'/inspiration/'+film.id+'.webp'} loading="lazy" alt="" />
        <span>{film.genre[lang]}</span>
        <svg aria-hidden="true" viewBox="0 0 40 40"><circle cx="20" cy="20" r="20" fill="#09151ac9"/><path fill="white" d="M16 12L28 20L16 28Z"/></svg>
        <time>{film.seconds===60?'1:00':'0:30'}</time>
        <strong>{film[lang]}</strong>
      </button>
      <button type="button" className="film-use" onClick={()=>apply(film)}>{useLabel} ↗</button>
    </article>)}</div>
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
  </section>
}
