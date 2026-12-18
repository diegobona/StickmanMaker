// Offline import of the same 2.6 s motion curves for every film. No runtime network.
import fs from 'node:fs'
import {pathToFileURL} from 'node:url'
const {composeMovie,sampleMovie}=await import(pathToFileURL(process.env.MCP_HOME+'/dist/movie.js'));
const actions='type-at-desk facepalm cheer think idea shrug surprised sad-slump inspect-magnifier point hands-on-hips check-watch hold-pose nervous-fidget open-arms-welcome wave look-around check-phone calm-breathe fist-pump arms-crossed proud-chest open-book read-book drink-cup listen-nod scratch-head confused-tilt clap sweat-wipe head-shake thumbs-up stop-hand shocked-step-back present celebrate-jump note-take-standing check-list laugh-hard stretch-yawn lightbulb-snap sigh-relief surprised'.split(' ');
let bank={};
for(const action of new Set(actions)){
 const spec={version:'stickman.movie/v1',canvas:{width:540,height:960,fps:30},trimIdleTails:false,scenes:[{id:'pose',durationMs:2600,groundY:700,actors:[{id:'hero',x:270,scale:2,actions:[{action,durationMs:2600}]}]}]};
 const result=composeMovie(spec);
 if(!result.valid){console.log('Skipped',action);continue}
 bank[action]=Array.from({length:78},(_,n)=>{
   const f=sampleMovie(result.movie,n*1000/30),xy=(x,y)=>[+(x-270).toFixed(2),+(y-700).toFixed(2)];
   return [xy(f.head.x,f.head.y), xy(f.segments[0].x1,f.segments[0].y1), ...f.segments.map(a=>xy(a.x2,a.y2))]
 })
}
console.log(Object.keys(bank).length)
fs.writeFileSync('engine/assets/poses.json',JSON.stringify(bank));

