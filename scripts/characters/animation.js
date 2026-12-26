import {AnimationClip, Euler, Quaternion, QuaternionKeyframeTrack, VectorKeyframeTrack} from 'three';
import {sides} from './sculpt.js';

// Time fractions and poses. Anticipation and recovery sit inside each loop.
const gestures={
 idle:{duration:9,beats:[0,.18,.29,.34,.49,.61,.74,.83,1],weight:[0,0,.37,.38,.31,-.11,-.14,0,0]},
 acknowledge:{duration:.84,beats:[0,.16,.34,.45,.72,.86,1],weight:[0,-.18,.92,.83,-.09,-.04,0]},
 working:{duration:3.6,beats:[0,.11,.22,.38,.46,.61,.77,.84,1],weight:[0,.56,.69,.55,.82,.65,.22,.27,0]},
 waiting:{duration:5.8,beats:[0,.09,.21,.41,.59,.71,.87,1],weight:[0,-.09,.8,.89,.74,.4,.04,0]},
 completion:{duration:1.1,beats:[0,.13,.23,.38,.52,.68,.81,1],weight:[0,-.29,-.24,.94,.8,.19,-.083,0]}
};

// Reduce velocity at authored rests without overshooting mechanical limits.
function eased(times,values,convert){
 const seconds=[],samples=[];
 for(let i=1;i<times.length;i++){
  const step=times[i]-times[i-1],n=Math.max(1,Math.min(7,Math.ceil(step*22)));
  for(let j=0;j<n;j++){
   const u=j/n;
   seconds.push(times[i-1]+step*u);
   samples.push(...convert(values[i-1]+(values[i]-values[i-1])*u*u*(3-2*u)));
  }
 }
 seconds.push(times.at(-1));samples.push(...convert(values.at(-1)));
 return [seconds,samples];
}

export function clips({id,root,body,head,arms,eyes}){
 const robot=id==='tavi',fox=id==='moro',plant=id==='nori';
 const tilt=robot?.28:plant?1.13:1;
 return Object.entries(gestures).map(([name,{duration,beats,weight}],i)=>{
  const tracks=[];
  const seconds=(offset=0)=>beats.map(t=>duration*(t+offset*t*(1-t)));
  function rotate(node,x,y,z,offset=0,curve=weight){
   const target=typeof node==='string'?root.getObjectByName(node):node;
   const angles=v=>new Quaternion().setFromEuler(new Euler(v*x,v*y,v*z)).toArray();
   tracks.push(new QuaternionKeyframeTrack(target.name+'.quaternion',...eased(seconds(offset),curve,angles)));
  }
  function translate(node,dy,offset,curve=weight){
   tracks.push(new VectorKeyframeTrack(node.name+'.position',...eased(seconds(offset),curve,v=>[node.position.x,node.position.y+dy*v,node.position.z])));
  }

  const pitch=[.044,.223,.194,-.069,-.17][i]*(robot?.46:1);
  const turn=[-.45,.086,-.319,.19,-.19][i];
  const roll=[.12,-.075,.041,.194,-.11][i]*tilt;
  const look=robot&&name==='working'?[0,.71,.75,.73,-.44,-.44,.14,.14,0]:weight;
  rotate(head,pitch,turn,roll,robot?0:-.064,look);
  rotate(body,robot?0:.032,robot?.046:0,-.04*tilt,.19);

  for(const [j,s] of sides.entries()){
   const work=name==='working';
   const armLift=[-.115,-.46,-.52,-.18,-.66][i]*(robot?1.41:1);
   const flare=[.15,.25,.079,.149,.47][i];
   const tap=work&&j?[0,.37,.98,.34,.92,.51,.67,.2,0]:weight;
   if(robot)rotate(arms[j],armLift*(j?1:.54),0,0,.04*s,tap);
   else rotate(arms[j],armLift*(j?1:.56),s*.07,s*flare*(plant?.7:1),.26+.09*s,tap);

   const blink=fox?.17:plant?.34:robot?.51:.68;
   const starts=name==='idle'?[1.1+blink*4,6.3+blink*2]:name==='waiting'?[.43,4.2]:name==='working'?[.34+blink]:[.1];
   const times=[0],scales=[1,1,1];
   for(const at of starts){
    times.push(at,at+.067,at+.092,at+.212);
    scales.push(1,1,1,1,.062,1,1,.065,1,1,1,1);
   }
   tracks.push(new VectorKeyframeTrack(eyes[j].name+'.scale',times,scales));

   if(fox){
    const alert=name==='idle'?[0,0,0,0,.16,.09,.78,-.21,0]:weight;
    rotate(j?'moro-right-ear':'moro-left-ear',.21,.088*s,.14*s,.33*s,j?alert:weight);
   }
   if(id==='rabbit'){
    const listen=name==='idle'?[0,0,.82,.36,.13,-.2,0,0,0]:weight;
    rotate('rabbit-ear-'+j,.12,.08*s,.18*s,.27*s,j?listen:weight);
   }
   if(robot)for(const d of sides){
    const pinch=work?[0,0,.94,.28,.97,.48,.8,0,0]:weight;
    rotate('tavi-jaw-'+j+'-'+(d+1),.31*d*(j?1:.45),0,0,.074,pinch);
   }
  }

  if(fox){
   const swish=name==='idle'?[0,.3,.92,-.14,.4,-.33,.11,.26,0]:weight;
   rotate('moro-tail',-.069,.46,.058,.48,swish);
   if(!i){
    const breathe=eased([0,1.6,3.5,5.2,6.6,7.6,9],[0,1,0,.84,0,.92,0],v=>[1+.012*v,1+.017*v,1+.025*v]);
    tracks.push(new VectorKeyframeTrack(body.name+'.scale',...breathe));
   }
  }
  if(plant){
   rotate('nori-crown',.041,.091,.042,.33);
   rotate('nori-sprout',-.21,-.2,-.39,.65);
   translate(head,.012,.13);
  }
  if(id==='owl'){
   rotate('owl-tail',.08,-.12,.045,.4);
  }
  if(robot){
   rotate('tavi-handle',[-.082,-.29,-.072,-.08,.29][i],0,0,.5);
   translate(head,[.011,-.014,-.015,.018,.025][i],.11);
  }
  if(id==='classic'){
   rotate('classic-orbit',.091,.28,.13,.28);
   translate(body,.064,.2,name==='idle'?[0,.31,-.054,-.16,.22,.091,-.24,.28,0]:weight);
  }
  return new AnimationClip(name,duration,tracks);
 });
}
