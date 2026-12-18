import fs from 'node:fs';
import {pathToFileURL} from 'node:url';
const {composeMovie,sampleMovie}=await import(pathToFileURL(process.env.MCP_HOME+'/dist/movie.js'));
const acts=['type-at-desk','facepalm','cheer','think','idea','shrug','surprised','sad-slump','inspect-magnifier','point','hands-on-hips','check-watch','hold-pose','nervous-fidget','open-arms-welcome'];
const spec={version:'stickman.movie/v1',canvas:{width:540,height:960,fps:30},trimIdleTails:false,scenes:acts.map((action,i)=>({id:'pose-'+i,durationMs:2600,groundY:700,actors:[{id:'hero',x:270,scale:2,actions:[{action,durationMs:2600}]}]}))};
let result=composeMovie(spec);if(!result.valid)throw Error(JSON.stringify(result.diagnostics))
let out={};
for(let i=0;i<acts.length;i++){
 const s=result.movie.scenes[i],pose=[];
 for(let n=0;n<78;n++){
  const f=sampleMovie(result.movie,i*2600+n*1000/30);
  if(f.sceneIndex!==i)throw Error('drift');
  let xy=(x,y)=>[+(x-270).toFixed(2),+(y-700).toFixed(2)];
  let joints=[xy(f.head.x,f.head.y),xy(f.segments[0].x1,f.segments[0].y1),...f.segments.map(a=>xy(a.x2,a.y2))];
  pose.push(joints)
 }
 out[acts[i]]=pose;console.log(acts[i],pose[41].slice(0,7).map(p=>p.map(Math.round).join(',')).join('  '))
}
fs.writeFileSync('joints.json',JSON.stringify(out));
fs.writeFileSync('action-bank.json',JSON.stringify(spec,null,2));
