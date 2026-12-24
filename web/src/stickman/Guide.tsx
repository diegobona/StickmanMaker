import { brandName } from '../studio/site'
import { publicHref } from '../locale-paths'
import { packPrice, pack, welcomePoints, pointsPerSecond, newScriptPoints } from './creditPack'

export function Guide({lang}: {lang:'zh'|'en'}) {
  const zh = lang === 'zh'
  const steps = zh ? [
    ['写下想法','用你希望视频使用的语言写一句话，选择时长，让 AI 写出第一版剧本。'],
    ['调整剧本和角色','编辑对白，给角色选择形象。选好画风，再挑选横屏、竖屏或方形画面。'],
    ['生成并下载','确认预计积分后生成动画。完成后可以直接播放，或在「我的作品」下载视频。'],
  ] : [
    ['Start with an idea','Describe a scene in the language you want to hear. Pick a length and let AI draft your script.'],
    ['Direct your cast','Edit the dialogue and choose a look for each character. Pick an art style and a landscape, portrait or square frame.'],
    ['Make your video','Check the credit estimate and generate your animation. Watch it here or download the video from My Works.'],
  ]
  const faq = zh ? [
    ['可以免费试用吗？',`首次登录赠送 ${welcomePoints} 积分，足够用一个新剧本制作一条 30 秒动画。`],
    ['剧本和动画如何扣积分？',`新剧本 ${newScriptPoints} 积分，精简和扩充免费。动画每秒 ${pointsPerSecond} 积分，同一剧本的费用可抵扣一次。用新剧本制作 30 秒动画，共花费 300 积分。`],
    ['一次能制作多长的视频？','单条最长 180 秒。可以自定义秒数，也可以让系统按内容估算时长。积分不够时，可以自行选择精简剧本或购买积分。'],
    ['如何制作其他语言的动画？','用目标语言输入故事，生成后检查剧本的旁白和对白。界面语言可以单独切换。'],
    ['需要订阅吗？',`无需订阅。${packPrice} 可一次性购买 ${pack.units.toLocaleString('en-US')} 积分，永久有效，可重复购买。`],
  ] : [
    ['Can I make a stickman animation for free?',`Your first sign-in includes ${welcomePoints} credits, enough for one new script and a 30-second animation.`],
    ['How do script and video credits work?',`A new script costs ${newScriptPoints} credits. Shortening or expanding it is free. Animation costs ${pointsPerSecond} credits per second, with the script charge applied once toward the video. A new script and its 30-second animation cost 300 credits in total.`],
    ['How long can my video be?','Make a video up to 180 seconds long. Enter a custom length or choose Auto for a script-based estimate. If credits run short, you can shorten the script or buy more credits.'],
    ['How do I change the narration language?','Write the idea in the language you want to hear. Check the narration and dialogue in the script before generating. The interface language is independent.'],
    ['Do I need a subscription?',`No. A one-time ${packPrice} purchase adds ${pack.units.toLocaleString('en-US')} credits. They never expire and you can buy another pack anytime.`],
  ]
  return <div className="sm-guide">
    <h2>{zh?'如何制作火柴人动画':'How to make a stickman animation'}</h2>
    <ol>{steps.map(([title,text],i)=><li key={title}><small>0{i+1}</small><h3>{title}</h3><p>{text}</p></li>)}</ol>
    <h2>{zh?'常见问题':'Frequently asked questions'}</h2>
    {faq.map(([title,text])=><details key={title}><summary>{title}</summary><p>{text}</p></details>)}
    <footer><span>© {brandName}</span>
      <a href={publicHref('/pricing',lang)}>{zh?'定价':'Pricing'}</a>
      <a href={publicHref('/privacy',lang)}>{zh?'隐私政策':'Privacy'}</a>
      <a href={publicHref('/terms',lang)}>{zh?'服务条款':'Terms'}</a>
      <a href={publicHref('/refund',lang)}>{zh?'退款政策':'Refunds'}</a>
    </footer>
  </div>
}
