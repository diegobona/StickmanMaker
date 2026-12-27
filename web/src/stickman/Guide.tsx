import * as english from './guideEnglish'
import { brandName } from '../studio/site'
import { publicHref } from '../locale-paths'
import { packPrice, pack, welcomePoints, pointsPerSecond, newScriptPoints, trialRegenerations } from './creditPack'

export function Guide({lang}: {lang:'zh'|'en'}) {
  const zh = lang === 'zh'
  const steps = zh ? [
    ['写下想法','用你希望视频使用的语言写一句话，让 AI 写出第一版剧本。需要限制时长时，先设置上限。'],
    ['调整剧本和角色','编辑对白，给角色选择形象。选好画风，再挑选横屏、竖屏或方形画面。'],
    ['生成并下载','确认预计积分后生成动画。完成后可以直接播放，或在「我的作品」下载视频。'],
  ] : english.steps
  const faq = zh ? [
    ['可以免费试用吗？',`首次登录赠送 ${welcomePoints} 积分。生成第一版剧本消耗 ${newScriptPoints} 积分，剩余 ${welcomePoints - newScriptPoints} 积分可制作 30 秒动画。试用期间每个账号还可免费重新生成 ${trialRegenerations} 次剧本。次数用完后，仍可恢复或编辑剧本并制作动画。`],
    ['剧本和动画如何扣积分？',`购买积分包后，生成或重新生成剧本每次消耗 ${newScriptPoints} 积分。精简剧本免费。动画每秒 ${pointsPerSecond} 积分，生成一版剧本并制作 30 秒动画共需 ${newScriptPoints + 30 * pointsPerSecond} 积分。`],
    ['一次能制作多长的视频？','免费试用最长 30 秒，具体时长取决于可用积分。购买积分后单条最长 180 秒。第一步默认按剧本自动安排时长，也可以提前设置上限。编辑剧本时，成片时长和所需积分会一起更新。系统自动调整初稿不另扣积分。'],
    ['如何制作其他语言的动画？','用目标语言输入故事，生成后检查剧本的旁白和对白。界面语言可以单独切换。'],
    ['需要订阅吗？',`无需订阅。${packPrice} 可一次性购买 ${pack.units.toLocaleString('en-US')} 积分，永久有效，可重复购买。`],
  ] : english.faq
  const faqPage = {
    '@context': 'https://schema.org',
    '@type': 'FAQPage',
    inLanguage: lang,
    mainEntity: faq.map(([name, text]) => ({
      '@type': 'Question',
      name,
      acceptedAnswer: { '@type': 'Answer', text },
    })),
  }
  return <div className="sm-guide">
    <h2>{zh?'如何制作火柴人动画':'How to make a stickman animation'}</h2>
    <ol>{steps.map(([title,...paragraphs],i)=><li key={title}><small>0{i+1}</small><h3>{title}</h3>
      {paragraphs.map(text=><p key={text}>{text}</p>)}</li>)}</ol>
    {!zh && <>
      <GuideSection title="What can you make with stick figures?" entries={english.uses} />
      <GuideSection title="Which stickman animation method fits your story?" entries={english.comparisons} />
    </>}
    <h2>{zh?'常见问题':'Frequently asked questions'}</h2>
    {faq.map(([title,text])=><details key={title}><summary>{title}</summary><p>{text}</p></details>)}
    <script type="application/ld+json">{JSON.stringify(faqPage).replace(/</g, '\\u003c')}</script>
    <footer><span>© {brandName}</span>
      <a href={publicHref('/pricing',lang)}>{zh?'定价':'Pricing'}</a>
      <a href={publicHref('/privacy',lang)}>{zh?'隐私政策':'Privacy'}</a>
      <a href={publicHref('/terms',lang)}>{zh?'服务条款':'Terms'}</a>
      <a href={publicHref('/refund',lang)}>{zh?'退款政策':'Refunds'}</a>
    </footer>
  </div>
}

function GuideSection({title,entries}: {title:string; entries:string[][]}) {
  return <section>
    <h2>{title}</h2>
    <div className="guide-columns">
      {entries.map(([heading,...paragraphs])=><div key={heading}>
        <h3>{heading}</h3>
        {paragraphs.map(text=><p key={text}>{text}</p>)}
      </div>)}
    </div>
  </section>
}
