import * as T from 'three';
import {mergeGeometries} from 'three/addons/utils/BufferGeometryUtils.js';
const {sin,cos,PI}=Math;
export const sides=[-1,1];
export function paint(name,color,roughness=.7,metalness=0,props={}){
 return new T.MeshPhysicalMaterial({name,color,roughness,metalness,vertexColors:true,...props});
}
export function joint(parent,name,x=0,y=0,z=0){
 const g=new T.Group();g.name=name;parent?.add(g);
 g.position.copy(g.worldToLocal(new T.Vector3(x,y,z)));
 return g;
}
// Project facial contours onto the actual sampled mesh, including low LOD.
export function surface(geometry){
 const mesh=new T.Mesh(geometry);
 const picker=new T.Raycaster();
 return (x,y,rise=0)=>{
  picker.ray.origin.set(x,y,2);
  const hit=picker.intersectObject(mesh,false)[0];
  if(!hit)throw new Error('Missing projection at '+x+','+y);
  return [x,y,hit.point.z+rise];
 };
}
export function sculpt(detail){
 const batches=new Map();
 function add(parent,m,g){
   const group=batches.get(parent)??new Map();batches.set(parent,group);
   const parts=group.get(m)??[];group.set(m,parts);parts.push(g);
 }
 function bake(){
  for(const [parent,group] of batches)for(const [m,parts] of group){
   const g=mergeGeometries(parts);
   g.translate(...parent.worldToLocal(new T.Vector3()).toArray());
   const mesh=new T.Mesh(g,m);mesh.name=parent.name+'-'+m.name;parent.add(mesh);
  }
 }
 // Grid derivative u cross v defines the front. Weld normals across longitude.
 function skin(parent,m,cols,rows,sample,wrap=true){
  const positions=[],colors=[],uv=[],faces=[];
  const w=Math.max(4,Math.round(cols*detail)),h=Math.max(3,Math.round(rows*detail));
  const same=(a,b)=>[0,1,2].every(i=>Math.abs(positions[3*a+i]-positions[3*b+i])<1e-8);
  for(let j=0;j<=h;j++)for(let i=0;i<=w;i++){
   const u=i/w,v=j/h,[x,y,z,t=1]=sample(u,v);
   positions.push(x,y,z);
   uv.push(Math.round(u*65535),Math.round(v*65535));
   for(const c of Array.isArray(t)?t:[t,t,t])colors.push(Math.round(T.MathUtils.clamp(c,0,1)*255));
   if(j&&i){
    const b=j*(w+1)+i,a=b-w-1;
    if(!same(a,a-1))faces.push(a-1,a,b);
    if(!same(b,b-1))faces.push(b,b-1,a-1);
   }
  }
  const g=new T.BufferGeometry();
  g.setAttribute('position',new T.Float32BufferAttribute(positions,3));
  g.setAttribute('uv',new T.Uint16BufferAttribute(uv,2,true));
  g.setAttribute('color',new T.Uint8BufferAttribute(colors,3,true));
  g.setIndex(faces);g.computeVertexNormals();
  const n=g.attributes.normal;
  for(let i=0;i<n.count;i+=w+1){
    if(same(i,i+1)){
      const pole=new T.Vector3();
      for(let k=i;k<=i+w;k++)pole.add(new T.Vector3().fromBufferAttribute(n,k));
      pole.normalize();
      for(let k=i;k<=i+w;k++)n.setXYZ(k,...pole);
      continue;
    }
    if(!wrap)continue;
    const normal=new T.Vector3().fromBufferAttribute(n,i).add(new T.Vector3().fromBufferAttribute(n,i+w)).normalize();
    n.setXYZ(i,...normal);n.setXYZ(i+w,...normal);
  }
  add(parent,m,g);
  return g;
 }
 // Horizontal sections [height, half width, depth, x offset, z offset].
 function loft(parent,m,sections,warp=(x,y,z)=>[x,y,z],w=40,h=24){
   const path=new T.CatmullRomCurve3(sections.map(([y,r,d])=>new T.Vector3(r,y,d)),false,'catmullrom',.42);
   const shift=new T.CatmullRomCurve3(sections.map(([,, ,x=0,z=0])=>new T.Vector3(x,0,z)),false,'catmullrom',.42);
   return skin(parent,m,w,h,(u,v)=>{
     const a=(u-.5)*2*PI,p=path.getPoint(v),o=shift.getPoint(v);
     return warp(p.x*sin(a)+o.x,p.y,p.z*cos(a)+o.z,a,v);
   });
 }
 function bead(parent,m,[x,y,z],r,h=r,d=r,w=18){
  skin(parent,m,w,w*.7,(u,v)=>{
   const a=u*PI*2,b=(v-.5)*PI;
   return [x+sin(a)*cos(b)*r,y+sin(b)*h,z+cos(a)*cos(b)*d,.77+.23*v];
  });
 }
 // Swept cross sections with rounded tips, including exposed hinge and mouth ends.
 function cord(parent,m,points,r=.012,segments=16,taper=1){
   const path=new T.CatmullRomCurve3(points.map(p=>new T.Vector3(...p)));
   const count=Math.max(4,Math.round(segments*detail));
   const closed=path.points[0].distanceToSquared(path.points.at(-1))<1e-10;
   if(closed){path.points.pop();path.closed=true;}
   const frames=path.computeFrenetFrames(count,closed);
   const rows=closed?count:count+4;
   const centers=path.getSpacedPoints(count);
   skin(parent,m,9,rows/detail,(u,v)=>{
     const j=Math.round(v*rows)-(closed?0:2),i=T.MathUtils.clamp(j,0,count);
     const phi=(j-i)*PI/4,a=u*2*PI,radius=r*(1+(taper-1)*i/count);
     const point=centers[i].clone().addScaledVector(frames.tangents[i],radius*sin(phi));
     point.addScaledVector(frames.normals[i],radius*cos(phi)*cos(a));
     point.addScaledVector(frames.binormals[i],radius*cos(phi)*sin(a));
     return point.toArray();
   });
 }
 return {loft,skin,bead,cord,bake,detail};
}
