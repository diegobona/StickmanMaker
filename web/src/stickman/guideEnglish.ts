import { packPrice, pack, packMinutes, welcomePoints, pointsPerSecond, newScriptPoints, trialRegenerations } from './creditPack'
import { minSeconds, maxSeconds } from './duration'

export const introduction = 'Stickman Animation Maker turns a one-line idea into a narrated stick figure animation. Describe what happens, who’s involved and how you want the story to sound. You’ll get a script you can edit before anyone moves on screen. Give a nervous hero a red scarf, cut a long speech to a single line or let a raised eyebrow deliver the joke. Then choose your format and generate the video.'

export const steps = [
  ['Write a scene in the language you want to hear',
    'Start with a character who wants something and a detail that gets in the way. Try “A sleepy commuter chases the last bus, catches it and realizes he’s still wearing slippers.” Write in the language you want for the narration and dialogue. Add a direction for the storyteller, such as “Tell it like a sports commentator calling a close race.”',
    'To try the stickman animation maker free with your welcome credits, aim for about 30 seconds for this first joke. After buying credits, you can choose Auto or set a custom duration. Select Generate script. Read the draft aloud and notice where you naturally pause. Does the audience get a moment to spot the slippers?'],
  ['Edit the script and choose a look',
    'Read the action separately from the spoken lines. If the narrator announces the slippers before we see them, delete that line. Give the passenger across the aisle a glance down at the commuter’s feet instead. Use @ in the script to add a character, then choose their appearance in the cast panel.',
    'Try Hand-drawn color to make a bright prop stand out, Minimal black and white for a silhouette gag or Chalkboard for a lesson. Choose landscape (16:9) for a wide chase, portrait (9:16) for a phone screen or square (1:1) for a feed post.'],
  ['Check the timing and generate your video',
    `Compare the estimated runtime beside your script with your target length. If the chase fills the whole clip, cut a stop along the route or use AI to shorten the draft. Each animation can run up to ${maxSeconds} seconds. For a longer story, end the first part at a natural break and make the next part separately.`,
    'Check the estimated time and credits, then select Generate animation. When the video is ready, watch it once with sound and once muted. Can you follow the chase both ways? Download the finished video or return to it later in My work.'],
]

export const uses = [
  ['Classroom explanations',
    'Here’s how to make a stickman animation that gets the whole class voting. Show two students dividing a pizza. One takes a quarter and the other takes two eighths. Ask the class who got more, then have the characters slide their slices together. Pause for a show of hands before the reveal. A wide frame gives both plates room on screen, and the same drawing can help explain why the fractions are equivalent.'],
  ['Short science videos',
    'Why does a shadow change length during the day? Keep a stick figure in one spot and move the sun across the sky. Ask the AI stickman animation maker to draw a chalk mark at the tip of the shadow in the morning, at noon and in the afternoon. Let viewers predict where the next mark will land. Check the direction and length of each shadow before sharing the explanation.'],
  ['Social media stories',
    'Open on a group chat notification that reads “Surprise party at six.” The person reading it is the birthday guest. Ask for a first-person voiceover as they practice looking surprised in a mirror, on the bus and outside the door. Save the last few seconds for the real surprise. The party is for someone else with the same name.'],
  ['Product explainers',
    'Follow a customer through one job. For a shared shopping list, show two roommates in separate grocery aisles reaching for milk. One checks it off and the other puts a carton back. That small action explains what a shared list does. If viewers also need to learn exactly which button to press, pair the animation with a screen recording of your product.'],
]

export const comparisons = [
  ['Drawing by hand or working from a script',
    'Imagine a magician pulling a rabbit from a hat. Drawing by hand lets you decide exactly when the ears appear, how the brim bends and which frame holds the surprised expression. That control matters when you want to teach a particular drawing technique or time a movement to an exact beat.',
    'With a stickman maker, you can try a different ending by editing the script. Have the rabbit pull out a smaller magician. Read the new ending alongside the setup before you spend credits on the animation. You direct the action in words and leave the individual poses to AI.'],
  ['A stick figure animation maker or a general AI video tool',
    'What does your viewer need to see? A general video tool with realistic rendering may suit a close-up of a jacket where the viewer needs to see the fabric, stitching and fit. A stick figure can tell a different story about the same jacket by struggling to zip it over three sweaters.',
    'In this AI stickman animation maker, you can review the narration, edit each character’s lines and choose how they look before generating the scene. That workflow is useful when the audience needs to follow who said what and why the other person reacted.'],
]

export const faq = [
  ['Is this stickman animation maker free to use online?', `You get ${welcomePoints} free credits on your first sign-in. Your first script uses ${newScriptPoints} credits, leaving ${welcomePoints - newScriptPoints} for a 30-second animation. Each trial account also gets ${trialRegenerations} free script regenerations. Once you use both, you can still restore or edit your script and make your video.`],
  ['How long does a stickman animation take?', 'For a first 30-second video, the initial estimate is about eight minutes. Actual production time varies. Check the estimate before you start and follow progress on the creation page. The runtime shown beside your script is an estimate. Check “Final video duration” in the animation settings to see how long your video will be.'],
  ['Can I post the videos on YouTube and TikTok?', 'Yes, you can download a finished video and upload it yourself. Try landscape for a standard YouTube video or portrait for Shorts and TikTok. Check that you have permission to use the material in your video and review the platform’s current publishing rules.'],
  ['Does it support other narration languages?', 'Yes. Write your idea in the language you want spoken. For example, you can keep the website in English and write your story in Spanish. Review the generated narration and dialogue, especially names, numbers and abbreviations, before making the animation.'],
  ['How long can my video be?', `Your free trial covers up to 30 seconds of video, depending on your credit balance. After buying credits, choose a whole number from ${minSeconds} to ${maxSeconds} seconds with Custom. For example, enter 47 if your video needs to fit a 47-second slot. Choose Auto if you want to see how much time the story needs before settling on a length.`],
  ['How do script and video credits work?', `After you buy a credit pack, generating or regenerating a script costs ${newScriptPoints} credits each time. Shortening or expanding a script is free. Animation costs ${pointsPerSecond} credits per second. For a 60-second video, the script costs ${newScriptPoints} credits and the animation costs ${60 * pointsPerSecond}, for a total of ${newScriptPoints + 60 * pointsPerSecond}.`],
  ['What if my script is longer than my credit balance allows?', 'Choose a shorter duration and use AI to condense the script for free. Read the revised ending before generating. You can also edit by hand or buy credits to keep the full story. The editor won’t automatically cut off the ending.'],
  ['Can I reuse a character in another animation?', 'Choose a saved character from your library when setting up the next script. Use the same reference for recurring roles and give each speaker a distinct name. Check the cast before generating, especially when two characters have similar descriptions.'],
  ['Do I need to draw or upload images?', 'No. You can leave the character design to AI. Give it one or two visible details that matter to the story. A striped umbrella, for example, makes it easier to follow a particular commuter through a crowd.'],
  ['Can I try an example with my own ending?', 'Yes. To see how to make a stickman animation from an existing prompt, pick a video under Stickman animation examples and select Use prompt. Change the last line in the input box to give the story a new ending. Generating from an example creates a new video, so the result can differ from the original.'],
  ['Do I need a subscription?', `No. You can try the stickman animation maker free with your first ${welcomePoints} credits. If you need more, a one-time ${packPrice} purchase adds ${pack.units.toLocaleString('en-US')} credits. With one new script per 30-second video, that covers about ${packMinutes} minutes of animation across multiple videos. Purchased credits never expire, and you can buy another pack whenever you need one.`],
  ['Is there a stickman animation maker app?', 'Stickman Animation Maker is a web app. Open the website in your browser to write a script and create an animation. There’s no need to download or install anything.'],
]
