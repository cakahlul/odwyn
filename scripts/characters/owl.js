import {paint,sides,surface,joint} from './sculpt.js';
import {face} from './face.js';
const {sin,cos,abs,PI,exp}=Math;
const pit=(x,y,w,h)=>exp(-((x/w)**2+(y/h)**2));

// Kiko is an original carved woodland owl. Control sections are in world space.
export function owl(rig){
 const {root,body,head,arms,loft,skin,cord,bead,detail}=rig;
 const feather=paint('primary','#806653',.88,0,{sheen:.25});
 const down=paint('secondary','#e5d1ab',.89,0,{sheen:.2});
 const edge=paint('accent','#c69653',.67,.08);
 const foot=paint('claw','#8b5f31',.69,.12);
 const beak=paint('beak','#c18636',.6,.08);
 loft(body,feather,[[.04,0,0],[.15,.31,.28],[.31,.47,.38],[.58,.49,.39],[.84,.36,.31],[1.04,0,0]],
  (x,y,z,a,v)=>{
   const layered=.009*Math.sin(PI*v)**2*Math.cos(28*a+Math.sin(v*21));
   return [x+layered*sin(a),y,z+layered*cos(a),[.68+.24*v,.66+.23*v,.6+.25*v]];
  },72,45);
 const tail=joint(body,'owl-tail',0,.37,-.31);
 for(let j=-2;j<=2;j++){
  const x=j*.067,tip=.105+Math.abs(j)*.025;
  loft(tail,feather,[[tip,0,0,x*1.5,-.51],[tip+.035,.048,.029,x*1.45,-.53],[.27,.054,.033,x*1.15,-.46],[.43,0,0,x,-.26]],
   (x,y,z,a,v)=>[x,y,z,.68+.24*v+.025*(j%2)],20,20);
 }
 loft(body,down,[[.12,0,0,0,.20],[.24,.29,.14,0,.30],[.48,.34,.12,0,.34],[.71,.23,.09,0,.32],[.83,0,0,0,.25]],
  (x,y,z,a,v)=>[x,y,z+.014*cos(26*a)*sin(PI*v)**2,.78+.18*v],52,32);
 const profile=surface(loft(head,feather,[[.71,0,0],[.79,.37,.28],[.98,.60,.42],[1.19,.67,.46],[1.42,.60,.43],[1.63,.42,.30],[1.76,0,0]],
  (x,y,z,a,v)=>[x,y,z-(z>0?.045*pit(abs(x)-.255,y-1.18,.15,.16)*cos(a):0),.68+.25*sin(PI*v)],96,58));
 // Feathered facial disks are shaped against the sculpted head surface.
 for(const s of sides){
  skin(head,down,48,26,(u,v)=>{
   const a=-u*2*PI,r=Math.sin(v*PI/2),x=s*.255+.235*r*cos(a),y=1.19+.24*r*sin(a);
   return [...profile(x,y,.006+.014*(1-r)),.82+.12*(1-r)];
  });
  for(let i=0;i<4;i++){
   const x=s*(.43+i*.065),y=1.04+i*.06,z=profile(x,y)[2];
   loft(head,feather,[[y-.09,0,0,x,z-.035],[y-.02,.048,.032,x,z],[y+.08,0,0,x+s*.055,z-.035]],
    (x,y,z,a,v)=>[x,y,z,.74+.2*v],12,9);
  }
  // Long asymmetric ear tufts emerge from the crown, with a contrasting inner vane.
  loft(head,feather,[[1.47,0,0,s*.40,.06],[1.58,.18,.13,s*.43,.04],[1.73,.12,.09,s*.52,.00],[1.91+(s>0?.02:0),0,0,s*.61,-.03]],
   (x,y,z,a,v)=>[x,y,z,.74+.24*v],38,26);
  const wing=arms[s>0?1:0];
  loft(wing,feather,[[.27,0,0,s*.43,.02],[.34,.13,.12,s*.54,.07],[.56,.19,.14,s*.58,.06],[.78,.13,.10,s*.48,.00],[.86,0,0,s*.39,-.02]],
   (x,y,z,a,v)=>[x,y,z+.025*sin(v*PI),.68+.28*v],38,25);
  for(let j=0;j<5;j++){
   const x=s*(.48+j*.038),y=.32+j*.062;
   loft(wing,j===4?edge:feather,[[y-.08,0,0,x,.17],[y,.051,.027,x+s*.02,.185],[y+.18,0,0,x+s*.05,.105]],
    (x,y,z,a,v)=>[x,y,z,.68+.25*v],16,12);
  }
  loft(root,foot,[[0,0,0,s*.23,.08],[.02,.12,.16,s*.23,.09],[.08,.16,.17,s*.23,.10],[.15,.13,.11,s*.23,.04],[.22,0,0,s*.23,0]],undefined,36,18);
  for(let j=-1;j<=1;j++){
   const x=s*.23+j*.064;
   cord(root,edge,[[x,.038,.205],[x,.065,.242],[x,.095,.213]],.01,8,.7);
  }
 }
 face(rig,1.19,profile);
 const z=profile(0,1.10)[2];
 loft(head,beak,[[.99,0,0,0,z+.02],[1.04,.045,.032,0,z+.055],[1.12,.072,.052,0,z+.047],[1.17,.045,.025,0,z+.016],[1.19,0,0,0,z]],
  (x,y,z,a,v)=>[x,y,z,.72+.25*v],32,22);
 if(detail>.6)for(const s of sides)for(let j=0;j<7;j++){
  const y=.30+j*.065,x=s*(.08+.06*(j%2));
  cord(body,feather,[[x-.025,y,.433],[x,y-.018,.444],[x+.025,y,.433]],.006,7,.45);
 }
}
