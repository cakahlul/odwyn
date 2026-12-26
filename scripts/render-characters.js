import {mkdirSync,writeFileSync} from 'node:fs';
import {resolve,join} from 'node:path';
import {chromium} from 'playwright';

const serve=process.argv.includes('--serve'),geometry=process.argv.includes('--geometry-review'),review=geometry||process.argv.includes('--review');
const server=Bun.serve({hostname:'127.0.0.1',port:serve?Number(process.env.STUDIO_PORT||4193):0,fetch(req){
  const path=new URL(req.url).pathname;
  if(path==='/')return new Response(Bun.file(import.meta.dir+'/studio.html'));
  if(/^\/characters\/(moro|nori|tavi|classic|rabbit|owl)((-low)?\.glb|-normal\.png)$/.test(path)||path==='/character-renderer.bundle.js')
    return new Response(Bun.file(import.meta.dir+'/../public'+path));
  return new Response(null,{status:404});
}});
if(serve)console.log(server.url.href);
else try{
  const output=resolve(process.env.STUDIO_OUTPUT||'artifacts/characters');mkdirSync(output,{recursive:true});
  const browser=await chromium.launch({args:['--enable-unsafe-swiftshader']});
  try{
    const page=await browser.newPage({viewport:{width:720,height:720},...(review&&!geometry?{recordVideo:{dir:output,size:{width:720,height:720}}}:{})});
    page.on('pageerror',e=>console.error(e));
    await page.goto(server.url.href+'?capture');
    await page.waitForFunction(()=>window.studio);
    await page.addStyleTag({content:'header,footer{display:none} #stage{width:640px}'});
    for(const id of ["moro","nori","tavi","classic","rabbit","owl"]){
      if(process.env.CHARACTER && process.env.CHARACTER!==id)continue;
      const save=async(path,angle=18,mode='material',light='studio',zoom=1,width=576)=>{
        const png=await page.evaluate(([angle,mode,light,zoom,width])=>{
          document.querySelector('#stage').style.width=width+'px';
          studio.view(angle,zoom);studio.inspect(mode,light);
          return studio.snapshot();
        },[angle,mode,light,zoom,width]);
        writeFileSync(path,Buffer.from(png.split(',')[1],'base64'));
      };
      await page.evaluate(id=>studio.load('/characters/'+id+'.glb'),id);
      const transitions=process.argv.includes('--transitions');
      if(transitions||process.argv.includes('--motion-sheet')){
        const sheet=await page.evaluate(async transitions=>{
          const size=156;
          document.querySelector('#stage').style.width=size+'px';
          const canvas=document.createElement('canvas');
          canvas.width=size*5;
          canvas.height=size*5;
          const context=canvas.getContext('2d');
          context.fillStyle='#e4e8eb';
          context.fillRect(0,0,canvas.width,canvas.height);
          const clips=['idle','acknowledge','working','waiting','completion'];
          for(const [row,name] of clips.entries()){
            studio.play(name);
            for(let column=0;column<5;column++){
              if(transitions){
                studio.play(name);
                studio.seek(.35);
                if(row===column){
                  studio.play(clips[(row+1)%clips.length]);
                  studio.step(.08);
                }
                studio.play(clips[column]);
                studio.step(.11);
              }else studio.seek(column/5);
              const image=new Image();
              image.src=studio.snapshot();
              await image.decode();
              context.drawImage(image,column*size,row*size,size,size);
            }
          }
          return canvas.toDataURL();
        },transitions);
        writeFileSync(join(output,id+(transitions?'-transitions.png':'-motion.png')),Buffer.from(sheet.split(',')[1],'base64'));
        console.log(id,await page.evaluate(()=>studio.metrics()));
        continue;
      }
      await save(resolve('public/characters',id+'.png'));
      console.log(id,await page.evaluate(()=>studio.colors()));
      if(!review)continue;
      for(const [name,...options] of [
        ['front',0],['quarter',40],['side',90],['back',180],['close',10,'material','studio',1.38,1280],
        ['neutral',30,'neutral'],['silhouette',18,'silhouette'],['wire',15,'wire'],['normals',18,'normals'],
        ['sunset',-28,'material','sunset'],['cool',-12,'material','cool'],['studio',18,'material','studio',1,1024]
      ]){
        if(geometry&&!['front','quarter','side','back','close','neutral'].includes(name))continue;
        await save(join(output,id+'-'+name+'.png'),...options);
      }
      await page.evaluate(()=>{document.querySelector('#stage').style.width='560px';studio.view(18,1);studio.inspect('material','studio');studio.snapshot();studio.start()});
      for(const clip of geometry?['acknowledge','completion']:['idle','acknowledge','working','waiting','completion']){
        await page.evaluate(clip=>studio.play(clip),clip);
        await page.waitForTimeout(1000);
        await page.evaluate(()=>studio.seek(.34));
        await page.screenshot({path:join(output,id+'-'+clip+'.png')});
        await page.evaluate(()=>studio.start());
      }
      const stats=await page.evaluate(()=>{studio.stop();return studio.metrics()});
      console.log(id,stats);writeFileSync(join(output,id+'.json'),JSON.stringify(stats));
    }
    await page.evaluate(()=>studio.dispose());
    await page.close();if(review&&!geometry){await page.video().saveAs(join(output,'states.webm'));await page.video().delete();}
  }finally{await browser.close();}
} finally{server.stop(true);}
