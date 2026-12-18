// Renderer only consumes the generated timeline. All shot generators are shared.
const fs=require('fs'),{createCanvas,GlobalFonts}=require('@napi-rs/canvas'),{spawn}=require('child_process'),{once}=require('events');
for(let [font,name] of [['Poppins-ExtraBold','Pop'],['Poppins-SemiBold','Text'],['ArchivoBlack','Wide']])GlobalFonts.registerFromPath(__dirname+'/assets/'+font+'.ttf',name)
const frames=require('./assets/poses.json');
const test=process.argv[2]==='--test', F=30, s=test?1:2, W=s*540,H=s*960, canvas=createCanvas(W,H),c=canvas.getContext('2d')
const plan=test?null:JSON.parse(fs.readFileSync('timeline.json','utf8'))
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
let q,p,u,D,E,warm,index,spin;
const sea='#1d827d',plum='#383659',salmon='#ff9371',ice='#a8edf7',skyblue='#6dcaf0'
function studio(a,b,kind=0){
 bg(grad(a,b,95,780))
 if(kind===1){fade(.19,()=>burst(270,411,36,76,670,t*.092,white,TAU,24))}
 else if(kind===2){starfield(t);for(let k=0;k<9;k++)spark((k*193+35)%540,97+(k*157)%553,6+4*sin(k+t*2),cream,0)}
 else {dots(-10,0,562,186,'#ffffff47',13,2);dots(-10,796,562,190,'#17203513',13,2)}
}
function ring(x,y,r,a=t*1.5){
 for(let k=0;k<6;k++){let b=a+TAU*k/6;spark(x+r*cos(b),y+r*sin(b),6+5*(k%2),k%2?lemon:white,t)}
}
function field(hot=0){
 bg(grad(hot?'#ffb06e':'#62c8f7',hot?'#ffeeb0':'#efffe8',0,584))
 circ(390,184,78,'#fff2a991',null);circ(390,184,58,'#fff59f',ink,3)
 for(let k=0;k<5;k++)cloud((k*201+46+t*7)%750-105,116+((k*157)%202),.73+.24*(k%2))
 for(let k=-1;k<6;k++){
 let x=133*k-p*6;let y=327+80*sin(k*7.4)
 path([x-156,620,x,y,x+215,620],k%2?'#85aecc':'#6aa4b8',ink,3);path([x-34,y+(620-y)*34/156,x,y,x+48,y+(620-y)*48/215,x+10,y+41,x-8,y+52],white,ink,2.3)}
 circ(95,677,485,'#49b698',ink,3,208);circ(532,705,495,'#90db83',ink,3,200)
 for(let k=0;k<8;k++){let x=102*k-104-(p*9)%71,y=554+25*sin(k);tree(x,y,.46+.21*sin(7*k))}
 path([-88,657,'q',272,482,638,625,620,1190,-90,1110],grad('#b1e77c','#5fc4ab',580,900),ink,4);
 for(let k=0;k<22;k++){let x=(k*179+46)%540,y=616+(k*149)%320;line([x-4,y-7,x,y,x+6,y-8],2,sea); if(k%4===0)circ(x-3,y-7,5,white,ink,1.7)}
}
function tree(x,y,z){layer(x,y,0,z,()=>{rect(-8,-112,16,113,tan,ink,4);circ(0,-117,52,'#30a57b',ink,5,77);line([-21,-133,0,-111,20,-152],4);line([0,-110,0,-44],5)})}
function hero(act,m='smile',x=265,y=652,z=1.19,opts={},fn){
 shadow(x+8,y+4,88*z,11*z);
 moveHero(x,y,z,act,cap(.02+.96*u),m,{angle:.045*sin(t*4),look:.31,...opts},j=>{
 const l=2.2*sin(p*5);j[0][1]+=l;j[2][1]+=.55*l;if(fn)fn(j)})
}
function torso(act,m,y=844,z=1.85,opts={},fn){
 moveHero(260,y,z,act,.05+.93*u,m,{angle:.064*sin(t*4),look:.3,...opts},fn)
}
function slip(x,y,text,bg=lemon,ang=-.065,z=1){
 text=text.toUpperCase();font(37,'Wide');let w=min(426,c.measureText(text).width+52)
 layer(x,y,ang,z*E,()=>{rect(-w/2+3,-26,w,68,ink,ink,3,13);rect(-w/2,-32,w,68,bg,ink,4,12);str(text,0,15,37,ink,'Wide','center',0,ink,w-32)})
}
function bubble(x,y,w,h,col=white,angle=-.05){
 layer(x,y,angle,1,()=>{rect(-w/2,-h/2+6,w,h,ink,ink,3,32);rect(-w/2,-h/2,w,h,col,ink,4,32);path([-47,h/2-3,-63,h/2+27,-1,h/2-3],col,ink,4,false)})}
function alarm(x,y,z){
 layer(x,y,.082*sin(19*p),z,()=>{let b=sin(24*p);burst(0,-26,8,83,24,-2.85,ink,2.6,5);rect(-87,21,174,28,lemon,ink,4,6);rect(-68,-90,136,114,orange,ink,5,52);clip(-65,-87,130,107,()=>{path([-32+30*b,-100,2+30*b,-100,50+30*b,30,24+30*b,30],'#ff9973',null)});str('!',0,7,95,white,'Wide','center',3)})}
function ideaBulb(x,y,z){layer(x,y,.12*sin(p*4),z,()=>{burst(0,0,9,78,15+6*sin(p*7),p*.4,ink,TAU,4)
 circ(0,-12,59,lemon,ink,5);line([-20,-23,0,24,20,-23],4);rect(-24,33,48,40,pale,ink,5,9);line([-23,52,20,54],4);circ(-23,-32,11,white,null,0,17,-.7)})}
function raining(){
 studio('#4d4984','#a6b8ed',2)
 for(let i=0;i<43;i++){let y=(p*413+i*91)%1056-50,x=(kmod(i*157-p*128,650))-40;line([x,y,x-7,y+20],3,'#d8f1ff78')}
}
const kmod=(x,m)=>(x%m+m)%m;
function confetti(y=400){for(let i=0;i<50;i++){let a=3.9+i*4.55,f=cap(p/2.5),x=270+cos(a)*(30+f*(280+i%10*17)),h=y+sin(a)*f*570-238*f+650*f*f;layer(x,h,p*5+i,1,()=>rect(-6,-3,13,7,[lemon,mint,pink,orange,pale][i%5],ink,1.3))}}
function tick(x,y,z,col=white){
 layer(x,y,-.14,z,()=>line([-25,-5,-8,17,29,-24],12,col))
}
function arrowHead(x,y,a,z=1,f=orange){layer(x,y,a,z,()=>path([17,0,-13,-17,-10,18],f,ink,3))}
function loopArrow(x,y,r,a,z,f){
 layer(x,y,a,z,()=>{let b=2.32;for(let [w,col] of [[22,ink],[14,f]]){c.beginPath();c.arc(0,0,r,0,b);c.strokeStyle=col;c.lineWidth=w;c.stroke()}arrowHead(r*cos(b),r*sin(b),b+1.56,1.5,f)})
}
function smartphone(x,y,z,a){
 layer(x,y,a,z,()=>{rect(-20,-38,40,76,blue,ink,4,7);rect(-14,-32,16,24,pale,ink,2.2,4);for(let v of [-26,-15])circ(-6,v,3.6,ink)})
}
function book(x,y,z,ang){
 layer(x,y,ang,z,()=>{path([-85,-54,-37,-62,0,-44,38,-65,87,-51,82,47,0,68,-82,46],white,ink,3);path([-93,-45,-57,-52,0,-34,51,-53,93,-47,90,54,0,76,-90,54],teal,ink,5);
 line([0,-34,0,73],4);line([-73,-29,-21,-20],3,cream);line([-74,-20,-43,-14],3,cream);
 spark(50,4,17,lemon);rect(-10,66,8,35,orange,ink,2)
 let v=(p*.76)%1;if(v<.38){let a=PI*v/.38,x=76*cos(a);path([0,-40,x*.58,-49-36*sin(a),x,-52-30*sin(a),0,-34],cream,ink,2)}})}
function page(x,y,z,angle){layer(x,y,angle,z,()=>{rect(-84,-99,170,208,orange,ink,4,8);rect(-89,-107,167,201,white,ink,4,8);for(let k=0;k<7;k++)line([-68,-75+22*k,61,-75+22*k],2,pale);line([-54,-103,-54,89],2,pink)})}
function pen(x,y,a,z=1){layer(x,y,a,z,()=>{rect(-8,-114,16,99,lemon,ink,3,4);path([-8,-16,0,0,8,-16],tan,ink,3);rect(-8,-122,16,18,pink,ink,3,3);line([-7,-98,7,-98],3)})}
function table(){rect(-50,555,670,470,grad('#f5c794','#dc935d',540,880),ink,4);for(let i=0;i<5;i++)line([-50,616+i*85,600,616+i*85],2,'#b5784e')}
function plantIcon(z){
 layer(269,550,0,z,()=>{
 let h=26+232*smooth(go(u,.06,.84));let k=sin(t*3)*8;
 line([0,0,'q',-10,-h*.55,k,-h],9,ink);line([0,0,'q',-10,-h*.55,k,-h],4.4,teal)
 for(let i=0;i<5;i++){
 let f=cap((u-.12*i)*4);if(f<=0)continue;
 layer(-2,-h*(.21+.162*i),i%2?-.85:.92,f,()=>{path([0,0,'q',-65,-54,0,-103,'q',57,-47,0,0],i%2?'#82dc62':mint,ink,4);line([0,-2,0,-64],2)})}
 let bloom=back(go(u,.6,.95));
 if(bloom>.04)layer(k,-h-10,u*1.4,bloom,()=>{for(let i=0;i<7;i++)layer(0,0,i*TAU/7,1,()=>circ(0,-32,18,lemon,ink,3,27));circ(0,0,24,orange,ink,4);ring(0,0,90)})
 path([-96,0,96,0,71,105,-75,105],orange,ink,5);rect(-109,-10,218,33,'#ffc084',ink,5,8);line([-66,42,-59,82],6,cream);shadow(0,112,113,10)
 })}
function calendar(){
 studio('#56bfba','#e6f8cc');let x=271,y=336,g=cap(u*1.33)
 layer(x,y,-.04+.03*sin(p*3),.84+E*.16,()=>{
 rect(-194,-136,394,321,ink,ink,5,21);rect(-200,-144,398,314,white,ink,5,21)
 rect(-200,-144,398,73,orange,ink,5,16);for(let k=-1;k<2;k++)rect(151*k-9,-165,18,44,cream,ink,4,8)
 for(let i=0;i<21;i++){
 let a=i%7,b=floor(i/7),h=-163+54*a,v=-26+57*b,j=back(go(g*21,i,i+1));
 rect(h-20,v-21,43,43,j>0?'#b9f4d7':cream,ink,2,7)
 if(j>0)tick(h,v+1,.57*j,sea);else str(i+1+'',h,v+7,19,ink,'Text')
 }
 let flap=(p*1.8)%1
 if(p<.48){layer(-178+flap*680,38+flap*200,flap*2,1,()=>page(0,0,1,0))}
 })
 hero('fist-pump','joy',151,670,.78,{look:.8});spark(422,545,18+4*sin(t*7));spark(364,568,9,white)
}

function display(k){
 const m=q.vibe<-.018?'worried':'smile',l=warm?lemon:mint, bob=sin(p*5),osc=cos(p*4)
 switch(k){
 case 'phone':{
  studio(ice,'#bff1ce')
  let f=smooth(go(p,.15,.56)),x=78+3*bob,y=-186+14*(1-f)+2*osc;
  torso('hold-pose',p<.4?'o':m,898,1.94,{down:.64,look:.75,angle:.12+.05*bob},j=>limb(j,2,5,6,x,y,1,57))
  smartphone(249+x*1.94,896+y*1.94-20,1.91,.12+.04*osc)
  layer(273,165+6*bob,-.046,E,()=>{
   bubble(0,0,360,126,white,0);circ(-129,0,34,blue,ink,3)
   circ(-129,-8,10,white,null);circ(-129,13,19,white,null,0,10)
   if(q.quote)str(q.quote,35,11,37,ink,'Pop','center',0,ink,187)
   else for(let i=0;i<3;i++)circ(-28+i*51,5-9*sin(p*6-i),13,teal)
   circ(154,-57,29,orange,ink,4);str('1',154,-46,31,white)
  });break}
 case 'chat':{
  studio('#ffcf95','#ffebe0');shadow(270,665,229)
  hero('listen-nod',m,122,662,1.03,{look:.95})
  hero('wave','smile',392,662,1.085,{look:-.97,boss:true})
  layer(286,216+8*bob,-.036,E,()=>{bubble(0,0,331,125,white,0)
   if(q.quote)str(q.quote,0,14,45,ink,'Pop','center',0,ink,296)
   else for(let i=0;i<3;i++)circ(-46+i*46,6-9*sin(p*6-i),11,orange)})
  break}
 case 'rewind':{
  studio('#49477a','#c4a7fa',2);let h=272,w=435;
  for(let j=0;j<6;j++){let z=(j+p*.79)%6;
   circ(h,w,z*72,null,'#ffffff66',z*1.45)}
  for(let j of [0,1])loopArrow(h,w,203,-p*2.37+j*PI,1,j?lemon:mint)
  layer(h,w+28,-.07*bob,.80,()=>hero('nervous-fidget','worried',0,146,1.15,{sweat:true,look:osc}))
  for(let j=0;j<2;j++)path([264+43*j,122,264+43*j,166,230+43*j,144],white,ink,3)
  break}
 case 'brain':{
  studio('#6766a1','#d4c7ff',2)
  torso('think',m,992,1.86,{look:.09,angle:-.07+.055*bob,down:-.85})
  for(let i=0;i<2;i++)circ(307+30*i,374-35*i,8+i*5,white,ink,2.7)
  layer(270,246+9*bob,-.03+.063*osc,E,()=>{
   for(let j of [-1,1]){
    c.save();c.scale(j,1)
    path([0,-53,'c',6,-97,63,-93,68,-58,'c',102,-60,116,-30,108,-10,'c',142,8,121,56,94,53,'c',87,82,57,82,45,73,'c',31,104,0,79,0,64,0,-53],pink,ink,5)
    for(let a of [[40,-26,'q',33,-55,68,-58],[94,53,'q',60,48,74,21],[45,73,'q',52,37,27,48],[1,10,'q',42,23,46,-9],[108,-10,'q',91,-25,74,-4]])line(a,4)
    let ax=33+16*sin(p*5+2*j);spark(74,ax-40,9,white,t);c.restore()
   }burst(0,0,12,145,15+6*bob,.1,lemon,TAU,5)
  });break}
 case 'storm':{
  raining()
  torso('surprised','scared',888,1.8,{angle:.08*sin(p*10),sweat:true,look:.3*sin(7*p),down:-.54})
  alarm(274,227,1.02*E);break}
 case 'puzzle':{
  studio('#ffd385','#fff0c2',1)
  torso('scratch-head',m==='smile'?'o':m,889,1.88,{angle:osc*.13,look:sin(p*3)*.75,down:-.6})
  for(let i=0;i<3;i++){let x=126+151*i;layer(x,217-56*(i%2)+11*sin(i+p*5),.34*(i-1)+.11*bob,back(go(p,.085*i,.085*i+.28)),()=>str('?',0,40,i===1?167:106,[mint,orange,pale][i],'Wide','center',9))}
  break}
 case 'lens':{
  studio('#9ce9e2',cream)
  torso('hands-on-hips','focused',924,2.13,{look:.72,angle:-.055,behind:true},j=>limb(j,2,5,6,62,-197,1))
  let x=317+16*osc,y=331+9*bob
  line([x+35,y+55,x+93,y+164],30);line([x+35,y+55,x+93,y+164],17,orange);
  circ(x,y,83,'#d9f9ff91',ink,9);circ(x,y,72,null,white,4);circ(x-6+8*osc,y+3,15,ink,null,0,21);circ(x-10+8*osc,y-5,4,white,null)
  line([x-50,y-30,'q',x-46,y-46,x-27,y-54],8,white)
  spark(x+66,y-77,15+3*bob);break}
 case 'night':{
  studio('#22284e','#716688',2)
  rect(38,108,459,365,'#273f72',ink,6,16);clip(46,114,442,350,()=>{starfield(t);circ(394,195,47,cream,null);circ(413,179,40,'#273f72',null);cloud(116+p*7,247,.92,'#657da7');
  for(let j=0;j<9;j++){let h=329+38*cos(5*j);rect(42+54*j,h,54,202,'#42486e',ink,2);for(let i=0;i<3;i++)rect(56+j*54,h+12+i*33,12,17,i===1?lemon:salmon,null)}})
  rect(260,109,15,266,'#a28585',ink,4)
  rect(21,371,496,441,tan,ink,5,37);rect(62,411,413,255,white,ink,5,55)
  
  layer(270,501,.05*sin(p*3),1.72,()=>head(0,0,0,m,{look:sin(p*3),blink:q.vibe>.03&&u>.55}))
  path([-60,629,'q',215,554,601,633,599,1069,-34,1072],blue,ink,5);line([-45,659,'q',222,588,578,660],13,ice)
  for(let i=0;i<16;i++)spark(58+i%5*109,697+floor(i/5)*74,8,pale)
  clock(122,186,.86,1+p*3);break}
 case 'clock':{
  studio('#ffe5b3','#ff9874',1)
  clock(270,252,2.12*E,2+9*p);hero('check-watch','worried',258,685,.87,{down:.73,look:.7,angle:.09*bob});break}
 case 'stop':{
  studio('#ff836a','#ffdd9b',1)
  hero('stop-hand','focused',254,662,1.15,{look:0})
  layer(276,161,.071*osc,E,()=>{circ(0,0,72,orange,ink,5);circ(0,0,59,white,ink,3)
   for(let a of [-1,1])rect(a*18-10,-31,20,62,ink,ink,2,5)});break}
 case 'breath':{
  field(0);let d=sin(PI*u)
  for(let j=0;j<4;j++)circ(270,428,114+d*104+27*j,null,'#ffffff98',3)
  hero('calm-breathe','smile',270,649,1.33,{blink:true,angle:-.11*d,look:0},j=>{j[0][1]-=8*d;j[2][1]-=6*d})
  for(let j=0;j<5;j++)layer((p*129+j*139)%673-65,246+cos(j*2.56+p)*123+39*j,p*1.9+j,1,()=>path([-16,0,'q',-3,-23,17,0,'q',1,20,-16,0],mint,ink,2));break}
 case 'light':{
  studio('#ffcd62','#fff5c9',1)
  hero('idea',u<.28?'o':'joy',210,669,1.2,{look:.92,down:-.74});ideaBulb(352,198+6*bob,1.08*back(go(u,.09,.36)));ring(350,186,108)
  break}
 case 'note':{
  bg(grad('#f5c48b','#d6925a'))
  for(let i=0;i<9;i++)line([-35,i*128+12,577,i*128-54],3,'#ba825b')
  layer(264,395,-.107,2.26,()=>{
   page(0,0,1,0)
   let f=go(u,0,.89)*4
   for(let i=0;i<4;i++){let y=-66+44*i,g=cap(f-i);rect(-72,y-10,15,16,cream,ink,1.6,3)
    if(g>.15)tick(-65,y-2,.25*ease((g-.15)*5),teal)
    let txt=(i===1?(q.quote||q.word):'')
    if(txt){clip(-50,y-18,109*g,28,()=>str(txt,2,y+1,15,ink,'Pop','center',0,ink,102))}
    else for(let j=0;j<2;j++)line([-42,y+9*j-6,-42+g*(95-j*27),y+9*j-6],3,j===0?blue:sea)
   }
   let h=min(f,3.999);pen(-46+102*(h%1),-65+44*floor(h)+3*sin(76*p),.59+.04*bob,.74)
  });mug(63,158,1.6);break}
 case 'book':case 'coffee':{
  room();let reading=k==='book',d=sin(u*PI)**2;
  let hx=reading?41:66-24*d,hy=reading?-168:-151-72*d
  torso('hold-pose',reading?'focused':'smile',886,1.79,{look:.33,angle:.08*bob,down:.86,blink:!reading&&d>.78},j=>{limb(j,2,5,6,hx,hy,1,56);limb(j,2,3,4,reading?-46:-64,-165,-1,56)})
  table()
  if(reading){book(269,536+5*bob,1.53,-.042+.04*bob);mug(470,610,1.03)}
  else{mug(257+(hx-20)*1.79,892+hy*1.79,1.79,lemon);page(105,606,.64,-.63);pen(96,625,.66,.78)}
  break}
 case 'calendar':calendar();break
 case 'grow':{field();plantIcon(.99);for(let i=0;i<5;i++){let a=(p*.96+i*.22)%1;fade(1-a,()=>circ(81+352*a,359-102*sin(PI*a)+37*i,5,white,null))}break}
 case 'run':{
  field()
  rect(-90,602,740,342,'#eb9363',ink,4);for(let i of [621,698,811])line([-40,i,602,i],5,cream)
  for(let i=0;i<6;i++)line([i*155-(p*307)%155,658,i*155+47-(p*307)%155,658],5,white)
  let f=TAU*p*1.78,r=cos(f),x=234+68*u,h=sin(2*f),pos=motion('hold-pose',u);
  let dy=9*h;pos[1]=[0,-125+dy];pos[2]=[28,-208+dy];pos[0]=[46,-247+dy];
  for(let j=0;j<2;j++){
   let a=f+j*PI;limb(pos,1,7+2*j,8+2*j,77*cos(a)-9,-9-58*max(0,-sin(a)), -1,77);
   let arm= -cos(a);pos[j?5:3]=[25+66*arm,-167+dy-9*arm*arm];pos[j?6:4]=[71+67*arm,-177+dy-43*arm]
  }
  shadow(x,662,98-h*12);layer(x,661,0,1.24,()=>actor(pos,'smile',{angle:.08,look:.84}))
  for(let i=0;i<5;i++){let g=(p*2+i*.23)%1;fade(1-g,()=>circ(x-52-167*g,642-sin(g*PI)*38,g*32,cream,ink,2))}
  break}
 case 'stairs':{
  field()
  for(let j=0;j<6;j++){let x=-15+104*j,y=666-43*j;rect(x,y,106,550,j%2?teal:mint,ink,4);rect(x-3,y-8,111,17,white,ink,3,5)}
  let h=go(u,.06,.93)*3.999,idx=floor(h),r=h-idx,g=smooth(r),a=idx+g,b=sin(PI*r);
  let pos=motion('hands-on-hips',u);pos[1]=[0,-115];pos[2]=[17,-198];pos[0]=[23,-237];
  for(let j=0;j<2;j++){
   let adv=j===idx%2,step=adv?smooth(go(r,0,.64)):smooth(go(r,.4,1)),f=step-g
   limb(pos,1,7+2*j,8+2*j,(f*104+(j?17:-17))/.9,(-5-43*f-25*sin(PI*step))/.9,-1,72)
   let d=(j?1:-1)*cos(h*PI);pos[j?5:3]=[19+d*48,-150];pos[j?6:4]=[59+d*58,-160-d*41]
  }
  layer(36+104*a,657-43*a,0,.94,()=>actor(pos,'smile',{look:.91,angle:-.078}))
  for(let j=0;j<=idx;j++)tick(36+104*j,701-43*j,.62,ink)
  break}
 case 'peak':case 'win':{
  field(k==='peak'?1:0)
  if(k==='peak'){
   path([-98,956,149,570,365,570,688,1000],purple,ink,5);path([41,742,149,570,365,570,509,762,361,671,281,760,227,673,155,731,146,677],white,ink,5)
   line([353,563,353,175],9);circ(353,167,10,lemon)
   path([353,179,'q',404,152+9*osc,483,181+10*bob,450,230,495,271+12*bob,'q',417,249,353,272],orange,ink,4)
   spark(401,219,19,lemon)
   hero('fist-pump','joy',225,562,1.05,{angle:-.14,look:.7})
  }else{hero('cheer','joy',261,660-67*sin(PI*cap(u*1.6)),1.23,{angle:-.12});confetti();ring(270,365,195)}
  break}
 case 'train':{
  studio('#ffa77e','#ffe687',1)
  let d=.5-.5*cos(p*6),y=288-91*d
  hero('hold-pose',d>.5?'joy':'focused',270,666,1.1,{sweat:true},j=>{for(let a of [-1,1])limb(j,2,a<0?3:5,a<0?4:6,a*76,(y-666)/1.1,-a,118)})
  rect(89,y-8,362,16,pale,ink,4,8)
  for(let i of [-1,1]){rect(250+i*162,y-63,40,126,blue,ink,5,11);rect(255+i*202,y-42,32,84,plum,ink,5,10)}
  break}

 case 'work':{
  room()
  torso('type-at-desk','focused',683,1.54,{look:.6,down:.85})
  table();mug(80,593,1.22)
  layer(316,539,.01*bob,1,()=>{rect(-140,-118,275,172,blue,ink,5,15);circ(-2,-35,23,white,ink,4);rect(-156,46,304,16,pale,ink,4,7)})
  envelope(257,185,.87+.12*bob,-.08);break}
 case 'sad':{
  raining();hero('sad-slump','pain',269,660,1.38,{angle:.21,sweat:true,down:.83});cloud(267,180+7*bob,1.47,'#2b3059')
  path([266,175,221,232,253,232,244,273,307,211,276,211,293,175],lemon,ink,4);break}
 case 'money':{
  studio('#66c89b','#d6f59c',1)
  for(let i=0;i<4;i++){let n=2+4*i,x=85+i*120;
   for(let j=0;j<n;j++){let h=go(p,.052*(j+i*4),.052*(j+i*4)+.4);if(h>0)layer(x,638-j*27-524*(1-ease(h)),0,1,()=>{rect(-53,-15,106,26,orange,ink,3);circ(0,-18,53,lemon,ink,3,14)})}}
  layer(165,277+12*bob,osc*.09,E,()=>{circ(0,0,83,lemon,ink,5);circ(0,0,66,null,tan,4);str('$',0,36,102,ink,'Wide');spark(57,-70,24,white)})
  break}
 case 'park':field();hero('open-arms-welcome','joy',270,665,1.29,{blink:true,look:0});ring(261,381,202);break
 case 'wave':field(1);hero('wave','joy',258,665,1.42,{look:.19,angle:.1*bob});ring(258,381,192);break
 case 'point':{
  studio(warm?'#ffa264':blue,cream);hero('present','smile',219,661,1.22,{look:.55})
  slip(279,143,q.quote||q.word,lemon);break}
 case 'balance':{
  studio('#a8e3ef','#ffe0ab')
  hero('shrug','o',268,667,1.05,{look:osc})
  layer(270,281,.21*bob,E,()=>{line([-165,0,165,0],8);for(let i of [-1,1]){
   line([i*143,-4,i*143,-43],4);rect(i*143-59,-42,118,16,white,ink,4,6)
   circ(i*143,-81,38,i===1?mint:orange,ink,4);if(i===1)tick(i*143,-81,.8,ink);else str('×',-143,-63,56)}})
  break}
 default:throw Error('Unknown scene '+k)
 }
}
function caption(){
 const capline=plan.captions.find(x=>t>=x.a&&t<x.b);if(!capline)return;
 const {i,j,a}=capline,chunk=plan.words.slice(i,j),txt=chunk.map(w=>w.w.toUpperCase())
 font(41,'Pop');let size=min(41,41*420/c.measureText(txt.join(' ')).width)
 font(size,'Pop');let widths=txt.map(w=>c.measureText(w).width),gap=c.measureText(' ').width+2;
 let x=-(widths.reduce((a,b)=>a+b,0)+(txt.length-1)*gap)/2
 let active=max(0,chunk.findLastIndex(w=>w.a<=t+.033))
 layer(261,744+5*(1-ease((t-a)/.15)),0,.961+.039*back((t-a)/.137),()=>{
   txt.forEach((w,h)=>{let y=active===h?-3*sin(PI*cap((t-chunk[h].a)/.17)):0,cx=x+widths[h]/2;str(w,cx,y+4,size,ink,'Pop','center',9,ink);str(w,cx,y,size,active===h?lemon:white,'Pop','center',8,ink);x+=widths[h]+gap})
 })
}
function draw(now,shot,n){
 t=now;index=n;q=shot;D=q.end-q.at;p=max(0,t-q.at);u=cap(p/D);E=.06+.94*back(p/.35);warm=plan?plan.mood==='upbeat':n%2===0;
 c.setTransform(s,0,0,s,0,0);c.lineCap='round';c.lineJoin='round';
 let z=1.008+.066*(n%2?1-u:u)+.018*ease(go(p,0,.45)),tx=5*(2*u-1)*sin(2*n)
 layer(270+tx,417,0,z,()=>{c.translate(-270,-417);display(q.scene)})
 let next=plan?.shots[n+1],cut=u>.5?n+1:n,dt=u>.5?t-q.end:p
 if(cut!==0&&cut%3!==2&&abs(dt)<.134&&(next||u<=.5)){
  let x=mix(-626,1166,go(dt,-.134,.134));
  path([x-622,999,x-390,-78,x+164,-78,x-65,999],cut%2?cream:mint,null)
  line([x+165,-78,x-65,999],8);line([x+144,-78,x-86,999],11,orange)
 }
 if(plan){
  if(t<.17)fade(1-ease(t/.17),()=>bg(cream))
  if(t>plan.seconds-.22)fade(smooth(go(t,plan.seconds-.22,plan.seconds)),()=>bg(cream))
  caption()
 }
}
async function run(){
 const ff=spawn('ffmpeg',['-hide_banner','-loglevel','error','-y','-f','rawvideo','-pix_fmt','rgba','-s',W+'x'+H,'-r',String(F),'-i','pipe:0','-i','sound.wav','-map','0:v','-map','1:a','-c:v','libx264','-crf','16','-preset','veryfast','-pix_fmt','yuv420p','-threads','6','-vf','scale=out_color_matrix=bt709:out_range=tv','-color_primaries','bt709','-colorspace','bt709','-color_trc','bt709','-c:a','aac','-b:a','224k','-af','alimiter=limit=0.821:attack=5:release=65:level=0:latency=1','-movflags','+faststart','film.mp4'],{stdio:['pipe','inherit','inherit']})
 const result=once(ff,'exit')
 for(let i=0;i<Math.round(plan.seconds*F);i++){
   const now=i/F, n=plan.shots.findLastIndex(x=>x.at<=now);draw(now,plan.shots[n],n)
   if(!ff.stdin.write(canvas.data()))await once(ff.stdin,'drain')
 }
 ff.stdin.end();const [code]=await result;if(code)throw Error('Encoding failed '+code)
}
if(test){
 let names=fs.readFileSync(__dirname+'/catalog.tsv','utf8').trim().split(/\r?\n/).map(v=>v.split('\t')[0])
 let sheet=createCanvas(1080,Math.ceil(names.length/6)*320),d=sheet.getContext('2d')
 names.forEach((scene,i)=>{let sample={at:0,end:2.8,word:'SAMPLE',quote:'',vibe:-.1,scene}
 for(let m=0;m<7;m++)draw(.13+.399*m,sample,i)
 draw(1.43,sample,i)
 let x=i%6*180,y=floor(i/6)*320
 d.drawImage(canvas,0,0,W,H,x,y,180,320);d.fillStyle=ink;d.font='16px Pop';d.fillText(scene,x+8,y+302)})
 fs.writeFileSync('review/atlas.jpg',sheet.toBuffer('image/jpeg',89))
}else run().catch(e=>{console.error(e);process.exitCode=1})
