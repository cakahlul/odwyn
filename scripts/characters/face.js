import {Vector3} from 'three';
import {paint,sides} from './sculpt.js';
const dark=paint('ink','#211717',.4);
const glint=paint('glint','#fffcef',.18,0,{emissive:'#ffeddc',emissiveIntensity:.35});

export function face({id,head,eyes,bead,cord,loft,skin},y,project,muzzle=project){
 const robot=id==='tavi',fox=id==='moro';
 const glass=paint('eyes',robot?'#91fff6':id==='owl'?'#bf7124':fox?'#834120':id==='nori'?'#476134':'#704122',.18,.05,
   robot?{emissive:'#329f9b'}:{clearcoat:1,clearcoatRoughness:.11});
 const blush=paint('blush',fox?'#9c4629':robot?'#f6975c':'#df8053');
 for(const [i,s] of sides.entries()){
  const x=.255*s,z=project(x,y)[2]-(robot?0:.006),p=eyes[i];
  p.position.copy(head.worldToLocal(new Vector3(x,y,z)));
  if(robot)bead(p,glass,[x,y,z],.055,.116,.024,24);
  else{
   // Front iris, dark limbus and lower reflected light follow one convex arc.
   skin(p,glass,42,18,(u,v)=>{
    const a=u*Math.PI*2,b=v*Math.PI*.74,rad=Math.sin(b);
    const fibres=.07*Math.sin(37*a+3*b)*rad;
    const t=.72-.2*Math.cos(a)*rad-.46*rad**6+fibres;
    return [x+.099*rad*Math.sin(a),y+.124*rad*Math.cos(a),z+.071*Math.cos(b),t];
   });
   bead(p,dark,[x,y+.013,z+.038],.07,.087,.039,28);
   bead(p,glint,[x-.027,y+.049,z+.072],.018,.018,.009);
   bead(p,glint,[x+.033,y-.031,z+.067],.008,.008,.005);
   cord(p,dark,[[x-.091*s,y+.041,z+.015],[x-.04*s,y+.108,z+.014],[x+.036*s,y+.111,z+.009],[x+.097*s,y+.041,z-.012]],.013,18,.62);
  }
  if(id==='owl'||id==='rabbit')continue;
  for(let j=0;j<3;j++){
   const cx=s*((fox?.15:.342)+j*.037),cy=y-(fox?.17:.127)+(j%2)*.014;
   bead(head,blush,muzzle(cx,cy),fox?.009:.012,fox?.009:.017,.006,12);
  }
 }
 const mark=(x,dy)=>muzzle(x,y+dy,.0025);
 if(fox){
  const base=muzzle(0,y-.092)[2];
  loft(head,dark,[[y-.129,0,0,0,base],[y-.121,.029,.021,0,base],[y-.09,.066,.037,0,base],[y-.067,.053,.027,0,base],[y-.061,0,0,0,base]],undefined,28,16);
  cord(head,dark,[mark(0,-.092),mark(0,-.144)],.008,5);
  for(const s of sides)cord(head,dark,[mark(0,-.144),mark(s*.062,-.174),mark(s*.111,-.15)],.01,13,.71);
 }else if(id==='rabbit'){
  cord(head,dark,[mark(0,-.10),mark(0,-.138)],.007,6);
  for(const s of sides)cord(head,dark,[mark(0,-.138),mark(s*.04,-.158),mark(s*.08,-.134)],.008,10,.7);
 }else if(id!=='owl')cord(head,robot?glass:dark,[mark(-.094,-.124),mark(0,-.164),mark(.094,-.124)],.012);
}
