import {paint,sides,joint,surface} from './sculpt.js';
import {face} from './face.js';
const {exp,sin,cos,PI,abs}=Math;
const ivory=paint('secondary','#ffe8c0',.85);
const foot=paint('boot','#683826',.82);
const gold=paint('accent','#ffbe52',.37,.54);
const pit=(x,y,w,h)=>exp(-((x/w)**2+(y/h)**2));

export function woodland(rig){
 const {id,root,body,head,arms,loft,cord}=rig,fox=id==='moro';
 const fur=paint('primary',fox?'#e65a1e':'#76a946',.91,0,{sheen:.32,sheenColor:ivory.color});
 loft(body,fur,[[.08,0,0],[.13,.32,.3],[.29,.5,.395],[.53,.46,.38],[.81,.354,.31],[1.04,0,0]],
  (x,y,z)=>[x,y,z,.53+.47*sin(y*3)-.12*pit(abs(x)-.416,y-.495,.07,.28)]);
 loft(body,ivory,[[.14,0,0,0,.16],[.28,.286,.21,0,.211],[.51,.26,.16,0,.24],[.72,.13,.08,0,.28],[.79,0,0,0,.2]],
  (x,y,z)=>[x*(.95+.046*sin(y*47)),y,z,.72+.28*sin(y*4)]);
 for(const [i,s] of sides.entries()){
  const x=.237*s;
  loft(root,fox?foot:gold,[[0,0,0,x],[.01,.15,.196,x,.119],[.067,.2,.251,x,.14],[.133,.192,.24,x,.126],[.22,.15,.162,x,.035],[.296,0,0,x]],
   (u,y,z)=>[u,y,z-.089*s*(.23-s*u)-(fox&&z>.22?.024*pit(abs(u-x)-.062,y-.098,.015,.07):0),.61+.39*sin(12*y)],44,18);
  const wrist=surface(loft(arms[i],fur,[[.282,0,0,s*.447,.245],[.338,.104,.124,s*.492,.213],[.536,.142,.166,s*.504,.089],[.746,.115,.12,s*.427,.019],[.844,0,0,s*.37]],
    (x,y,z)=>[x,y,z,.62+.38*sin((y-.15)*5)],28,20));
  if(fox)for(const d of [-.03,.03]){
    const x=s*.478+d;
    cord(arms[i],foot,[wrist(x,.324),wrist(x,.345),wrist(x,.362)],.006,5,.45);
  }
 }
 // Muzzle, cheek shelf and recessed sockets share one continuous surface.
 const profile=surface(loft(head,fox?fur:ivory,[[.735,0,0],[.787,.358,.286],[.906,.618,.457],[1.054,.754,.525],[1.254,.696,.557],[1.49,.599,.493],[1.69,.382,.316],[1.775,0,0]],
 (x,y,z,a,v)=>{
   const cheek=abs(x),socket=pit(cheek-.255,y-1.197,.124,.142);
   const snout=pit(x,y-1.07,.233,.14);
   if(z>0)z+=(.036*pit(cheek-.355,y-1.076,.22,.14)-.052*socket+snout*(fox?.108:.027))*cos(a);
   const t=.67+.33*sin(v*PI)-.3*socket+.016*sin(a*95+13*sin(8*v))*cos(v*18);
   const tint=z>0?pit(cheek-.363,y-1.07,.153,.102):0;
   return [x,y,z,[t,t-.16*tint,t-.18*tint]];
 },112,66));
 const muzzle=fox?moro(rig,fur,profile):profile;
 if(!fox)nori(rig,fur);
 face(rig,1.196,profile,muzzle);
}

function moro({head,body,loft,cord,skin,detail},fur,profile){
 const velvet=paint('accent','#a63725',.78);
 const ear=paint('inner','#ffa379',.89);
 const tail=joint(body,'moro-tail',.34,.307,-.233);
 loft(tail,fur,[[.145,0,0,.28,-.14],[.27,.235,.18,.43,-.29],[.52,.29,.236,.525,-.356],[.736,.18,.165,.65,-.38],[.859,0,0,.69,-.4]],
  (x,y,z,a,v)=>[x,y,z,[.51+.46*v,.26+.74*v,.29+.69*v]]);
 loft(tail,ivory,[[.557,0,0,.522,-.35],[.686,.231,.205,.601,-.37],[.813,.164,.158,.69,-.39],[.957,.051,.074,.729,-.384],[1.011,0,0,.683,-.355]],
  (x,y,z,a,v)=>[x,y+.039*sin(9*a+4*v)*sin(PI*v)**2,z,.68+.32*v],58,23);
 const muzzle=surface(loft(head,ivory,[[.756,0,0,0,.101],[.846,.474,.198,0,.315],[.957,.68,.216,0,.392],[1.016,.666,.201,0,.428],[1.081,.481,.128,0,.513],[1.115,.237,.072,0,.556],[1.14,0,0,0,.546]],
  (x,y,z)=>[x,y-.028*pit(abs(x)-.255,y-1.115,.143,.067),z-.502*x*x+.032*pit(x,y-1.081,.178,.11)+.012*pit(abs(x)-.093,y-1.047,.064,.042)],68,30));
 for(const s of sides){
  // Cupped ears have an independent pivot and an inset, surface-fitted concha.
  const earJoint=joint(head,s<0?'moro-left-ear':'moro-right-ear',s*.438,1.515,.002);
  const tip=s>0?2.015:2.079;
  const outer=surface(loft(earJoint,fur,[[1.288,0,0,s*.429],[1.44,.241,.179,s*.419],[1.591,.264,.154,s*.459],[1.732,.177,.11,s*.533],[tip-.054,.056,.055,s*.618],[tip,0,0,s*.636]],
    (x,y,z,a,v)=>[x,y,z-.099*pit(a,v-.56,.93,.245)-.084*v,.76+.24*v],52,38));
  for(const [m,rise,scale] of [[velvet,.005,1],[ear,.01,.76]]){
    skin(earJoint,m,14,18,(u,v)=>{
      const y=1.51+(tip-1.597)*v*scale;
      const t=(y-1.51)/(tip-1.597);
      const x=s*(.458+.165*t)+(u-.5)*.35*scale*sin(PI*v)**.55*(1.36-v);
      return [...outer(x,y,rise),.57+.38*v];
    },false);
  }
  // Vary each lock's root, bend and direction to break up the cheek silhouette.
  for(let j=0;j<5;j++){
    const y=.902+j*.05,reach=.803-.045*cos(j*1.5);
    loft(head,j>2?fur:ivory,[[y-.106,0,0,s*.4,.262],[y-.064,.151,.109,s*.518,.233],[y,.168,.13,s*.609,.164],[y+.047,.101,.078,s*.697,.123],[y+.093,0,0,s*reach,.054]],
      (x,y,z,a,v)=>[x,y,z+sin(v*PI)*.067-.022*j,.72+.28*v],20,13);
  }
  cord(head,ivory,[profile(s*.167,1.438),profile(s*.224,1.453),profile(s*.282,1.442)],.019,11,.44);
 }
 for(let i=-2;i<=2;i++){
   loft(head,fur,[[1.539,0,0,i*.06,.26],[1.691,.086,.088,i*.067,.178],[1.762,.07,.081,i*.068-.043,.121],[1.87-.032*abs(i),0,0,i*.059-.142,.137]],
    (x,y,z,a,v)=>[x,y,z,.73+.27*v],16,11);
 }
 if(detail>.6)for(const s of sides)for(let j=0;j<5;j++)for(let i=0;i<6;i++){
   const x=.334+i*.038+.009*sin(i+3*j),y=1.339+j*.037-.32*(x-.334)-.59*(x-.334)**2;
   const [,,z]=profile(s*x,y);
   loft(head,fur,[[y-.069,0,0,s*(x+.044),z+.021],[y-.023,.021,.021,s*x,z],[y+.053,0,0,s*(x-.028),z-.037]],
     (x,y,z,a,v)=>[x,y,z,.84+.16*v],7,5);
 }
 return muzzle;
}

function nori({head,arms,skin,cord,bead,detail},fur){
 const deep=paint('fern','#397857',.57),lime=paint('bud','#bfda4b',.57),pollen=paint('pollen','#ffe398');
 function leaf(parent,m,start,end,width,arch,twist,canopy=false){
  const [x,y,z]=start,[dx,dy,dz]=end.map((v,i)=>v-start[i]),len=Math.hypot(dx,dz);
  function point(w,v,offset){
    const r=width*sin(PI*v)**.76*(1.12-.22*v);
    const cross=w*r*(1+.035*sin(24*v+w*4));
    const h=arch*sin(PI*v)+twist*cross-abs(cross)*.44;
    const t=canopy?sin(PI*.5*v):v;
    const rise=canopy?1-cos(PI*.5*v):v;
    const a=Math.atan2(dy*(canopy?PI*.5*t:1)+PI*arch*cos(PI*v),len*(canopy?PI*.5*(1-rise):1));
    const radial=t-offset*sin(a)/len;
    return [x+radial*dx-cross*dz/len,y+rise*dy+h+offset*cos(a),z+radial*dz+cross*dx/len];
  }
  // Return under each blade along a thin arched underside. Veins share the surface formula.
  skin(parent,m,20,18,(u,v)=>{
    const a=2*PI*(u-.5),w=sin(a),thickness=.012*cos(a)*sin(PI*v);
    const tint=.61+.27*v+.11*abs(w)+.045*cos(v*32+abs(w)*6);
    return [...point(w,v,thickness),[tint,tint+.018,tint-.096]];
  });
  const vein=(w,v)=>point(w,v,.012*Math.sqrt(1-w*w)*sin(PI*v)+.001);
  cord(parent,lime,Array.from({length:13},(_,i)=>vein(0,i*.08)),.0055,18,.27);
  if(detail>.6)for(const s of sides)for(let j=0;j<3;j++){
    const f=.217+j*.159;
    cord(parent,lime,[vein(0,f),vein(.348*s,f+.08),vein(.711*s,f+.19)],.0028,6,.23);
  }
 }
 for(let j=0;j<14;j++){
  const a=2*PI*j/14,x=sin(a),z=cos(a),front=Math.max(0,z);
  const stagger=.018*(j%2);
  leaf(head,j%2?deep:fur,[0,1.802+stagger,0],[x*(.842+.048*sin(a*3)+stagger),.862+.576*front**2+.146*x**4,z*(.69+stagger)],.246,.067,-.156,true);
 }
 const crown=joint(head,'nori-crown',0,1.788,0);
 for(let j=0;j<7;j++){
  const a=2*PI*j/7+.2;
  leaf(crown,j%2?lime:fur,[0,1.834,0],[.604*sin(a),1.503+.096*cos(a),.49*cos(a)],.189,.142,-.226);
 }
 const sprout=joint(crown,'nori-sprout',0,1.81,0);
 cord(sprout,deep,[[0,1.71,0],[.071,1.929,.019],[.045,2.016,.014]],.029,15,.54);
 leaf(sprout,fur,[.061,1.95,0],[-.407,2.109,.038],.148,.08,1.05);
 leaf(sprout,lime,[.061,1.973,0],[.381,2.036,-.066],.114,.064,1.01);
 for(const [i,s] of sides.entries()){
  const arm=arms[i];
  leaf(arm,fur,[s*.412,.363,.143],[s*.872,.922,.145],.181,.115,-.56);
  leaf(arm,deep,[s*.42,.358,.196],[s*.849,.731,.347],.169,.136,-.51);
 }
 // Five cupped petals mounted on the outer canopy.
 for(let i=0;i<5;i++){
  const a=i*2*PI/5;
  skin(head,pollen,16,11,(u,v)=>{
   const r=.15*v,w=.058*cos(2*PI*u)*sin(PI*v)**.55;
   const x=cos(a)*r-sin(a)*w,y=sin(a)*r+cos(a)*w;
   return [-.43+x,1.566+y,.542+x*.61-y*.35+.019*sin(2*PI*u)*sin(PI*v)+.032*v*v,.68+.32*v];
  });
 }
 bead(head,gold,[-.43,1.566,.543],.053,.053,.052);
 for(const s of sides){
  const braid=Array.from({length:51},(_,i)=>{
   const t=PI*i/25,r=.465+s*.013*sin(9*t);
   return [sin(t)*r,.539-.054*cos(t)+s*.014*cos(9*t),cos(t)*r*.871];
  });
  cord(head.parent,s===1?gold:ivory,braid,.018,80);
 }
 bead(head.parent,gold,[0,.458,.418],.064);
}
