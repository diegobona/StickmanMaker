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
  for(let i=0;i<7;i++){let u=(p*.83+i*.42)%1;layer(321-(127+i*36)*u,470-262*sin(PI*u)+140*u,u*7+i,.76,()=>{rect(-25,-34,50,68,white,ink,4,4);for(let j=0;j<4;j++)line([-13,-22+j*10,14,-22+j*10],2)})}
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
  layer(270,187,-.095,.85+.15*back(p/.34),()=>{str('DRAFT 01',0,9,65,ink,'Wide','center',9,white);line([-149,27,143,25,-58,34],5,ink)})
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
 let u=smooth(go(p,0,.5))-smooth(go(p,1.41,1.8)),a=-.04+u*.37;
 let x=235,y=414-7*sin(2*p),hx=x-67*cos(a)-3*sin(a),hy=y-67*sin(a)+3*cos(a);
 if(!close)shadow(82,671,63,8);if(!close)moveHero(90,669,1.05,'point',.47+.07*sin(p*3),'smile',{angle:-.17,look:.94,down:.45},j=>{limb(j,2,5,6,(hx-90)/1.05,(hy-669)/1.05,1,55)});
 let z=close?1.39+.16*back((p-1.84)/.36):1;
 layer(close?248:399,close?644:632,0,close?z:.89,()=>{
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
 
 layer(x,y,a,.82,()=>{
 path([22,8,103,-59,115,-53,44,35],lemon,ink,4);
 line([103,-65,117,-48],8);
 circ(-60,3,27,lemon,ink,4,35);circ(-60,3,16,'#fff2d7',ink,3,22);
 rect(-54,-37,111,82,lemon,ink,4,16);rect(-61,-45,125,13,orange,ink,4,5)
 line([-39,-18,-39,24],5,white);
 path([-3,-19,'q',-26,5,-3,15,'q',19,10,-3,-19],blue,ink,3)
 })
 circ(hx,hy,8.3,ink);let endx=x+90*cos(a)+46*sin(a),endy=y+90*sin(a)-46*cos(a);
 for(let i=0;i<16;i++){let v=(p-.35-i*.076)/.38;if(v>0&&v<1)circ(endx+v*43+sin(i*35)*6,endy+v*v*106,4,'#56c5fc',ink,1.4,8,-.23)}
 }
}

function paper(x,y,z,a){layer(x,y,a,z,()=>{path([-38,-53,20,-53,38,-35,38,53,-38,53],white,ink,4);path([20,-53,20,-35,38,-35],tan,ink,3);for(let i=0;i<4;i++)line([-23,-13+i*13,19-10*(i%2),-13+i*13],2.5)})}
function lapse(p){
 bg(grad('#383652','#7a6897'))
 rect(-20,660,600,500,'#815755',ink,5)
 sky(12,61,516,443,cap(p*.9));rect(12,61,516,443,null,ink,6);rect(8,486,525,25,tan,ink,5);
 for(let i=0;i<3;i++)rect(106+i*152,61,11,425,cream,ink,3)
 let a=smooth(go(p,1.24,1.67));clock(270,289,1.95,14*min(1.32,p))
 for(let i=0;i<7;i++){let v=(p*1.4+i*.14)%1;if(p<1.4)fade(1-v,()=>line([115,270-i*9+v*113,30+v*25,270-i*9+v*113],4,white))}
 layer(270,668-58*a,0,.96+.37*a,()=>{
 rect(-232,-245,464,239,ink,ink,5,15)
 rect(-218,-231,436,211,white,ink,3,6)
 rect(-217,-230,434,41,blue,ink,2,5);str('New message',-198,-202,19,white,'Pop','left')
 str('To    Boss',-198,-154,18,ink,'Text','left');line([-198,-142,198,-142],2,'#ced6dc')
 if(a<.2||sin(p*10)>0)rect(-191,-122,5,41,ink)
 path([-233,-8,233,-8,263,29,-263,29],pale,ink,5);rect(-263,28,526,13,teal,ink,4,4)
 })
 if(a>.1){
 layer(270,423,0,a,()=>{let z=.99+.04*sin(p*6);circ(0,7,113,ink);circ(0,0,113,lemon,ink,5);circ(0,0,95,white,ink,4);line([78,79,147,157],27,ink);line([80,78,143,150],14,orange);rect(-75,55,148,3,pale);rect(-7,-54,15,108,sin(p*10)>0?ink:"#fff0d0");burst(0,0,5,128,22,3.45,lemon,1.95,5)})
 }else mug(473,675,1.44)
}
function nerves(p){
 bg(grad('#7777c0','#c9bcf8'));dots(0,20,548,328,'#6a6bae',12,2.1)
 let z=1.62+.8*ease(p/.59);
 moveHero(243,425+269*z,z,'nervous-fidget',p,'worried',{sweat:true,angle:.08*sin(6*p),down:.24})
 layer(368,208,-.11,back(p/.35),()=>{str('?',0,0,125,lemon,'Wide','center',11,ink)})
}
function boss(p){
 bg(grad('#f78768','#ffda86'))
 burst(274,390,35,115,558,p*.055,'#ffab68',TAU,20)
 let z=1.3+.63*ease(p/.68)
 moveHero(360,326+265*z,z,'hands-on-hips',p*.44,'focused',{boss:true,look:-.8,down:.69,angle:-.09+.07*sin(p*6)})
 rect(175,514,472,525,'#ad644c',ink,5,8);rect(161,501,458,32,tan,ink,5,6)
 rect(292,544,165,54,'#ffda65',ink,5,8);str('BOSS',374,582,34,ink,'Wide')
 mug(464,500,1.16,white);shadow(110,652,92,12)
 moveHero(102,649,.93,'nervous-fidget',p*.74,'worried',{angle:-.28,look:.9,sweat:true})
 let u=back(go(p,.59,.96))
 if(u>0)layer(122,235+9*sin(p*4),-.08,u,()=>{
 path([-85,7,'q',-100,-65,-11,-68,'q',92,-78,86,-1,'q',85,50,8,52,1,82,-18,49,'q',-78,56,-85,7],white,ink,5)
 str('$',-25,21,68,teal,'Wide');line([32,20,32,-31,13,-12,32,-31,52,-12],10,teal)
 })
}
function idea(p){
 bg(grad('#ffce5b','#fff5d7'));dots(0,610,541,350,'#ffdc91',12,1.8)
 let a=back(go(p,.42,.85)),v=go(p,0,1.9)
 shadow(250,657,103,11)
 moveHero(249,653,1.27,'idea',.03+.72*v,p<.79?'o':'joy',{angle:p<.78?.02:-.12,look:.87,down:-.38},j=>{if(p>.66){let u=smooth((p-.66)/.42);limb(j,2,5,6,mix(j[6][0],91,u),mix(j[6][1],-294,u),1,60)}})
 if(a>0)layer(355,191+7*sin(5*p),.14,a,()=>{
 burst(0,0,11,69,22,t*.45,ink,TAU,4.6)
 path([-20,44,'c',-19,18,-51,16,-49,-19,'c',-48,-88,53,-87,50,-18,'c',50,12,19,21,19,44],lemon,ink,5)
 line([-9,38,-14,-6,0,5,12,-6,7,37],3.7)
 rect(-20,37,40,25,teal,ink,4,7);line([-20,49,19,49],4,ink)
 line([-31,-23,'q',-28,-39,-15,-42],7,white)
 })
}
function reaction(p){
 bg(grad('#fc7643','#ffbf96'));burst(268,414,42,235,500,.08*sin(p*3),'#f55541',TAU,15)
 let z=1.65+.51*back(go(p,.65,1.08))
 moveHero(264-19*z,412+265*z,z,'facepalm',.03+go(p,.1,1.6)*.61,p<.63?'dead':'pain',{sweat:true,angle:mix(0,.16,smooth(p-.3))})
 if(p>.65)layer(272,189,.1,back((p-.65)/.28),()=>{rect(-130,-38,260,76,cream,ink,6,9);str('YIKES.',0,22,56,rust,'Wide')})
}
function plane(x,y,z,a){
 layer(x,y,a,z,()=>{
 path([-62,-32,74,-13,-42,42,-31,6],white,ink,4);path([-31,6,74,-13,-42,42],pale,ink,3)
 path([-19,12,74,-13,-42,42],blue,ink,3);path([-19,12,74,-13,-4,50],white,ink,3.5)})}
function arrow(x,y,z){
 layer(x,y,-.18,z,()=>path([0,0,4,45,16,33,25,52,36,46,25,28,42,27],white,ink,3.5))
}
function composer(p,edit=false){
 let v=edit?go(p,.25,2.78):0;
 bg(edit?grad('#8fdfcf','#f6efba'):grad('#8bbbed','#c5e1ee'))
 dots(0,0,550,964,edit?'#5aad9a':'#6396d3',14,1.58)
 let bounce=edit?0:1-ease(p/.42),k=edit?floor(go(p,1.16,2.65)*6):0;
 let slide=edit?ease(go(p,3.68,4.24)):0
 layer(263,386+99*bounce+480*slide,(-.02+sin(p*2)*.009)*(edit?-1:1),.97+.032*ease(p/.3),()=>{
 rect(-213,-194,443,439,ink,ink,5,18);rect(-221,-205,443,439,white,ink,5,18)
 rect(-221,-205,443,66,edit?'#4fae99':blue,ink,5,18)
 rect(-218,-169,436,26,edit?'#4fae99':blue)
 str(edit?'Edit message':'New message',-196,-163,25,white,'Pop','left')
 for(let i=0;i<3;i++)circ(150+21*i,-172,6,[lemon,pink,white][i],ink,2)
 str('To',-194,-94,22,'#707685','Text','left')
 rect(-146,-126,93,43,'#deecee',ink,2.3,21);str('Boss',-99,-96,21)
 if(edit){str('EDIT '+k+'/6',189,-93,19,teal,'Pop','right')}
 line([-195,-75,195,-75],2,'#c5cbd0')
 let content;
 if(!edit||p<.69){
 let a='Dear Boss,',b='More money,',d='please.';
 let first=edit?a:a.slice(0,floor(go(p,.05,.57)*11)),second=edit?b:b.slice(0,floor(go(p,.7,1.2)*12)),third=edit?d:d.slice(0,floor(go(p,1.18,1.57)*8));
 content=[first,second,third];
 if(edit&&p>.15){for(let i=0;i<3;i++){let w=[208,272,153][i]*smooth((p-.15-i*.08)/.21);if(w>0)rect(-199,-56+i*57,w,49,'#9bcaf9')}}
 content.forEach((q,i)=>str(q,-192,-19+i*57,37,ink,'Pop','left'))
 let ix=third?2:second?1:0;let width=c.measureText(content[ix]).width;
 if(!edit&&p<1.8)rect(-189+width,-52+ix*57,4,39,ink)
 if(!edit&&p>1.71){let u=go(p,1.71,1.97);for(let i=0;i<floor(20*u);i++)line([-190+i*13,51,-184+i*13,45,-177+i*13,51],3.6,rust)}
 }else{
 let ver=[['Hi,','Could I get a raise?'],['Hi Alex,','Can I get a raise?'],['Hi Alex,','Could we talk?'],['Hi Alex,','Could we discuss','a raise?'],['Hi Alex,','Could we discuss','my salary?'],['Hi Alex,','Could we discuss','my salary this week?'],['Hi Alex,','Could we discuss','my salary this week?','Thanks, Sam']][k];
 ver.forEach((q,i)=>str(q,-190,-28+i*45,28,ink,'Text','left',0,ink,387));
 if(k===6) {for(let i=0;i<2;i++)line([-190,71+i*3,73-i*39,71+i*3],2.6,'#54b598')}
 }
 let y=edit?max(0,1-abs(p-3.54)/.105)*6:0;
 rect(67,154,130,58,ink,ink,3,28);rect(67,149+y,130,56,edit?orange:'#c2c6cf',ink,3,28)
 str('Send',132,186+y,23,edit?white:ink)
 for(let i=0;i<2;i++)line([-191,166+i*10,-124+i*21,166+i*10],4,'#98a4b2')
 if(edit){
 let dx=1-smooth(go(p,2.84,3.52));
 arrow(131-176*dx,175-89*dx,1);
 if(p>3.51&&p<3.81)burst(133,175,10,75,23,.15,ink)
 }
 })
 if(edit&&p>3.55)plane(382+335*go(p,3.57,4.24),534-425*go(p,3.55,4.28),back(go(p,3.55,3.8)),-.66)
}
function finale(p){
 bg(grad('#68cbea','#fff0c1'));let u=smooth(go(p,0,1.8)),x=-106+811*u;
 cloud(50-p*12,338,1.4);cloud(438-p*15,500,1.45);cloud(147-p*21,83,1.6)
 circ(443,156,76,lemon);cloud(482-p*22,205,1.4)
 for(let i=0;i<12;i++)rect(-20+i*56,557+49*sin(i*1.2),72,211,i%2?'#80c1c9':'#75b2cc',null,0,4)
 circ(270,925,508,'#72c6a6',ink,3,290);circ(515,901,460,'#93e0b2',ink,3,261)
 if(p<2.24){
   fade(1-go(p,1.58,2.24),()=>{c.setLineDash([8,10]);line([-100,302,'q',136,260,270,145,'q',428,25,660,122],3,ink);c.setLineDash([])})
   plane(x,301-207*u-74*sin(PI*u),1.18,-.24+.15*cos(u*6.28))
 }
 shadow(266,669,102,13)
 let jump=go(p,.46,1.46),lift=67*sin(PI*jump);
 moveHero(260,664-lift,1.22,'cheer',cap((p-.38)/2.75,0,.82),p<.47?'o':'joy',{angle:-.14,look:0,down:-.48},j=>{for(let [e,h,sign] of [[3,4,-1],[5,6,1]]){let w=smooth((-j[h][1]-228)/58);j[e][0]+=sign*w*8;j[e][1]+=w*12;j[h][0]+=sign*w*16;j[h][1]+=w*6}})
 if(p>.36)for(let i=0;i<53;i++){let u=(p-.36)*.65,xx=270+sin(i*32)*(94+(i%8)*48)*u,yy=523-(643+267*cos(i*32))*u+451*u*u;layer(xx,yy,i+p*4,1,()=>{if(xx<155||xx>370||yy<227)rect(-4,-8,9,14,[orange,purple,teal,lemon][i%4],ink,1.5,2)})}
 if(p>.85)layer(263,166,-.07,back(go(p,.85,1.18)),()=>{rect(-112,-39,224,76,ink,ink,3,38);rect(-115,-45,224,76,white,ink,4,38);circ(-73,-7,24,teal);line([-84,-7,-77,1,-63,-15],5,white);str('SENT!',27,10,41,ink,'Wide')})
}

const starts=[0,2,4,6,8,12,14,17,19,21,24,27,30,33,36,39,43,46,48,50,52,54,57,58,59,62,64,66,70,73,76];
const caps=starts.map((i,n)=>{
 const end=starts[n+1]??79;
 return {a:i===0?0:words[i].start-.04,b:end===79?29.95:words[end].start-.04,first:i,T:script.slice(i,end)}
})
function caption(){
 const item=caps.find(v=>t>=v.a&&t<v.b);if(!item)return;
 let {T,first,a,b}=item;
 let active=T.findLastIndex((w,i)=>words[first+i].start<=t+.045);
 let upper=T.map(w=>w.toUpperCase());
 let label=upper.join(' ');
 font(41,'Pop');let sz=min(42,41*416/c.measureText(label).width);
 font(sz,'Pop');
 let wd=c.measureText(' ').width+4,widths=upper.map(w=>c.measureText(w).width)
 let x=-(widths.reduce((a,b)=>a+b,0)+(upper.length-1)*wd)/2;
 let pop=back((t-a+.018)/.134);
 let rad=.95+.05*pop;layer(262,749+7*(1-pop),0,rad,()=>{
 for(let [i,w] of upper.entries()){
  let j=first+i,dt=t-words[j].start;
  let hi=active===i||(j===77&&active===2);
  let y=hi?-3*sin(PI*cap((dt+.04)/.23)):0;
  let pos=x+widths[i]/2;
  str(w,pos,y+4,sz,ink,'Pop','center',10,ink);str(w,pos,y,sz,hi?lemon:white,'Pop','center',9,ink);x+=widths[i]+wd
 }
 })
}
function st(x){return new Date(Math.round(x*1000)).toISOString().slice(11,23).replace('.',',')}
fs.writeFileSync('../One-Email.en.srt',caps.map((q,i)=>(i+1)+'\n'+st(q.a)+' --> '+st(q.b)+'\n'+q.T.join(' ')+'\n').join('\n'));
let edits=[0,2.08,5.04,8.1,11.83,12.81,14.72,16.37,18.87,21.02,22.96,27.21,30];
function draw(time){
 t=time;c.setTransform(s,0,0,s,0,0);c.lineCap='round';c.lineJoin='round';
 let n=edits.findLastIndex(v=>v<=t),p=t-edits[n],dur=edits[n+1]-edits[n];
 let z=1.006+.04*p/dur;
 c.save();c.translate(270,430);c.scale(z,z);c.translate(-270,-430)
 switch(n){case 0:desk();break;case 1:library(p);break;case 2:cactus(p);break;case 3:lapse(p);break;case 4:nerves(p);break;case 5:boss(p);break;case 6:idea(p);break;case 7:desk(true);break;case 8:composer(p);break;case 9:reaction(p);break;case 10:composer(p,true);break;case 11:finale(p);break}
 c.restore()
 for(let [i,k] of [[1,mint],[2,lemon],[3,'#413c68'],[6,lemon],[8,white],[10,mint],[11,white]]){
 let u=(t-edits[i]+.122)/.25;
 if(u>0&&u<1){let x=mix(-560,1100,u);path([x-660,1010,x-405,-80,x+150,-80,x-107,1010],k,null);line([x+144,-80,x-113,1010],7,ink)}
 }
 caption();
}
async function encode(){
 const ff=spawn('ffmpeg',['-hide_banner','-loglevel','error','-y','-f','rawvideo','-pix_fmt','rgba','-s',W+'x'+H,'-r','30','-i','pipe:0','-an','-c:v','libx264','-crf','15','-preset','veryfast','-pix_fmt','yuv420p','-threads','6','-vf','scale=out_color_matrix=bt709:out_range=tv','-color_primaries','bt709','-colorspace','bt709','-color_trc','bt709','-movflags','+faststart','picture.mp4'],{stdio:['pipe','inherit','inherit']});
 let result=once(ff,'exit')
 for(let i=0;i<900;i++){draw(i/30);let buf=canvas.data();if(!ff.stdin.write(buf))await once(ff.stdin,'drain');if(i%150===0)console.log('frame',i)}
 ff.stdin.end();console.log('exit',await result)
}
if(full)encode().catch(err=>{console.error(err);process.exit(1)})
if(!full)
{let times=[5.46,6.25,6.76,27.33],src=createCanvas(270*4,270*16/9*Math.ceil(times.length/4)),ctx=src.getContext('2d');for(let [i,x] of times.entries()){draw(x);ctx.drawImage(canvas,270*(i%4),270*16/9*floor(i/4),270,270*16/9)}fs.writeFileSync(process.env.MCP_HOME+'/../sheet6.png',src.toBuffer('image/png'))}
