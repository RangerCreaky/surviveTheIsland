import http from 'node:http';
import { readFile, writeFile, rename, mkdir, readdir } from 'node:fs/promises';
import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { randomBytes, timingSafeEqual } from 'node:crypto';
import {createGame,joinGame,act,view} from './game.mjs';
const root=dirname(fileURLToPath(import.meta.url));
const data=resolve(process.env.DATA_DIR||resolve(root,'data'));
await mkdir(data,{recursive:true});
const rooms=new Map(), streams=new Map(), rates=new Map();
for(const f of await readdir(data)){if(!/^[A-Z]{6}\.json$/.test(f))continue;try{const r=JSON.parse(await readFile(resolve(data,f),'utf8'));rooms.set(f.slice(0,-5),r);}catch{console.error(`Could not load saved room ${f}`);}}
const saves=new Map();
function save(code,snapshot=rooms.get(code)){const contents=JSON.stringify(snapshot);const p=(saves.get(code)||Promise.resolve()).catch(()=>{}).then(async()=>{await writeFile(resolve(data,`${code}.tmp`),contents,{mode:0o600});await rename(resolve(data,`${code}.tmp`),resolve(data,`${code}.json`));});saves.set(code,p);return p;}
const mutations=new Map();
async function mutate(code,fn){
 const previous=mutations.get(code)||Promise.resolve();
 const operation=previous.catch(()=>{}).then(async()=>{
 const current=rooms.get(code),candidate=structuredClone(current);
 fn(candidate);
 await save(code,candidate);
 // Keep the room object stable for existing stream close handlers.
 Object.assign(current,candidate);
 publish(current);
 return current;
 });
 mutations.set(code,operation);
 return operation;
}
function state(r,id){return {code:r.code,...view(r.game,id),online:r.game.players.filter(p=>[...(streams.get(r.code)||[])].some(s=>s.id===p.id)).map(p=>p.id)};}
function publish(r){for(const s of streams.get(r.code)||[])s.res.write(`data: ${JSON.stringify(state(r,s.id))}\n\n`);}
function json(res,status,obj){res.writeHead(status,{'Content-Type':'application/json','Cache-Control':'no-store'});res.end(JSON.stringify(obj));}
function authorized(req,r){const token=req.headers.authorization?.replace(/^Bearer /,'');if(!token)return null;return Object.entries(r.tokens).find(([,t])=>token.length===t.length&&timingSafeEqual(Buffer.from(token),Buffer.from(t)))?.[0];}
async function body(req){let str='';for await(const chunk of req){str+=chunk;if(str.length>16384)throw new Error('Request too large.');}return JSON.parse(str||'{}');}
function limit(req){const k=req.socket.remoteAddress,now=Date.now(),r=rates.get(k)||{time:now,n:0};if(now-r.time>60000){r.time=now;r.n=0;}r.n++;rates.set(k,r);return r.n<400;}
const types={'.html':'text/html; charset=utf-8','.css':'text/css; charset=utf-8','.js':'text/javascript; charset=utf-8','.svg':'image/svg+xml'};
const server=http.createServer(async(req,res)=>{
 res.setHeader('X-Content-Type-Options','nosniff');res.setHeader('Referrer-Policy','same-origin');res.setHeader('X-Frame-Options','DENY');
 res.setHeader('Content-Security-Policy',"default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; connect-src 'self'; frame-ancestors 'none'");
 try{
 const url=new URL(req.url,'http://localhost');
 if(url.pathname==='/health'){json(res,200,{ok:true});return;}
 if(url.pathname.startsWith('/api/')){
 if(!limit(req)){json(res,429,{error:'Too many requests. Try again in a moment.'});return;}
 if(req.method==='POST'&&req.headers.origin&&req.headers.origin!==`http://${req.headers.host}`&&req.headers.origin!==`https://${req.headers.host}`){json(res,403,{error:'Cross-origin requests are not allowed.'});return;}
 if(url.pathname==='/api/rooms'&&req.method==='POST'){
 if(rooms.size>=500)throw new Error('Server room limit reached.');
 const b=await body(req);if(typeof b.name!=='string'||!b.name.trim())throw new Error('Enter your name.');
 let code;do{code=Array.from({length:6},()=>String.fromCharCode(65+randomBytes(1)[0]%26)).join('');}while(rooms.has(code));
 const id=randomBytes(12).toString('hex'),token=randomBytes(32).toString('hex');const r={code,tokens:{[id]:token},game:createGame(id,b.name.trim())};rooms.set(code,r);await save(code);json(res,201,{code,id,token,state:state(r,id)});return;
 }
 const m=url.pathname.match(/^\/api\/rooms\/([A-Z]{6})(?:\/(join|action|events))?$/);if(!m){json(res,404,{error:'Not found.'});return;}
 const [,code,endpoint]=m,r=rooms.get(code);if(!r){json(res,404,{error:'Room not found. Check the six-letter code.'});return;}
 if(endpoint==='join'&&req.method==='POST'){
 const b=await body(req);if(typeof b.name!=='string'||!b.name.trim())throw new Error('Enter your name.');
 const id=randomBytes(12).toString('hex'),token=randomBytes(32).toString('hex');const updated=await mutate(code,draft=>{joinGame(draft.game,id,b.name.trim());draft.tokens[id]=token;draft.game.version++;});json(res,200,{code,id,token,state:state(updated,id)});return;
 }
 const id=authorized(req,r);if(!id){json(res,401,{error:'Your seat key is missing. Rejoin using the browser where you created this seat.'});return;}
 if(endpoint==='events'&&req.method==='GET'){
 res.writeHead(200,{'Content-Type':'text/event-stream','Cache-Control':'no-cache','Connection':'keep-alive','X-Accel-Buffering':'no'});res.write(': connected\n\n');
 const s={id,res};if(!streams.has(code))streams.set(code,new Set());streams.get(code).add(s);publish(r);const timer=setInterval(()=>res.write(': heartbeat\n\n'),20000);
 req.on('close',()=>{clearInterval(timer);streams.get(code)?.delete(s);publish(r);});return;
 }
 if(endpoint==='action'&&req.method==='POST'){
 const b=await body(req);
 const updated=await mutate(code,draft=>{
 if(b.version!==draft.game.version){const e=new Error('The board changed. Please try your action again.');e.status=409;e.state=state(draft,id);throw e;}
 act(draft.game,id,b.action);draft.game.version++;
 });
 json(res,200,state(updated,id));return;

 }
 if(!endpoint&&req.method==='GET'){json(res,200,state(r,id));return;}
 json(res,405,{error:'Method not allowed.'});return;
 }
 if(req.method!=='GET'&&req.method!=='HEAD'){res.writeHead(405);res.end();return;}
 const files={'/':'index.html','/index.html':'index.html','/app.js':'app.js','/style.css':'style.css'};
 const file=files[url.pathname];if(!file){res.writeHead(404);res.end('Not found');return;}
 const content=await readFile(resolve(root,'public',file));res.writeHead(200,{'Content-Type':types[file.slice(file.lastIndexOf('.'))],'Cache-Control':'no-cache'});res.end(req.method==='HEAD'?undefined:content);
 }catch(e){json(res,e.status||400,{error:e.message||'Unable to complete the action.',...(e.state?{state:e.state}:{})});}
});
setInterval(()=>{const now=Date.now();for(const [k,v]of rates)if(now-v.time>120000)rates.delete(k);},60000).unref();
const port=Number(process.env.PORT||3000),host=process.env.HOST||'0.0.0.0';
server.listen(port,host,()=>console.log(`Survive the Island is ready at http://localhost:${server.address().port}\nListening on ${host}. Game saves: ${data}`));
