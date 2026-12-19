// Original vector inputs for the tier benchmark only. Run with @napi-rs/canvas 1.2.1.
const {createCanvas}=require('@napi-rs/canvas'),fs=require('fs');
const ink='#142739',paper='#fffcf2',red='#ff573d',teal='#1caf9e';
const c=createCanvas(768,1360),g=c.getContext('2d');
g.lineCap='round';g.lineJoin='round';
function p(d,f,s=0,k=ink){const path=new (require('@napi-rs/canvas').Path2D)(d); if(f){g.fillStyle=f;g.fill(path)}if(s){g.strokeStyle=k;g.lineWidth=s;g.stroke(path)}}
function e(x,y,a,b,f,s=0,k=ink){g.beginPath();g.ellipse(x,y,a,b,0,0,Math.PI*2);g.fillStyle=f;g.fill();if(s){g.strokeStyle=k;g.lineWidth=s;g.stroke()}}
function r(x,y,a,b,f){g.fillStyle=f;g.fillRect(x,y,a,b)}
function tr(x,y,z,fn){g.save();g.translate(x,y);g.scale(z,z);fn();g.restore()}
function plane(x,y,z,ang){tr(x,y,z,()=>{g.rotate(ang);p('M-110 -53 L120 0 L-72 52 L-56 11 Z','#ffdc58',8);p('M-56 11 L120 0 L-60 29 L-71 67 Z','#ff9f30',6);p('M-56 11 L120 0 L-110 -53 Z','#fff4a9',6)})}
function bg(i){let grad=g.createLinearGradient(0,0,0,980);grad.addColorStop(0,'#69cbe4');grad.addColorStop(.55,'#c1efed');grad.addColorStop(.89,'#fff0c6');r(0,0,768,1360,grad);
e(559,265,137,137,'#fffdda70');e(559,265,110,110,'#fff6bd');
for(let [x,y,z] of [[-64,350,1],[466,377,.62],[110,175,.42],[330,510,.5]])tr(x+(i-2)*55,y,z,()=>p('M0 0 Q0 -38 65 -44 C92 -134 194 -112 209 -65 Q280 -78 291 -22 Q343 -22 356 0Z','#fffdf1ed'));
for(let k=0;k<2;k++)for(let n=-2;n<13;n++){let x=n*87-i*27,y=666+k*88+Math.sin(n*7.8+i+k*7)*102,h=k?'#79b7c2':'#aad3d1';r(x,y,79,980-y,h);r(x+17,y-16,42,17,h);r(x+64,y,15,980-y,'#5795ac38');for(let a=0;a<3;a++)for(let b=0;b<5;b++)r(x+8+a*18,y+15+b*26,10,14,'#fbf7ce77')}
for(let x=-46;x<880;x+=66){e(x,984,86,65+36*Math.cos(x),'#3e9e93');e(x,1005,66,61+29*Math.sin(x),'#79c494')}
r(0,1028,768,332,'#f9d6a2');r(0,1030,768,46,'#d1b690');for(let y of [1134,1258])r(0,y,768,5,'#e8bf92');
for(let x=-570;x<1380;x+=300)p('M'+(x*.46+207)+' 1030 L'+x+' 1360',null,5,'#e9bd90');
for(let x=12;x<790;x+=205){r(x,804,12,240,'#316879');r(x,813,4,227,'#6e9dad')}
for(let y of [811,938]){r(0,y,768,14,'#316879');r(0,y,768,4,'#96c5be')}
for(let x of [15,754])tr(x,1060,.91,()=>{for(let a=-2;a<3;a++)tr(0,-65,1,()=>{g.rotate(a*.62);p('M0 0 Q-52 -75 0 -140 Q47 -102 0 0','#158e81',4,'#206570');p('M0 0 L0 -92',null,5,'#91cf85')});p('M-60 -83 H60 L45 0 H-45Z','#d66d4b',5,'#a25540');r(-67,-90,134,22,'#fd9665')})}
function person(x,y,z,friend,act){tr(x,y,z,()=>{
if(friend)g.scale(-1,1);e(5,1,159,26,'#915d3e3d');
const arm=(d,a,b)=>{p(d,null,19);e(a,b,16,16,paper,8)};
p('M0 -238 L-52 -135 L-79 -15 M0 -238 L57 -133 L84 -16 M0 -427 L0 -238',null,22);
for(let a of [-79,84]){p('M'+(a-6)+' -13 h38',null,25);e(a+8,-16,26,14,ink)}
if(!friend){p('M0 -431 Q-74 -400 -165 -470 L-155 -430 L-182 -408 Q-60 -355 0 -415Z',red,8)}
if(act===1){arm('M0 -384 Q-55 -357 -111 -248',-111,-248);arm('M0 -385 L88 -303 L204 -415',204,-415)}
else if(act===2){arm('M0 -379 L85 -337 L212 -430',212,-430);arm('M0 -382 L111 -295 L245 -331',245,-331)}
else{arm('M0 -385 L82 -345 L142 -410',142,-410);arm('M0 -379 L-85 -318 L-119 -225',-119,-225)}
p('M-42 -442 Q-7 -422 40 -443 L39 -402 Q0 -386 -44 -408Z',friend?teal:red,8);
e(0,-558,139,130,paper,11);
if(friend){e(-16,-733,31,31,teal,9);p('M-142 -620 Q-128 -723 -19 -720 Q97 -720 125 -620Z',teal,10);p('M-142 -640 Q-22 -675 128 -635 Q151 -612 127 -586 Q16 -621 -140 -588 Q-168 -602 -142 -640Z','#55d6b9',9);
p('M-122 -557 L-27 -554 M49 -554 L62 -554',null,7);for(let a of [10,95])e(a,-550,38,38,paper,7)}
else{p('M-133 -597 Q-121 -667 -43 -683 L-56 -721 L-6 -691 Q39 -736 78 -708 L59 -682 Q122 -679 126 -612 Q69 -609 15 -647 Q16 -619 -32 -600 L-27 -629 Q-70 -591 -133 -597Z',ink,8)}
for(let a of [15,99])e(a,-550,9,16,ink);
e(-48,-503,22,10,'#ffa88f');p('M33 -489 Q59 -464 78 -495',null,8);
})}
for(let i=1;i<=3;i++){
bg(i);if(i===1){person(267,1150,1.11,false,1);plane(537,634,.95,-.19)}
if(i===2){person(538,1150,1.08,true,2);plane(135,569,.9,.18)}
if(i===3){person(201,1136,.885,false,3);person(561,1136,.86,true,3);plane(682,911,.65,-.09)}
fs.writeFileSync('shot'+i+'.png',c.toBuffer('image/png'))}
