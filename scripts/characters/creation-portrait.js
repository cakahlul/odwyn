import {chromium} from 'playwright';
import {writeFileSync} from 'node:fs';

export async function renderCreationPortrait(model,path,{reviewDirectory}={}){
 const server=Bun.serve({hostname:'127.0.0.1',port:0,fetch(request){
  const pathname=new URL(request.url).pathname;
  if(pathname==='/')return new Response(Bun.file(new URL('../studio.html',import.meta.url)));
  if(pathname==='/creation.glb')return new Response(Bun.file(model));
  if(pathname==='/character-renderer.bundle.js')return new Response(Bun.file(new URL('../../public/character-renderer.bundle.js',import.meta.url)));
  if(/^\/characters\/(classic|moro|nori|tavi|rabbit|owl)(-low)?\.glb$/.test(pathname)||/^\/characters\/(classic|moro|nori|tavi|rabbit|owl)-normal\.png$/.test(pathname))return new Response(Bun.file(new URL('../../public'+pathname,import.meta.url)));
  return new Response(null,{status:404});
 }});
 let browser;const deadline=setTimeout(()=>void browser?.close(),25000);
 try{
  browser=await chromium.launch({timeout:20000,args:['--enable-unsafe-swiftshader']});
  const page=await browser.newPage({viewport:{width:1080,height:1080}});page.setDefaultTimeout(15000);
  await page.goto(server.url.href+'?capture');await page.waitForFunction(()=>window.studio);
  await page.evaluate(async()=>{await studio.load('/creation.glb');studio.stop();document.querySelector('#stage').style.width='1024px';studio.view(18,.82);studio.inspect('material','studio');});
  const save=async(output,angle,mode)=>{
   const png=await page.evaluate(([angle,mode])=>{studio.view(angle,.82);studio.inspect(mode,'studio');return studio.snapshot();},[angle,mode]);
   writeFileSync(output,Buffer.from(png.split(',')[1],'base64'));
  };
  await save(path,18,'material');
  if(reviewDirectory)for(const [name,angle,mode] of [['front',0,'material'],['side',90,'material'],['back',180,'material'],['neutral',25,'neutral']])await save(reviewDirectory+'/'+name+'.png',angle,mode);
  await page.evaluate(()=>studio.dispose());
 }finally{clearTimeout(deadline);await browser?.close();server.stop(true);}
}
if(import.meta.main)await renderCreationPortrait(process.argv[2],process.argv[3],{reviewDirectory:process.argv[4]});
