import test from 'node:test';
import assert from 'node:assert/strict';
import {spawn} from 'node:child_process';
import {mkdtemp,readFile,rm,rename} from 'node:fs/promises';
import {tmpdir} from 'node:os';
import {join} from 'node:path';
import {once} from 'node:events';
const wait=ms=>new Promise(r=>setTimeout(r,ms));
async function launch(dir){const child=spawn(process.execPath,['server.mjs'],{cwd:new URL('..',import.meta.url),env:{...process.env,PORT:'0',HOST:'127.0.0.1',DATA_DIR:dir},stdio:['ignore','pipe','pipe']});let out='',err='';child.stdout.on('data',b=>out+=b);child.stderr.on('data',b=>err+=b);for(let i=0;i<150;i++){const m=out.match(/http:\/\/localhost:(\d+)/);if(m)return {child,url:`http://127.0.0.1:${m[1]}`};if(child.exitCode!==null)throw new Error(err);await wait(20);}child.kill();throw new Error('Server did not start.');}
async function stop(child){const done=once(child,'exit');child.kill();await done;}
test('HTTP room lifecycle, secure views, rollback, SSE, and durable restart',async()=>{
 const dir=await mkdtemp(join(tmpdir(),'island-test-'));let running;
 try{
 running=await launch(dir);
 const request=async(path,body,token)=>{const r=await fetch(running.url+path,{method:body?'POST':'GET',headers:{'Content-Type':'application/json',...(token?{Authorization:`Bearer ${token}`}:{})},body:body?JSON.stringify(body):undefined});return {status:r.status,data:await r.json()};};
 assert.equal((await fetch(running.url)).status,200);
 const a=(await request('/api/rooms',{name:'Captain A'})).data;
 const base=`/api/rooms/${a.code}`;
 const b=(await request(base+'/join',{name:'Captain B'})).data;
 assert.equal(b.state.players.length,2);
 assert.equal((await request(base)).status,401);
 assert.equal((await request(base,undefined,'bad-token')).status,401);
 let v=b.state.version;
 const stale=await request(base+'/action',{version:0,action:{type:'start'}},a.token);assert.equal(stale.status,409);
 const started=await request(base+'/action',{version:v,action:{type:'start'}},a.token);assert.equal(started.status,200);v=started.data.version;
 const bad=await request(base+'/action',{version:v,action:{type:'place',piece:started.data.pawns[0].id,to:'99,99'}},a.token);assert.equal(bad.status,400);
 assert.equal((await request(base,undefined,a.token)).data.version,v);
 const k=Object.entries(started.data.cells).find(([,c])=>c.land)[0],p=started.data.pawns.find(p=>p.owner===a.id);
 const placed=await request(base+'/action',{version:v,action:{type:'place',piece:p.id,to:k}},a.token);assert.equal(placed.status,200);v=placed.data.version;
 const bob=await request(base,undefined,b.token);assert.equal(bob.data.pawns.find(x=>x.id===p.id).value,undefined);assert.ok(Object.values(bob.data.cells).every(c=>!('back'in c)));
 const secondPawn=placed.data.pawns.find(x=>x.owner===b.id);
 const secondSpace=Object.entries(placed.data.cells).find(([space,c])=>c.land&&space!==k)[0];
 await rename(dir,dir+'-offline');
 try{const failed=await request(base+'/action',{version:v,action:{type:'place',piece:secondPawn.id,to:secondSpace}},b.token);assert.equal(failed.status,400);assert.equal((await request(base,undefined,b.token)).data.version,v);}finally{await rename(dir+'-offline',dir);}
 const concurrent=await Promise.all([1,2].map(()=>request(base+'/action',{version:v,action:{type:'place',piece:secondPawn.id,to:secondSpace}},b.token)));
 assert.deepEqual(concurrent.map(x=>x.status).sort(),[200,409]);v++;
 assert.equal((await request(base+'/join',{name:'Late guest'})).status,400);
 const cross=await fetch(running.url+base+'/action',{method:'POST',headers:{Origin:'https://other.example','Content-Type':'application/json',Authorization:`Bearer ${b.token}`},body:JSON.stringify({version:v,action:{type:'place'}})});assert.equal(cross.status,403);
 const abort=new AbortController();const events=await fetch(running.url+base+'/events',{headers:{Authorization:`Bearer ${a.token}`},signal:abort.signal});assert.equal(events.status,200);assert.match(events.headers.get('content-type'),/event-stream/);const reader=events.body.getReader();let str='';for(let i=0;i<4&&!str.includes('data:');i++)str+=new TextDecoder().decode((await reader.read()).value);assert.match(str,/data: /);abort.abort();await reader.cancel().catch(()=>{});
 const disk=JSON.parse(await readFile(join(dir,`${a.code}.json`),'utf8'));assert.equal(disk.game.version,v);assert.equal(disk.game.pawns.find(x=>x.id===p.id).pos,k);
 await stop(running.child);running=await launch(dir);
 const restored=await request(base,undefined,a.token);assert.equal(restored.status,200);assert.equal(restored.data.version,v);assert.equal(restored.data.pawns.find(x=>x.id===p.id).pos,k);
 }finally{if(running?.child.exitCode===null)await stop(running.child);await rm(dir,{recursive:true,force:true});}
});
