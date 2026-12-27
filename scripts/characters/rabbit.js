import {paint,sides,surface,joint} from './sculpt.js';
import {face} from './face.js';

// Warm ceramic-furred rabbit with tapered ears and a small folded collar.
export function rabbit(rig){
 const {root,body,head,arms,loft,bead,cord,skin}=rig;
 const fur=paint('primary','#e5baa1',.73,0,{sheen:.24});
 const cream=paint('secondary','#fff0df',.78);
 const pink=paint('accent','#db7773',.56);
 const brown=paint('boot','#806354',.82);
 const nose=paint('nose','#ad5559',.29,0,{clearcoat:.35});
 const gold=paint('brass','#f9bc5d',.32,.45);
 const blush=paint('blush','#dd806a',.77);
 loft(body,fur,[[.08,0,0],[.14,.31,.27],[.32,.47,.36],[.59,.4,.32],[.91,.27,.25],[1.04,0,0]],(x,y,z)=>[x,y,z,.8+.2*Math.sin(y*5)]);
 loft(body,cream,[[.13,0,0,0,.24],[.29,.29,.14,0,.265],[.48,.28,.136,0,.28],[.69,.16,.08,0,.28],[.77,0,0,0,.24]],(x,y,z,a,v)=>[x,y,z,.78+.21*Math.sin(Math.PI*v)]);
 const profile=surface(loft(head,fur,[[.76,0,0],[.85,.37,.28],[1.04,.62,.43],[1.24,.66,.48],[1.46,.53,.41],[1.67,.27,.24],[1.72,0,0]],(x,y,z)=>{
  const cheek=z>0?Math.exp(-(((Math.abs(x)-.374)/.114)**2)-(((y-1.04)/.078)**2)):0;
  return [x,y,z-(z>0?.035*Math.exp(-(((Math.abs(x)-.255)/.12)**2)-(((y-1.19)/.14)**2)):0),
   [1,1-.38*cheek,1-.30*cheek]];
 },96,56));
 for(const [i,s] of sides.entries()){
  loft(root,brown,[[0,0,0,s*.24],[.03,.17,.20,s*.24,.11],[.16,.19,.22,s*.24,.1],[.27,0,0,s*.24]],(x,y,z)=>[x,y,z],32,20);
  for(const offset of [-.055,.055])cord(root,brown,[[s*.24+offset,.032,.28],[s*.24+offset,.06,.301],[s*.24+offset,.09,.288]],.006,8);
  loft(arms[i],fur,[[.28,0,0,s*.43],[.34,.11,.12,s*.48,.11],[.64,.14,.14,s*.48,.08],[.79,.10,.10,s*.43,.01],[.88,0,0,s*.37,-.03]],(x,y,z)=>[x,y,z],32,26);
  bead(arms[i],cream,[s*.48,.365,.157],.116,.106,.103,26);
  for(const dx of [-.032,.032])cord(arms[i],fur,[[s*.48+dx,.286,.216],[s*.48+dx,.309,.246],[s*.48+dx,.333,.25]],.006,8,.45);
  const ear=joint(head,'rabbit-ear-'+i,s*.32,1.51,0);
  // A recessed front canal and rolled outer margin share the same continuous ear surface.
  const contour=(x,y,z,a,v)=>[x,y,z-.045*Math.max(0,Math.cos(a))**5*Math.sin(Math.PI*v)**2,.78+.22*v];
  const canal=surface(loft(ear,fur,[[1.48,0,0,s*.32,0],[1.58,.17,.12,s*.33,0],[1.79,.15,.10,s*.38,-.03],[2.00,.11,.08,s*.45,-.06],[2.14,.04,.04,s*.48,-.09],[2.17,0,0,s*.48,-.09]],contour,48,38));
  skin(ear,pink,32,40,(u,v)=>{
   const width=.087*Math.sin(Math.PI*v)**.64,x=s*(.337+.127*v)+(u-.5)*2*width;
   return [...canal(x,1.62+.465*v,.004),.49+.43*Math.sin(Math.PI*u)+.08*v];
  },false);
 }
 bead(body,cream,[0,.38,-.4],.15,.15,.14,20);
 // Twin cheek pads meet at the nose, with the smile following their surface.
 const muzzle=surface(loft(head,cream,[[.898,0,0,0,.335],[.961,.206,.092,0,.41],[1.04,.226,.108,0,.435],[1.108,.139,.072,0,.446],[1.136,0,0,0,.429]],
  (x,y,z,a,v)=>[x,y,z+.021*Math.sin(Math.PI*v)*Math.sin(2*a)**2,.84+.15*v],56,30));
 bead(head,nose,muzzle(0,1.098,.014),.047,.032,.032,22);
 for(const side of sides){
  for(let j=0;j<3;j++){
   const x=side*(.288+.044*j),y=1.061-.018*(j%2);
   bead(head,blush,profile(x,y,.005),.012,.019,.009,12);
  }
  for(let j=0;j<2;j++){
   const x=side*.24,y=1.014-j*.035;
   cord(head,cream,[[x,y,profile(x,y)[2]+.014],[side*.354,y+.007,.355],[side*.485,y+.035-j*.023,.306]],.006,15,.36);
  }
  cord(head,cream,[profile(side*.172,1.387,.007),profile(side*.241,1.406,.009),profile(side*.307,1.393,.006)],.015,16,.6);
 }
 for(let j=-1;j<=1;j++){
  const x=j*.075;
  loft(head,fur,[[1.59,0,0,x,.15],[1.657,.063,.059,x,.131],[1.73,.035,.042,x+.024,.08],[1.784-.036*Math.abs(j),0,0,x+.077,.018]],(x,y,z,a,v)=>[x,y,z,.72+.28*v],20,16);
 }
 face(rig,1.19,profile,muzzle);
 // Two overlapping silk folds and a daisy clasp.
 loft(body,pink,[[.65,0,0],[.681,.317,.343],[.736,.37,.363],[.812,.36,.32],[.842,0,0]],
  (x,y,z,a,v)=>[x,y+.044*Math.sin(a+.4),z,.68+.31*Math.sin(Math.PI*v)],56,26);
 for(const side of sides)loft(body,pink,[[.48,0,0,-.175+side*.092,.36],[.519,.062,.025,-.175+side*.068,.395],[.615,.045,.029,-.153+side*.032,.408],[.712,0,0,-.148,.354]],(x,y,z,a,v)=>[x,y,z+.009*Math.cos(3*a),.7+.27*v],20,14);
 for(let j=0;j<5;j++){
  const a=j*2*Math.PI/5;
  bead(body,cream,[-.152+.049*Math.sin(a),.691+.049*Math.cos(a),.377],.037,.038,.029,14);
 }
 bead(body,gold,[-.152,.691,.408],.035,.035,.025,18);
}
