import {paint,sides,surface,joint} from './sculpt.js';
import {face} from './face.js';

// Warm ceramic-furred rabbit with tapered ears and a small folded collar.
export function rabbit(rig){
 const {root,body,head,arms,loft,bead,cord,skin}=rig;
 const fur=paint('primary','#d9b6a0',.87,0,{sheen:.24});
 const cream=paint('secondary','#f4e4d6',.92);
 const pink=paint('accent','#bd7779',.79);
 const brown=paint('boot','#806354',.82);
 const nose=paint('nose','#986668',.56);
 loft(body,fur,[[.08,0,0],[.14,.31,.27],[.32,.47,.36],[.59,.4,.32],[.91,.27,.25],[1.04,0,0]],(x,y,z)=>[x,y,z,.8+.2*Math.sin(y*5)]);
 loft(body,cream,[[.20,0,0,0,.15],[.30,.24,.13,0,.29],[.55,.24,.13,0,.29],[.77,.12,.07,0,.27],[.82,0,0,0,.24]],(x,y,z)=>[x,y,z]);
 const profile=surface(loft(head,fur,[[.76,0,0],[.85,.37,.28],[1.04,.62,.43],[1.24,.66,.48],[1.46,.53,.41],[1.67,.27,.24],[1.72,0,0]],(x,y,z)=>[x,y,z-(z>0?.035*Math.exp(-(((Math.abs(x)-.255)/.12)**2)-(((y-1.19)/.14)**2)):0)],96,56));
 for(const [i,s] of sides.entries()){
  loft(root,brown,[[0,0,0,s*.24],[.03,.17,.20,s*.24,.11],[.16,.19,.22,s*.24,.1],[.27,0,0,s*.24]],(x,y,z)=>[x,y,z],32,20);
  for(const offset of [-.055,.055])cord(root,brown,[[s*.24+offset,.032,.28],[s*.24+offset,.06,.301],[s*.24+offset,.09,.288]],.006,8);
  loft(arms[i],fur,[[.28,0,0,s*.43],[.34,.11,.12,s*.48,.11],[.64,.14,.14,s*.48,.08],[.79,.10,.10,s*.43,.01],[.88,0,0,s*.37,-.03]],(x,y,z)=>[x,y,z],32,26);
  const ear=joint(head,'rabbit-ear-'+i,s*.32,1.51,0);
  // A recessed front canal and rolled outer margin share the same continuous ear surface.
  const contour=(x,y,z,a,v)=>[x,y,z-(z>0?.062*Math.exp(-(((x-s*(.32+.16*v))/.09)**2))*Math.sin(Math.PI*v)**2:0),.8+.18*v];
  const canal=surface(loft(ear,fur,[[1.48,0,0,s*.32,0],[1.58,.17,.12,s*.33,0],[1.79,.15,.10,s*.38,-.03],[2.00,.11,.08,s*.45,-.06],[2.14,.04,.04,s*.48,-.09],[2.17,0,0,s*.48,-.09]],contour,48,38));
  skin(ear,pink,24,32,(u,v)=>{
   const width=.072*Math.sin(Math.PI*v)**.7,x=s*(.34+.13*v)+(u-.5)*2*width;
   return [...canal(x,1.64+.43*v,.002),.73+.2*v];
  },false);
 }
 bead(body,cream,[0,.38,-.4],.15,.15,.14,20);
 const muzzle=profile(0,1.09);
 bead(head,nose,[0,1.10,muzzle[2]+.018],.035,.023,.023,20);
 for(const side of sides){
  for(let i=0;i<3;i++){
   const y=1.02+i*.034;
   const a=profile(side*.25,y),b=profile(side*.44,y+.025);
   cord(head,cream,[[a[0],a[1],a[2]+.014],[b[0],b[1],b[2]+.012]],.005,12);
  }
 }
 face(rig,1.19,profile);
 cord(body,pink,[[-.27,.82,.14],[-.14,.77,.27],[0,.75,.31],[.14,.77,.27],[.27,.82,.14]],.025,28);
}
