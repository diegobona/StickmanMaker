// A camera interval can span several editorial cuts. Every projection is a
// pure sample of the source clock, including covers and out-of-order scrubbing.
// biome-ignore lint/correctness/noUnusedVariables: shared by the assembled canvas stage
function cameraDirection(d,shot,prev){
 const e=plan.cameraTrack[shot.coverage]
 d.view=e.kind;d.camera=[1,270,405];d.coverage=e;d.streak=1
 d.insert='';d.join=false;d.observer=false;d.mainGuest=false
 if(prev?.coverage===e&&e.kind!=='photo'&&!d.site){
  d.space=prev.space;d.venue=prev.venue
 }
 if(['drop','section'].includes(e.kind)&&!d.site)d.space='workshop'
}
// biome-ignore lint/correctness/noUnusedVariables: shared by the assembled canvas stage
function stageProgress(at,duration=.65,now=t){
 return at==null?0:smooth(go(now,at,at+duration))
}
// biome-ignore lint/correctness/noUnusedVariables: shared by the assembled canvas stage
function windowZoom(x,y,z,fn){
 layer(x,y,0,z,()=>{c.translate(-x,-y);fn()})
}
// biome-ignore lint/correctness/noUnusedVariables: shared by the assembled canvas stage
function cameraSample(key,pt=null){
 const stats=currentStats()
 stats.evidence??={}
 stats.evidence[key]??={first:t,last:t,frames:0}
 const mark=stats.evidence[key]
 mark.last=max(mark.last,t);mark.first=min(mark.first,t);mark.frames++
 if(pt){
  const [x,y]=projected(...pt)
  mark.xMin=min(mark.xMin??x,x);mark.xMax=max(mark.xMax??x,x)
  mark.yMin=min(mark.yMin??y,y);mark.yMax=max(mark.yMax??y,y)
 }
}
// biome-ignore lint/correctness/noUnusedVariables: shared by the assembled canvas stage
function attention(x,y,color=lemon,z=1){
 for(const a of [-2.3,-1.62,-.98])line([x+35*z*cos(a),y+35*z*sin(a),x+47*z*cos(a),y+47*z*sin(a)],5*z,color)
}
// biome-ignore lint/correctness/noUnusedVariables: shared by the assembled canvas stage
function illustrateCoverage(e){
 const views={section:waterSection,drop:dropExperiment,subjective:eyeLevel,playback:filmPlayback,photo:photoEvidence}
 views[e.kind](e)
 rect(0,680,540,280,grad('#15203400','#1520348c',680,925))
}
