import {paint,sides,surface,joint} from './sculpt.js';
import {face} from './face.js';
const {sin,cos,abs,PI,exp}=Math;
const pit=(x,y,w,h)=>exp(-((x/w)**2+(y/h)**2));

// Kiko is an original carved woodland owl. Control sections are in world space.
export function owl(rig){
 const {root,body,head,arms,loft,skin,cord,bead}=rig;
 const feather=paint('primary','#805039',.69,0,{sheen:.25});
 const down=paint('secondary','#ffe2ad',.74,0,{sheen:.2});
 const edge=paint('accent','#eba44c',.48,.14);
 const plume=paint('plume','#b97842',.68,0,{sheen:.22});
 const foot=paint('claw','#8b5f31',.69,.12);
 const beak=paint('beak','#f6a039',.32,.1,{clearcoat:.35});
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
 const chest=surface(loft(body,down,[[.12,0,0,0,.20],[.24,.29,.14,0,.30],[.48,.34,.12,0,.34],[.71,.23,.09,0,.32],[.83,0,0,0,.25]],
  (x,y,z,a,v)=>[x,y,z+.014*cos(26*a)*sin(PI*v)**2,.78+.18*v],52,32));
 const profile=surface(loft(head,feather,[[.71,0,0],[.79,.37,.28],[.98,.60,.42],[1.19,.67,.46],[1.42,.60,.43],[1.63,.42,.30],[1.76,0,0]],
  (x,y,z,a,v)=>[x,y,z-(z>0?.045*pit(abs(x)-.255,y-1.18,.15,.16)*cos(a):0),.68+.25*sin(PI*v)],96,58));
 // Feathered facial disks are shaped against the sculpted head surface.
 for(const s of sides){
  skin(head,down,80,27,(u,v)=>{
   const a=-u*2*PI,r=Math.sin(v*PI/2),fringe=1+.014*cos(16*a)*r**5;
   const x=s*(.255+.015*r*r)+.259*r*cos(a)*fringe,y=1.185+.274*r*sin(a)*fringe+.036*s*r*cos(a);
   return [...profile(x,y,.009+.029*sin(PI*r)**2),.97-.21*r**5+.024*cos(36*a)*r];
  });
  // Sweep the brow and cheek feathers back along the facial disk.
  for(let j=0;j<3;j++){
   const x=s*(.40+.04*j),y=.975+.073*j,z=profile(x,y)[2];
   loft(head,j===1?plume:feather,[[y-.09,0,0,x,z-.06],[y,.101,.043,x+s*.04,z+.012],[y+.066,.078,.04,x+s*.11,z-.016],[y+.15,0,0,x+s*.18,z-.095]],
    (x,y,z,a,v)=>[x,y,z,.52+.47*v],22,14);
  }
  cord(head,edge,[[s*.09,1.36,.416],[s*.215,1.445,.39],[s*.387,1.47,.298],[s*.51,1.54,.19]],.032,24,.18);
  for(let j=0;j<2;j++){
   const x=s*(.082+.105*j),y=1.496+.045*j,z=profile(x,y)[2];
   loft(head,plume,[[y-.051,0,0,x,z+.025],[y,.027,.018,x+s*.015,z+.007],[y+.068,0,0,x+s*.06,z-.066]],undefined,14,10);
  }
  // Asymmetric ear tufts emerge from the crown.
  loft(head,feather,[[1.47,0,0,s*.40,.06],[1.58,.18,.13,s*.43,.04],[1.73,.12,.09,s*.52,.00],[1.91+(s>0?.02:0),0,0,s*.61,-.03]],
   (x,y,z,a,v)=>[x,y,z,.74+.24*v],38,26);
  const wing=arms[s>0?1:0];
  const mantle=surface(loft(wing,feather,[[.27,0,0,s*.43,.02],[.34,.13,.12,s*.54,.07],[.56,.19,.14,s*.58,.06],[.78,.13,.10,s*.48,.00],[.86,0,0,s*.39,-.02]],
   (x,y,z,a,v)=>[x,y,z+.025*sin(v*PI),.68+.28*v],38,25));
  for(let row=0;row<3;row++)for(let j=0;j<3;j++){
   const x=s*(.49+j*.077-row*.013),y=.42+row*.114+j*.023,z=mantle(x,y)[2];
   loft(wing,row===1?plume:feather,[[y-.123,0,0,x+s*.04,z-.018],[y-.07,.048,.036,x+s*.022,z+.005],[y+.032,.056,.04,x,z],[y+.11,0,0,x-s*.028,z-.103]],
    (x,y,z,a,v)=>[x,y,z,.62+.32*sin(PI*v)],18,12);
   if(row===1)bead(wing,down,[x+s*.015,y-.061,z+.041],.012,.021,.009,14);
  }
  loft(root,foot,[[0,0,0,s*.23,.08],[.02,.12,.16,s*.23,.09],[.08,.16,.17,s*.23,.10],[.15,.13,.11,s*.23,.04],[.22,0,0,s*.23,0]],undefined,36,18);
  for(let j=-1;j<=1;j++){
   const x=s*.23+j*.064;
   bead(root,edge,[x,.058,.213],.043,.045,.086,16);
  }
 }
 face(rig,1.19,profile);
 const z=profile(0,1.10)[2];
 loft(head,beak,[[.99,0,0,0,z+.02],[1.04,.045,.032,0,z+.055],[1.12,.072,.052,0,z+.047],[1.17,.045,.025,0,z+.016],[1.19,0,0,0,z]],
  (x,y,z,a,v)=>[x,y,z,.72+.25*v],32,22);
 for(let row=0;row<4;row++)for(let j=-1;j<=1;j++){
  const x=j*.145,y=.292+.11*row+.033*abs(j);
  cord(body,plume,[chest(x-.041,y,.003),chest(x,y-.029,.006),chest(x+.041,y,.003)],.009,10,.56);
 }
}
