import {deflateSync} from 'node:zlib';
import {writeFileSync} from 'node:fs';

// Lossless RGB8 data, without sRGB metadata. A normal map stores vectors.
function chunk(name,bytes){
  const result=Buffer.alloc(12+bytes.length);
  result.writeUInt32BE(bytes.length);
  result.write(name,4);
  bytes.copy(result,8);
  result.writeUInt32BE(Bun.hash.crc32(result.subarray(4,-4)),bytes.length+8);
  return result;
}
function normalPng(size,height){
  const header=Buffer.alloc(13);
  header.writeUInt32BE(size);header.writeUInt32BE(size,4);header[8]=8;header[9]=2;
  const stride=1+3*size,rows=Buffer.alloc(size*stride);
  const sample=(x,y)=>height[((y+size)%size)*size+(x+size)%size];
  for(let y=0;y<size;y++)for(let x=0;x<size;x++){
    const i=y*stride+x*3+1;
    const dx=sample(x-1,y)-sample(x+1,y),dy=sample(x,y-1)-sample(x,y+1);
    const scale=127/Math.hypot(dx,dy,1);
    rows[i]=Math.round(128+dx*scale);
    rows[i+1]=Math.round(128+dy*scale);
    rows[i+2]=Math.round(128+scale);
  }
  return Buffer.concat([Buffer.from('89504e470d0a1a0a','hex'),chunk('IHDR',header),chunk('IDAT',deflateSync(rows)),chunk('IEND',Buffer.alloc(0))]);
}

const relief={
  moro:{primary:.47,secondary:.38,inner:.31,boot:.25},
  nori:{primary:.14,bud:.19,fern:.26},
  tavi:{accent:.29},
  classic:{accent:.24},
  rabbit:{primary:.49,secondary:.36,boot:.28},
  owl:{primary:.48,secondary:.35,plume:.38}
};

export function finish(exporter,id,detail,output){
  const metal=id==='tavi'||id==='classic';
  const size=(metal?128:256)*(detail>1?2:1);
  const h=new Float32Array(size*size);
  let seed=472;
  const random=()=>((seed=(Math.imul(1664525,seed)+1013904223)>>>0)/4294967296);
  const tau=2*Math.PI;
  for(let y=0;y<size;y++){
    const grain=random()-.5;
    for(let x=0;x<size;x++){
      const a=tau*x/size,b=tau*y/size;
      if(metal)h[y*size+x]=grain*.38+random()*.075;
      else if(id==='nori'){
        // Shallow secondary ridges turn outwards from the central vein.
        const phase=b*11+2.8*Math.cos(a)+.26*Math.sin(2*a+b);
        h[y*size+x]=.68*Math.sin(phase)+.18*Math.sin(phase*2)+random()*.31;
      }else h[y*size+x]=random()*.16;
    }
  }
  if(['moro','rabbit','owl'].includes(id)){
    // Comb tapered fibres along the loft meridian. Wrap crossings for a seamless tile.
    for(let n=0;n<size*size/10;n++){
      const x=random()*size,y=random()*size,length=id==='rabbit'?4+random()*9:5+random()*16;
      const tilt=.32*Math.sin((x*2+y)*tau/size)+.4*(random()-.5);
      const amplitude=.14+random()*.34;
      for(let j=0;j<length;j++){
        const u=x+j*tilt+.54*Math.sin(j/length*Math.PI)+size;
        const row=(Math.floor(y+j)%size)*size;
        const weight=amplitude*Math.sin(Math.PI*j/length),offset=Math.floor(u),f=u-offset;
        h[row+offset%size]+=weight*(1-f);
        h[row+(offset+1)%size]+=weight*f;
      }
    }
  }
  const uri=id+'-normal.png';
  writeFileSync(new URL(uri,output),normalPng(size,h));
  // Register a relative image reference directly. The exporter normally rasterizes through DOM canvas.
  exporter.register(writer=>({
    writeMaterialAsync(material,definition){
      const scale=relief[id][material.name];
      if(!scale)return;
      const json=writer.json;
      json.images??=[{uri}];
      json.textures??=[{source:0}];
      definition.normalTexture={index:0,scale};
      if(['moro','rabbit','owl'].includes(id)){
        writer.extensionsUsed.KHR_texture_transform=true;
        definition.normalTexture.extensions={KHR_texture_transform:{scale:[3,2]}};
      }
    }
  }));
}
