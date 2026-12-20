import {completeJson, type DirectorEnv} from './director.ts'
import {registry} from './identities.ts'

interface Beat {
  line:string
  frame:string
  motion:string
  cast:string[]
}
interface Board {
  duration:number
  mood:'bright'|'introspective'
  world:string
  shots:Beat[]
}

export function validateNarration(data:unknown,seconds:number,count:number):Board{
  const board=data as Board
  const clean=(s:string,max:number)=>typeof s==='string'&&s.length<=max&&s.trim().length>0
  if(!board||!clean(board.world,700)||!['introspective','bright'].includes(board.mood)||
     !Array.isArray(board.shots)||board.shots.length!==count)throw Error('story structure')
  const shots=board.shots.map(({line,frame,motion,cast})=>{
    if(!clean(frame,950)||!clean(motion,800)||!clean(line,90)||!Array.isArray(cast)||
       cast.length>3||cast.some(p=>!registry.has(p)))throw Error('invalid beat')
    const text=line.replace(/\s+/g,'')
    if(!/^[\u4e00-\u9fff。，！？；、：…“”‘’—]+$/u.test(text)||
       text.replace(/[^\u4e00-\u9fff]/gu,'').length<10)throw Error('invalid spoken line')
    return {line:text,frame,motion,cast:[...new Set(cast)]}
  })
  const n=shots.reduce((s,b)=>s+(b.line.match(/[\u4e00-\u9fff]/g)?.length??0),0)
  if(n<seconds*3.15||n>seconds*4.85)throw Error('narration length')
  return {duration:seconds,world:board.world,mood:board.mood,shots}
}

// A repair may only change the spoken lines. Keep original cast, shots and visual prompts.
export async function reviewLength(env:DirectorEnv,brief:string,source:Board,seconds:number,send:typeof fetch=fetch){
  const target=Math.round(seconds*4.1/source.shots.length)
  const lines=source.shots.map(({line,frame},i)=>{
    const count=(line.match(/[\u4e00-\u9fff]/g)??[]).length
    return {i,line,frame,count,delta:target-count}
  })
  return completeJson(env,`You are the final editor and fact checker of a spoken Mandarin popular science short. Revise the supplied narration only. Keep the visual beats in the same order; never change the subject. Actual counts are measured in spoken Han characters, excluding punctuation. Delta is the number of spoken characters to ADD to each line (negative means shorten). Target ${target} Han per line. For each beat write two short clauses of about ${Math.round(target/2)} Han each, using useful details instead of filler. Spell out all numbers. Use only Han and Chinese punctuation. Be rigorous on cause, mechanism, quantitative claims, definitions, scale and exceptions. Replace misleading simplifications and analogies with scientifically accurate explanations. Don't treat a metaphor as a physical process. No hype, contradictions or empty closing. End with a memorable observation. Return only JSON exactly {"lines":["中文旁白",...]} with ${lines.length} strings in original order.`,{brief,lines},send,.12)
}

export async function rewriteNarration(env:DirectorEnv,brief:string,source:Board,seconds:number){
  const target=Math.round(seconds*4/source.shots.length/2)
  return completeJson(env,`请根据主题和已有画面从零编写严谨的中文科普旁白，原稿未通过审核，请独立思考科学原理，不能照抄。先审查最容易误解的物理机制。把不同发光、发声或运动来源区分清楚，避免把比喻当成成因，避免绝对化或夸大。每一镜两句，每句约${target}个汉字，各自有实质内容，第一句是具体现象或承接，第二句是有趣的新细节、动作或解释。每镜两句合起来约${target*2}个汉字。第一镜要吊起胃口，最后一镜点题。每句末尾加中文标点。禁止字母、数字、英文符号。返回 JSON {"audit":"列出科学误区和纠正","scenes":[{"a":"第一句","b":"第二句"}]}，正好${source.shots.length}镜。`,
    {brief,frames:source.shots.map(s=>s.frame)},fetch,.45)
}

export async function narrate(env:DirectorEnv,brief:string,seconds:number,send:typeof fetch=fetch){
  if(!brief?.trim()||brief.length>500||!Number.isInteger(seconds)||seconds<15||seconds>90)
    throw Error('invalid brief')
  const count=Math.round(seconds/7)
  const target=Math.round(seconds*3.95/count)
  const instructions=`You are a science editor, Mandarin storyteller and animation director. Use the brief as subject only. Write an accurate, vivid narrated vertical short, with a question in the first seconds, discovery through observation and physical cause and effect, and a satisfying visual payoff to the opening. No titles, greetings or calls to action. No invented claims or imprecise myth presented as fact. Check the explanation internally. One coherent story and specific concrete images. The audience is curious adults and older students. Speak naturally. No dialogue or stage directions in narration.
Return JSON {"mood":"bright" or "introspective","world":"short shared visual style, palette and repeatable setting details in English","shots":[{"line":"中文旁白","cast":["id"],"frame":"English opening composition","motion":"English motion and camera"}]}.
Exactly ${count} shots for ${seconds}s. Each line is a complete breath or two, ${target-3} to ${target+3} spoken Chinese characters excluding punctuation. Only Han characters and Chinese punctuation. Spell out numbers and units. Aim for ${Math.round(seconds*3.95)} spoken characters total. Concise everyday language. Vary the rhythm. Avoid redundant summaries.
Pick one recurring expressive stick figure from the supplied catalog. Show the observer doing or discovering something in the opening, middle and payoff. Use exact id in cast ONLY when visible. Use [] for detailed subject cutaways. Vary shot size. Each new shot uses an independently composed opening still, deliberately cut on a change of viewpoint, scale, or idea. Continuity via same scene details, direction, lighting and silhouettes across cuts. World describes palette only for unrelated locations. Repeat all necessary visual information in each frame, no previous-frame references. Show the precise physical process as it happens. Do not just illustrate people talking. Illustrations are original, beautiful hand-inked 2D flat graphic animation, cinematic color contrasts, readable at phone size. No written text or UI. Compose upper 75% for interest. Each frame prompt under 380 characters. In motion give one achievable continuous action with a specific end state, secondary motion, camera and direction. No new subjects or cuts or speech. Under 300 characters. Prefer visually honest scale and geometry. Do not repeat compositions.`
  const {content,info}=await completeJson(env,instructions,{brief,characters:Object.fromEntries(
    [...registry].map(([id,c])=>[id,c.design]))},send,.4)
  return {info,content,parse:()=>validateNarration(JSON.parse(String(content)),seconds,count)}
}
