// One Email. 540 x 960 scene coordinates, native 2x output.
const fs=require('fs'),{createCanvas,GlobalFonts}=require('@napi-rs/canvas'),{spawn}=require('child_process'),{once}=require('events');
for(let [font,name] of [['Poppins-ExtraBold','Pop'],['Poppins-SemiBold','Text'],['ArchivoBlack','Wide'],['Anton','Tall'],['Caveat','Hand']])GlobalFonts.registerFromPath(process.env.FONT_HOME+'/'+font+'.ttf',name)
const frames=require('./joints.json'), words=require('./take/words.json'),script=require('./script.json').lines.flatMap(l=>l.text.split(' '));
const full=process.argv.includes('encode'), s=process.argv.includes('draft')?1:2, W=s*540,H=s*960, canvas=createCanvas(W,H), c=canvas.getContext('2d');
const {sin,cos,PI,abs,floor,max,min,sqrt,atan2}=Math,TAU=2*PI;
const ink='#172035',white='#fffdf3',cream='#fff2d7',orange='#ff6035',rust='#d93f24',lemon='#ffda55',pink='#fb8b91',mint='#7edac0',teal='#267772',pale='#c4ece7',blue='#669af2',purple='#aba5ed',tan='#f2bb7d';
const cap=(x,a=0,b=1)=>max(a,min(b,x)),mix=(a,b,x)=>a+(b-a)*x,go=(t,a,b)=>cap((t-a)/(b-a)),smooth=x=>cap(x)**2*(3-2*cap(x)),ease=x=>1-(1-cap(x))**3,back=x=>1+2.6*(cap(x)-1)**3+1.6*(cap(x)-1)**2;
let t=0;
function layer(x,y,a,z,fn){c.save();c.translate(x,y);if(a)c.rotate(a);c.scale(z,z);fn();c.restore()}
function fade(v,fn){if(v<=0)return;c.save();c.globalAlpha*=cap(v);fn();c.restore()}
function paint(f,b=ink,w=3){if(f){c.fillStyle=f;c.fill()} if(b&&w){c.lineWidth=w;c.strokeStyle=b;c.stroke()}}
function rect(x,y,w,h,f,b=null,l=0,r=0){c.beginPath();c.roundRect(x,y,w,h,r);paint(f,b,l)}
function circ(x,y,r,f,b=null,l=0,ry=r,a=0){c.beginPath();c.ellipse(x,y,r,ry,a,0,TAU);paint(f,b,l)}
function path(p,f,b=ink,w=3,close=true){c.beginPath();c.moveTo(p[0],p[1]);for(let i=2;i<p.length;){let a=p[i++];if(a==='q')c.quadraticCurveTo(...p.slice(i,i+=4));else if(a==='c')c.bezierCurveTo(...p.slice(i,i+=6));else c.lineTo(a,p[i++])}if(close)c.closePath();paint(f,b,w)}
function line(p,w=3,b=ink){path(p,null,b,w,false)}
function font(n,f){c.font=n+'px "'+f+'"'}
function str(msg,x,y,size,col=ink,f='Pop',align='center',stroke=0,sc=ink,mw=1e4){
 font(size,f);let ratio=min(1,mw/max(1,c.measureText(msg).width));if(ratio<1)font(size*ratio,f);
 c.textBaseline='alphabetic';c.textAlign=align;if(stroke){c.strokeStyle=sc;c.lineWidth=stroke;c.strokeText(msg,x,y)}c.fillStyle=col;c.fillText(msg,x,y)
}
function clip(x,y,w,h,fn,r=0){c.save();c.beginPath();c.roundRect(x,y,w,h,r);c.clip();fn();c.restore()}
function burst(x,y,n,r,L,a=0,col=ink,spread=TAU,w=3){for(let i=0;i<n;i++){let d=a+spread*(n===1?0:i/(n-(spread>=TAU?0:1))),z=r+L*(1-.27*(i%2));line([x+r*cos(d),y+r*sin(d),x+z*cos(d),y+z*sin(d)],w,col)}}
function spark(x,y,r,col=lemon,a=0){layer(x,y,a,r/12,()=>path([-11,0,'q',-2,-1,-.3,-14,'q',2,-1,11,0,'q',1,1,0,14,'q',-1,1,-11,0],col,ink,1.8))}
function dots(x,y,w,h,col,d=10,r=1.5){for(let j=0;j<h/d;j++)for(let i=0;i<w/d;i++)circ(x+i*d+j%2*d*.5,y+j*d,r,col)}
function shadow(x,y,w,r=10){circ(x,y,w,'#19213a20',null,0,r)}
function grad(a,b,from=100,to=800){let g=c.createLinearGradient(0,from,0,to);g.addColorStop(0,a);g.addColorStop(1,b);return g}
function bg(f){rect(-200,-400,940,1760,f)}
function starfield(t,col=white){for(let i=0;i<17;i++)circ((i*151+81)%540,(i*91+8)%634,1.5+sin(i*2+t*4),col)}
function envelope(x,y,z,a,f=white){layer(x,y,a,z,()=>{rect(-51,-34,102,68,f,ink,4,6);path([-49,31,0,-4,49,31],cream,null,0);line([-48,30,0,-3,48,30],2.6);path([-49,-30,0,5,49,-30],white,ink,3,false)})}
function clock(x,y,z,angle){layer(x,y,0,z,()=>{circ(0,5,55,ink);circ(0,0,55,lemon,ink,4);circ(0,0,45,white,ink,3);burst(0,0,12,36,4,0,ink,TAU,2.7);line([0,0,30*sin(angle),-30*cos(angle)],3.7);line([0,0,21*sin(1.3+angle/12),-21*cos(1.3+angle/12)],5);circ(0,0,5,orange,ink,2)})}
function cloud(x,y,z,f=white){layer(x,y,0,z,()=>path([-67,0,'q',-68,-22,-38,-19,'c',-32,-66,19,-55,23,-26,'q',39,-37,51,-15,'q',74,-15,76,0],f,null))}
function plant(x,y,z){layer(x,y,0,z,()=>{
 for(let i=-2;i<=2;i++){let a=i*.5+.07*sin(t*1.7+i),h=88-12*abs(i);layer(0,-20,a,1,()=>{path([0,0,'q',-28,-49,0,-h,'q',26,-42,0,0],i%2?mint:'#44af8d',ink,2.7);line([0,0,0,-h*.72],1.6)})}
 path([-31,-38,31,-38,24,0,-24,0],orange,ink,3.2);rect(-34,-43,68,12,tan,ink,3,3);line([-18,-25,-15,-6],3,cream)
})}
function mug(x,y,z=1,col=lemon){layer(x,y,0,z,()=>{circ(20,-18,13,col,ink,3,12);circ(21,-18,6,cream,ink,2);rect(-20,-37,41,37,col,ink,3.4,8);circ(0,-34,20,'#563532',ink,2.8,4);line([-13,-26,-13,-10],3,white);for(let i=0;i<2;i++){let u=(t*.7+i*.4)%1;fade(.55*(1-u),()=>line([-6+i*13,-42-u*16,'q',i*14-13,-53-u*16,-5+i*13,-63-u*18],3,white))}})}
function motion(action,p){
 const seq=frames[action],r=cap(p)*76.99,j=floor(r);
 return seq[j].map((v,k)=>v.map((x,i)=>mix(x,seq[j+1][k][i],r-j)))
}
function blend(a,b,v){return a.map((p,i)=>p.map((x,j)=>mix(x,b[i][j],v)))}
function limb(j,o,el,hand,x,y,dir=1,L=57){
 let [a,b]=j[o],dx=x-a,dy=y-b,d=Math.hypot(dx,dy)||1,ux=dx/d,uy=dy/d;
 d=min(2*L-0.1,d);let h=sqrt(L*L-d*d/4)*dir;j[el]=[a+ux*d*.5-uy*h,b+uy*d*.5+ux*h];j[hand]=[a+ux*d,b+uy*d]
}
function head(x,y,ang,m,opts={}){
 layer(x,y,ang,1,()=>{
 let boss=opts.boss,look=opts.look??.52,nod=opts.down||0;
 if(!boss){path([-41,-15,-83,-21,'q',-91,-24,-79,-30,-30,-39],rust,ink,5)}
 circ(0,0,46,white,ink,5.5,46);
 path([-44,-6,'q',-35,39,16,41,'q',-11,53,-33,31,'q',-47,17,-44,-6],'#f2d8b6',null)
 if(!boss){
  path([-48,-13,'c',-50,-67,17,-79,41,-27,'q',-1,-32,-48,-13],orange,ink,5);
  path([-45,-19,'q',-44,-46,-19,-53,'q',-37,-38,-27,-24],rust,null)
  line([-13,-58,'q',-2,-53,1,-30],2.5,ink);
  circ(-11,-59,6,orange,ink,3,4)
  path([-50,-20,'q',-9,-36,42,-31,45,-21,'q',-9,-26,-49,-10],orange,ink,4)
  rect(-32,-42,15,11,white,ink,2,3);line([-28,-37,-21,-37],1.8,rust)
 }else{
  path([-45,-8,-49,-34,-38,-28,-32,-49,-18,-40,'q',20,-72,43,-24,'q',5,-34,-18,-20,-33,-4],ink,ink,3)
 }
 let center=look*19,ey=nod*10-1;
 let blink=(t%2.63>2.48&&t%2.63<2.575)||opts.blink;
 for(let i of [-1,1]){
  let ex=center+i*16,dy=ey+i*.6;
  if(!boss)circ(ex+i*5,dy+13,6,'#ffac91',null,0,3.5)
  if(boss){rect(ex-14,dy-11,28,21,'#edfafe',ink,3.7,6);line([center-2,ey-3,center+2,ey-3],3.3)}
  if(blink||m==='dead')line([ex-4,dy,ex+4,dy],4.4)
  else if(m==='joy'||m==='pain')line([ex-5,dy+1,'q',ex,dy-8,ex+5,dy+1],3.8)
  else if(m==='scared'){circ(ex,dy,9,white,ink,2.8,10);circ(ex+look*3,dy,3.6,ink)}
  else circ(ex,dy,3.8,ink,null,0,5.8)
  let brow=m==='worried'||m==='pain'||m==='scared'?-1:m==='focused'||boss?1:0;
  if(brow||m==='dead')line([ex-i*5,dy-10+brow*3,ex+i*6,dy-11-brow*2],3)
 }
 let my=ey+18;
 if(m==='joy') {path([center-11,my-3,center+11,my-3,'q',center+8,my+20,center-11,my-3],ink,ink,2.6);line([center-3,my+3,center+2,my+3],3,pink)}
 else if(m==='smile')line([center-9,my-1,'q',center+1,my+10,center+10,my-3],3.3)
 else if(m==='scared')circ(center,my+1,5,ink,null,0,6);
 else if(m==='worried'||m==='pain')line([center-8,my+3,'q',center,my-5,center+8,my+2],3.6);
 else if(m==='o')circ(center,my,4,ink,null,0,5)
 else line([center-6,my,center+6,my],3)
 if(opts.sweat){let b=-6+sin(t*10)*3;path([-41,b-7,'q',-55,b+14,-42,b+15,'q',-29,b+15,-41,b-7],'#65c9f8',ink,2.5);circ(-44,b+9,1.8,white)}
 })
}
function actor(j,m,opt={}){
 const [h,hip,neck,le,lh,re,rh,lk,lf,rk,rf]=j;
 const arm=(a,b)=>{line([...neck,...a,...b],7.5);circ(...b,5.5,ink)};
 for(let [a,b] of [[lk,lf],[rk,rf]]){
  line([...hip,...a,...b],8.5);let [x,y]=b;
  layer(x,y-2,b===lf?-.04:.04,1,()=>{path([-7,3,-7,-6,1,-9,'q',19,-2,17,3],opt.boss?ink:orange,ink,3.7);line([-5,2,15,2],2,white)})
 }
 arm(le,lh);line([...hip,...neck,...h],9.3);
 if(opt.boss)path([neck[0]-10,neck[1]+5,neck[0]+8,neck[1]+5,neck[0]+16,neck[1]+52,neck[0]+4,neck[1]+65,neck[0]-9,neck[1]+53],orange,ink,3)
 else {let x=neck[0],y=neck[1];path([x-4,y+4,x-27,y+17+3*sin(t*5),x-25,y+26+3*sin(t*5),x-3,y+13],orange,ink,3);rect(x-12,y+2,25,11,orange,ink,3,5)}
 if(opt.behind)arm(re,rh);
 head(h[0],h[1]-7+(opt.dy||0),opt.angle||0,m,opt);
 if(!opt.behind)arm(re,rh)
}
function moveHero(x,y,z,action,p,m,opt={},adapt=null){layer(x,y,0,z,()=>{let j=motion(action,p);if(adapt)adapt(j);actor(j,m,opt)})}
function sky(x,y,w,h,phase=0){
 clip(x,y,w,h,()=>{
 rect(x,y,w,h,grad('#70cdea','#fcf8c2',y,y+h))
 fade(phase,()=>rect(x,y,w,h,grad('#655098','#ffb181',y,y+h)))
 circ(x+w*.68,y+h*(.27+.9*phase),w*.133,lemon)
 cloud(x+w*.17+t*7%66,y+h*.4,.67);cloud(x+w*.87-(t*5%92),y+h*.6,.42)
 for(let i=0;i<10;i++){let bx=x+w*i*.112,by=y+h*(.69+.16*sin(i*4));
 rect(bx,by,.12*w,h*.5,i%2?'#90b4d2':'#87c8cb',ink,1.5)
 for(let k=0;k<3;k++)rect(bx+6,by+7+k*14,w*.04,6,phase>.5?lemon:cream)}
 })
}
function room(dark=0){
 bg(grad(cream,'#ffe7b5'))
 rect(-90,510,740,500,'#e8aa72',ink,4);rect(-90,516,740,35,'#f9ce94',ink,3);
 for(let i=-4;i<7;i++)line([i*102,555,i*202-245,960],2,'#ab724d')
 for(let i of [604,693,855])line([-80,i,620,i],2,'#ab724d')
 rect(33,136,265,291,'#e4a765',ink,4,6);sky(45,148,241,264,dark)
 rect(45,148,241,264,null,ink,3);rect(157,145,12,267,white,ink,3);rect(42,276,248,9,white,ink,3)
 rect(21,411,290,16,white,ink,4,4)
 plant(266,411,.65)
 for(let i=0;i<3;i++)rect(35,126+i*14,262,16,'#ffca65',ink,3,3)
 line([53,155,53,218],2);circ(53,219,5,orange,ink,2)
 clock(423,219,.93,2.2+t*.1)
 rect(374,320,99,78,tan,ink,3,4);rect(379,325,89,68,white,ink,2)
 circ(435,345,10,orange);path([380,392,412,351,433,378,447,358,467,392],mint,ink,2);
}
function desk(furious=false){
 let p=t-(furious?16.37:0),k=1.28,X=196,Y=661;
 if(!furious)room();else{
  bg(grad('#eb7d51','#ffde71'));burst(274,476,45,245,455,t*.22,'#ffb05a',TAU,18);dots(0,66,540,105,'#ec7944',12,2);
  for(let i=0;i<7;i++){let u=(p*.83+i*.42)%1;layer(321-(127+i*36)*u,470-350*sin(PI*u)+140*u,u*7+i,.76,()=>{rect(-25,-34,50,68,white,ink,4,4);for(let j=0;j<4;j++)line([-13,-22+j*10,14,-22+j*10],2)})}
 }
 shadow(258,664,230,19)
 layer(X,Y,0,k,()=>{
 rect(-90,-88,78,12,'#488bc9',ink,4,5);rect(-98,-157,16,80,blue,ink,4,7);line([-84,-77,-92,-1],6);line([-27,-77,-20,-1],6);
 line([14,-108,14,-1],10);line([227,-108,227,-1],10);
 let j=motion('type-at-desk',(p*(furious?1.07:.44))%1);
 let beat=sin(p*(furious?40:9))
 j[0][1]+=beat*(furious?3:1.5);j[0][0]+=furious?8:3*sin(p*4);
 j[4]=[58+4*sin(p*12),-120-max(0,beat)*(furious?12:4)];j[6]=[36+5*sin(p*18),-120-max(0,-beat)*(furious?12:3)];
 if(!furious && p>.62){let h=smooth((p-.62)/.54);j[0][1]-=9*h;j[0][0]-=7*h;limb(j,2,5,6,mix(36,2,h),mix(-121,-194,h))}
 actor(j,furious?'focused':p>.64?'worried':'o',{sweat:!furious&&p>1,look:.84,down:furious?.7:.08,angle:furious?.14+beat*.025:-.11*sin(p*3)})
 rect(-7,-112,254,14,tan,ink,4,4);rect(18,-118,121,6,white,ink,3,2)
 path([75,-118,99,-194,183,-194,155,-118],pale,ink,5)
 path([87,-124,108,-189,176,-189,153,-124],'#86bebf',null);circ(133,-158,9,white,ink,2.4,8)
 mug(211,-115,.79,lemon)
 if(furious)burst(51,-128,7,22,12,-2.7,ink,2.5,2)
 })
 if(!furious){
 let u=back(p/.44),q=sin(5*p);
 layer(272,240-10*q,-.09+.06*q,1.22*(.75+u*.25),()=>{
   burst(0,0,10,74+4*q,13+4*q,.18,ink,TAU,3.1);envelope(0,0,1.1,0,white)
   layer(48,-36,0,.9+.11*sin(p*7),()=>{circ(0,0,23,orange,ink,3);str('1',0,11,29,white)})
 })
 }else{
  layer(270,202,-.095,.85+.15*back(p/.34),()=>{str('DRAFT 01',0,9,65,ink,'Wide','center',9,white);line([-149,27,143,25,-58,34],5,ink)})
 }
}
let bcols=['#f26955','#ff9547','#ffd44d','#86cc7a','#3aa998','#64b5e3','#727cc9','#ab81bb'];
function book(x,y,id,r=0,w=29,h=109){
 layer(x,y,r,1,()=>{rect(-w/2,-h,w,h,bcols[id%8],ink,3,3);rect(-w/2+4,-h+5,3,h-9,'#ffffff4d')
 rect(-w/2,-h+11,w,7,white,ink,1.6);line([-w/2+2,-9,w/2-2,-9],2)
 if(id%3===0)circ(0,-h+32,5,lemon,ink,1.8);else for(let i=0;i<id%3;i++)line([-4+i*6,-h+25,-4+i*6,-h+42],1.8)
 })
}
function library(p){
 bg(grad('#92d7cb','#d4ead4'));dots(0,80,195,530,'#82cabc',13,1.6)
 rect(-80,630,700,500,tan,ink,3);rect(-80,606,700,24,white,ink,3)
 rect(186,143,351,497,'#be714d',ink,5,8)
 rect(203,164,318,458,'#84483a',ink,3,3)
 for(let i=0;i<3;i++){
 let yy=299+147*i;rect(185,yy,351,16,tan,ink,4,2);
 for(let a=0;a<10;a++){if(i===1&&a===0)continue;
 let id=(a*3+5+i*2)%10,d=go(p,.47+i*.36+a*.037,1.18+i*.36+a*.037);
 let xx=mix(id,a,smooth(d));book(221+30*xx,yy-2-sin(d*PI)*(36+14*(a%3)),floor(a*.79),.08*sin(PI*d*2),28,86+24*(a*4%7)/6+10*i)
 }}
 rect(170,130,389,20,'#ffca89',ink,4,3)
 plant(428,129,.91);
 shadow(120,669,85,12)
 let u=smooth(go(p,.28,1.43)),a=smooth(go(p,1.42,1.92)),b=smooth(go(p,1.95,2.42));
 let bx=mix(155,221,u),by=mix(527,444,u)-39*sin(u*PI);
 layer(104,661,0,1.06,()=>{
 let j=motion('hands-on-hips',p/3);
 j[0][0]+=8*u-9*b;j[0][1]+=sin(p*5)*4;
 let grab=[(bx-104-11)/1.06,(by-661-40)/1.06];
 limb(j,2,5,6,mix(grab[0],52,b),mix(grab[1],-144,b),1,62)
 actor(j,b>.49?'joy':'smile',{look:.76,angle:-.19+.15*u})
 book((bx-104)/1.06,(by-661)/1.06,0,-.16*(1-u),26,95);
 if(b<.2)circ(...j[6],7,ink)
 })
 for(let i=0;i<6;i++){let k=go(p,1.86+i*.092,2.52+i*.092);if(k>0&&k<1)spark(234+(i*113)%274,229+(i*56)%320,15*sin(k*PI),lemon,k)}
}
function cactus(p){
 let close=p>1.84;
 bg(grad(close?'#ffbd65':'#ffe9bd',close?'#ffdc8d':'#fffbeb'))
 if(close){burst(270,470,29,151,500,p*.13,'#ffaf5a',TAU,12)}
 else{rect(-30,108,604,392,white,ink,4);sky(-10,124,573,362);rect(387,108,19,393,white,ink,4);rect(-12,480,560,23,cream,ink,4);rect(-12,639,565,380,tan,ink,4)}
 if(!close)moveHero(97,826,1.62,'point',.47+.07*sin(p*3),'smile',{angle:.11,look:.6,down:.4},j=>{limb(j,2,5,6,60,-228-11*sin(p*2))});
 let z=close?1.39+.16*back((p-1.84)/.36):1;
 layer(close?248:371,close?644:632,0,z,()=>{
 shadow(0,7,106,15)
 path([-33,-91,-33,-128,'q',-93,-118,-89,-183,'q',-86,-210,-66,-198,'q',-55,-192,-59,-170,'q',-59,-152,-33,-155,-33,-215,'c',-33,-262,33,-264,33,-215,33,-180,'q',56,-175,53,-204,'q',57,-229,76,-219,'c',95,-213,89,-146,33,-149,33,-85],'#50b785',ink,4)
 line([-18,-89,-18,-202,'q',-17,-236,-4,-237],6,'#9ee1a1');line([17,-100,17,-210],5,'#288567')
 for(let i=0;i<9;i++){let x=(i*21%40)-19,y=-124-i*11;line([x-3,y-2,x,y+2,x+3,y-2],1.5,ink)}
 for(let i=0;i<6;i++)circ(12+9*cos(i*PI/3),-242+10*sin(i*PI/3),7,pink,ink,2)
 circ(12,-242,6,lemon,ink,1.7)
 path([-61,-87,61,-87,44,-1,-44,-1],rust,ink,4)
 path([-61,-87,32,-87,21,-5,-43,-5],orange,null)
 rect(-68,-99,136,25,'#ff8967',ink,4,6)
 line([-41,-60,-35,-19],5,'#ffb38c')
 if(close){let r=back((p-1.84)/.24);
  layer(58,-97,.11+.16*sin((p-1.84)*12)*Math.exp(-(p-1.84)*2),r,()=>{
  line([0,-13,16,13],2.5);path([0,12,14,-2,103,-2,103,44,12,44,0,26],white,ink,3.1)
  circ(9,18,3,ink);str('PLASTIC',57,26,17,ink,'Wide')
  });burst(-46,-123,4,49,15,2.9,ink,1.28,2.8)
 }
 })
 if(!close){
 let u=smooth(go(p,0,.5))-smooth(go(p,1.41,1.8)),a=.02+u*.48;
 let x=204,y=425-12*sin(2*p);
 layer(x,y,a,1,()=>{
 path([22,8,103,-59,115,-53,44,35],lemon,ink,4);
 line([103,-65,117,-48],8);
 circ(-60,3,27,lemon,ink,4,35);circ(-60,3,16,'#fff2d7',ink,3,22);
 rect(-54,-37,111,82,lemon,ink,4,16);rect(-61,-45,125,13,orange,ink,4,5)
 line([-39,-18,-39,24],5,white);
 path([-3,-19,'q',-26,5,-3,15,'q',19,10,-3,-19],blue,ink,3)
 })
 let endx=x+110*cos(a)+56*sin(a),endy=y+110*sin(a)-56*cos(a);
 for(let i=0;i<16;i++){let v=(p-.35-i*.076)/.38;if(v>0&&v<1)circ(endx+v*22+sin(i*35)*5,endy+v*v*98,4,'#56c5fc',ink,1.4,8,-.23)}
 }
}
function draw(a){t=a;c.setTransform(s,0,0,s,0,0);c.lineCap='round';c.lineJoin='round';if(t<2.09)desk();else if(t<5.04)library(t-2.09);else if(t<8.1)cactus(t-5.04);else desk(true)}

{let times=[0.4,1.66,2.4,4.02,5.49,6.12,7.42,17.33],src=createCanvas(270*4,270*16/9*Math.ceil(times.length/4)),ctx=src.getContext('2d');for(let [i,x] of times.entries()){draw(x);ctx.drawImage(canvas,270*(i%4),270*16/9*floor(i/4),270,270*16/9)}fs.writeFileSync(process.env.MCP_HOME+'/../sheet0.png',src.toBuffer('image/png'))}
