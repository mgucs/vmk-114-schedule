import {createServer} from 'node:http';
import {readFile} from 'node:fs/promises';
import path from 'node:path';
import {chromium} from 'playwright-core';

export const prefix='/vmk-114-schedule/';
export const root=path.resolve('test-results/dist');
const types={'.html':'text/html','.js':'application/javascript','.mjs':'application/javascript','.css':'text/css',
  '.json':'application/json','.webmanifest':'application/manifest+json','.woff2':'font/woff2','.jpg':'image/jpeg',
  '.svg':'image/svg+xml','.png':'image/png','.webp':'image/webp','.glb':'model/gltf-binary','.pdf':'application/pdf'};

export async function setup(intercept) {
  const server=createServer(async(req,res)=>{
    try {
      const url=new URL(req.url,'http://localhost');
      if(!url.pathname.startsWith(prefix))throw Error('scope');
      const name=url.pathname.slice(prefix.length);
      const file=path.resolve(root,name||'index.html');
      if(!file.startsWith(root+path.sep))throw Error('path');
      res.setHeader('Content-Type',types[path.extname(file)]||'application/octet-stream');
      if(intercept?.(name,res))return;
      res.end(await readFile(file));
    } catch {res.writeHead(404);res.end();}
  });
  const browser=await chromium.launch({channel:process.env.BROWSER_CHANNEL||'msedge',headless:true});
  browser.on('disconnected',()=>server.close());
  await new Promise(resolve=>server.listen(0,'127.0.0.1',resolve));
  return {browser,base:'http://127.0.0.1:'+server.address().port+prefix};
}
