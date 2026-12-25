import { randomInt, randomUUID } from 'node:crypto';
export const COLORS = ['#ffb64d','#6ed9cb','#cc9cff','#fa7e94','#94b5ff'];
const DIRS = [[1,0],[0,1],[-1,1],[-1,0],[0,-1],[1,-1]];
export const key = (q,r) => `${q},${r}`;
export const neighbors = (g,k) => { const c=g.cells[k]; return c ? DIRS.map(([q,r])=>key(c.q+q,c.r+r)).filter(k=>g.cells[k]) : []; };
const shuffle = a => { for(let i=a.length-1;i>0;i--){const j=randomInt(i+1); [a[i],a[j]]=[a[j],a[i]];} return a; };
const fail = s => {throw new Error(s);};
const active = g => g.players[g.turn];
const cell = (g,k) => g.cells[k] || fail('Choose a board space.');
const water = c => c && !c.land && !c.rescue && !c.volcano;
const viable = c => c && !c.volcano;
const at = (list,k) => list.filter(x=>x.pos===k);
const raftAt = (g,k) => g.rafts.find(x=>x.pos===k);
const kaijuAt = (g,k) => g.creatures.find(x=>x.type==='kaiju'&&x.pos===k);
const alive = p => p.pos !== null && p.pos !== 'saved';
const controlled = (g,b,id) => { const counts=g.players.map(p=>g.pawns.filter(x=>x.raft===b.id&&x.owner===p.id).length); return !Math.max(...counts)||counts[g.players.findIndex(p=>p.id===id)]===Math.max(...counts); };
const log = (g,s) => { g.log.push(s); g.log=g.log.slice(-100); };
const definitions = {
 beach: ['shark','shark','shark','kaiju','kaiju','kaiju','raft','paddles','paddles','dolphin','dolphin','dolphin','die','die','repellent','repellent'],
 forest: ['shark','shark','shark','kaiju','kaiju','raft','raft','raft','whirlpool','whirlpool','dolphin','dive','dive','die','die','repellent'],
 mountain: ['whirlpool','whirlpool','whirlpool','whirlpool','volcano','volcano','volcano','volcano']
};
export function createGame(host, name) {
 return { id:randomUUID(),version:0,host,stage:'lobby',players:[{id:host,name:name.slice(0,24),color:COLORS[0],hand:[]}],cells:{},pawns:[],rafts:[],creatures:[],turn:0,round:1,log:['Expedition created. Invite your crew.'],pending:null,queue:[],volcanoes:0};
}
export function joinGame(g,id,name) {
 if(g.stage!=='lobby') fail('This expedition has already started.');
 if(g.players.length>=5) fail('This room has five players already.');
 if(g.players.some(p=>p.id===id)) return;
 g.players.push({id,name:name.slice(0,24),color:COLORS[g.players.length],hand:[]}); log(g,`${name.slice(0,24)} joined the crew.`);
}
export function startGame(g) {
 if(g.players.length<2) fail('Invite at least one friend to begin.');
 // Pointy axial coordinates transcribed from the 2024 setup diagram.
 // Thirteen staggered rows: 11 full cells on even rows, 12 on odd rows.
 for(let r=-6;r<=6;r++) for(let q=-5-Math.ceil(r/2);q<=5-Math.floor(r/2);q++)g.cells[key(q,r)]={q,r,land:null,rescue:false,volcano:false};
 const shores=[[-2,-6],[-3,-5],[8,-6],[8,-5],[-8,6],[-8,5],[2,6],[3,5]];
 for(const [q,r] of shores)g.cells[key(q,r)].rescue=true;
 const islandRows={ '-3':[0,1,2,3], '-2':[-1,0,1,2,3], '-1':[-3,-2,-1,0,1,2,3,4], '0':[-3,-2,-1,1,2,3], '1':[-4,-3,-2,-1,0,1,2,3], '2':[-3,-2,-1,0,1], '3':[-3,-2,-1,0] };
 const island=Object.entries(islandRows).flatMap(([r,qs])=>qs.map(q=>g.cells[key(q,Number(r))]));
 const tiles=shuffle(Object.entries(definitions).flatMap(([land,backs])=>backs.map(back=>({land,back}))));
 island.forEach((c,i)=>Object.assign(c,tiles[i]));
 [[0,0],[-2,-5],[7,-4],[-7,4],[2,5]].forEach(([q,r],i)=>g.creatures.push({id:`serpent-${i}`,type:'serpent',pos:key(q,r)}));
 for(const p of g.players){ const n=g.players.length===2?20:10; const values=shuffle(Array.from({length:n},(_,i)=>[1,1,2,2,3,3,4,4,5,5][i%10])); p.raftSupply=g.players.length===2?4:2; for(let i=0;i<n;i++)g.pawns.push({id:`${p.id}-${i}`,owner:p.id,value:values[i],pos:null,raft:null,placed:false}); }
 g.stage='setup'; g.phase='place'; log(g,'Place your adventurers in turn. Memorize their treasure values.');
}
function kill(g,p){p.pos=null;p.raft=null;p.dead=true;}
function destroyRaft(g,b){g.pawns.filter(p=>p.raft===b.id).forEach(p=>p.raft=null); g.rafts=g.rafts.filter(x=>x.id!==b.id);}
function finishIfNeeded(g){ if(g.stage!=='playing')return; if(g.volcanoes>=3||g.pawns.every(p=>!alive(p))){g.stage='finished';g.pending=null;g.queue=[]; log(g,g.volcanoes>=3?'The third volcano erupted. The expedition is over!':'Every adventurer has been rescued or lost.');} }
function board(g,k){const b=raftAt(g,k);if(!b)return;let room=3-g.pawns.filter(p=>p.raft===b.id).length;const swimmers=at(g.pawns,k).filter(p=>!p.raft); if(swimmers.length<=room)swimmers.forEach(p=>p.raft=b.id);else if(room>0)g.queue.unshift({type:'boarding',pos:k,raft:b.id,count:room});}
function nextTurn(g){g.turn=(g.turn+1)%g.players.length;if(g.turn===0)g.round++;g.phase='action';const hasAdventurers=g.pawns.some(p=>p.owner===active(g).id&&alive(p));g.moves=hasAdventurers?3:0;g.swum=[];g.sinks=hasAdventurers?1:2;log(g,`${active(g).name}'s turn.`);}
function canCreature(g,c,k){return viable(g.cells[k])&&!g.cells[k].rescue&&(c.type==='kaiju'||water(g.cells[k]))&&(!kaijuAt(g,k)||c.type==='kaiju');}
function attack(g,c){
 const ps=at(g.pawns,c.pos),bs=at(g.rafts,c.pos),cs=at(g.creatures,c.pos).filter(x=>x.id!==c.id);
 const affected=c.type==='shark'?ps.filter(p=>!p.raft):ps;
 if(!affected.length&&!bs.length&&!(c.type==='kaiju'&&cs.length))return false;
 if(c.type==='shark'&&!affected.length)return false;
 g.queue.unshift({type:'attack',creature:c.id,defended:[]});return true;
}
function pump(g){
 finishIfNeeded(g); if(g.stage==='finished')return;
 while(!g.pending&&g.queue.length){const task=g.queue.shift();
 if(task.type==='attack'){
 const c=g.creatures.find(c=>c.id===task.creature);if(!c)continue;
 const ps=at(g.pawns,c.pos).filter(p=>c.type!=='shark'||!p.raft);
 if(c.type!=='serpent'){
 const defender=g.players.find(p=>ps.some(x=>x.owner===p.id)&&p.hand.some(t=>t.type==='repellent')&&!task.defended.includes(p.id));
 if(defender){g.pending={type:'defend',owner:defender.id,creature:c.id,task};continue;}
 }
 if(c.type==='serpent'){at(g.rafts,c.pos).forEach(b=>destroyRaft(g,b));ps.forEach(p=>kill(g,p));log(g,'A sea serpent swallowed everything in its path.');}
 if(c.type==='shark'){ps.forEach(p=>kill(g,p));log(g,`A shark caught ${ps.length} swimmer${ps.length===1?'':'s'}.`);}
 if(c.type==='kaiju'){
 at(g.rafts,c.pos).forEach(b=>destroyRaft(g,b));
 const tasks=[...at(g.pawns,c.pos).map(p=>({type:'push',pawn:p.id,from:c.pos})),...at(g.creatures,c.pos).filter(x=>x.id!==c.id).map(x=>({type:'displace',creature:x.id,from:c.pos}))];g.queue.unshift({type:'kaijuOrder',tasks});
 log(g,'A kaiju destroys rafts and scatters the adventurers.');
 }
 } else if(task.type==='push'){
 const p=g.pawns.find(p=>p.id===task.pawn);if(!p||!alive(p)||p.pos!==task.from)continue;
 const options=neighbors(g,task.from).filter(k=>viable(g.cells[k])&&!kaijuAt(g,k));
 if(!options.length){kill(g,p);continue;}g.pending={...task,owner:active(g).id,options};
 } else if(task.type==='kaijuOrder'){
 const tasks=task.tasks.filter(t=>t.type==='push'?g.pawns.some(p=>p.id===t.pawn&&p.pos===t.from):g.creatures.some(c=>c.id===t.creature&&c.pos===t.from));
 if(!tasks.length)continue;
 if(tasks.length===1){g.queue.unshift(tasks[0]);continue;}
 g.pending={type:'kaijuOrder',owner:active(g).id,options:tasks.map(t=>t.pawn||t.creature),tasks};
 } else if(task.type==='displace'){
 const c=g.creatures.find(x=>x.id===task.creature);if(!c||c.pos!==task.from)continue;
 const options=neighbors(g,task.from).filter(k=>canCreature(g,c,k));
 if(task.canStop)options.push('stop');
 if(!options.length){g.creatures=g.creatures.filter(x=>x.id!==c.id);continue;}
 g.pending={...task,left:task.left||(c.type==='serpent'?1:2),owner:active(g).id,options};
 } else if(task.type==='boarding'){
 if(!g.rafts.some(b=>b.id===task.raft))continue;
 const options=at(g.pawns,task.pos).filter(p=>!p.raft).map(p=>p.id); const capacity=3-g.pawns.filter(p=>p.raft===task.raft).length;
 if(capacity<=0)continue;if(options.length<=capacity){options.forEach(id=>g.pawns.find(p=>p.id===id).raft=task.raft);continue;}
 g.pending={...task,count:Math.min(task.count,capacity),owner:active(g).id,options};
 } else if(task.type==='checkAttacks') {for(const c of at(g.creatures,task.pos))attack(g,c);}
 else if(task.type==='abilityStep'){
 const piece=task.kind==='raft'?g.rafts.find(b=>b.id===task.piece):g.pawns.find(p=>p.id===task.piece&&alive(p));
 if(piece&&(task.kind!=='raft'||controlled(g,piece,active(g).id))){if(task.kind==='raft')moveRaft(g,piece.id,task.to,true);else movePawn(g,piece.id,task.to,true);}
 }
 else if(task.type==='finishCreature'){g.creatureMove=null;if(task.returnPhase==='action')g.phase='action';else nextTurn(g);}
 else if(task.type==='afterSink'){finishIfNeeded(g);if(g.stage==='finished')return;g.sinks--;if(g.sinks<=0)g.phase='roll';else if(!Object.values(g.cells).some(c=>c.land))g.phase='roll';}
 finishIfNeeded(g);if(g.stage==='finished')return;
 }
}
export const distance=(a,b)=>Math.max(Math.abs(a.q-b.q),Math.abs(a.r-b.r),Math.abs(a.q+a.r-b.q-b.r));
function arrive(g,p,k){p.pos=k;p.raft=null;if(g.cells[k].rescue){p.pos='saved';log(g,`${g.players.find(x=>x.id===p.owner).name} rescued an adventurer.`);return;}board(g,k);for(const c of at(g.creatures,k))attack(g,c);}
function movePawn(g,id,k,free=false){
 const p=g.pawns.find(x=>x.id===id);if(!p||p.owner!==active(g).id||!alive(p))fail('Choose one of your adventurers.');
 if(!neighbors(g,p.pos).includes(k)||!viable(cell(g,k))||kaijuAt(g,k))fail('Choose an adjacent accessible space.');
 const swim=(!p.raft&&water(cell(g,p.pos)))||(water(cell(g,k))&&(!raftAt(g,k)||g.pawns.filter(p=>p.raft===raftAt(g,k).id).length>=3));
 if(!free&&swim&&g.swum.includes(p.id))fail('Each adventurer may swim only once per turn.');
 if(!free&&swim)g.swum.push(p.id);
 arrive(g,p,k);if(!free)g.moves--;
}
function moveRaft(g,id,k,free=false){
 const b=g.rafts.find(x=>x.id===id);if(!b||!controlled(g,b,active(g).id))fail('You do not control this raft.');
 if(!neighbors(g,b.pos).includes(k)||!water(cell(g,k))||raftAt(g,k)||kaijuAt(g,k))fail('Rafts need an adjacent unoccupied water space.');
 b.pos=k;g.pawns.filter(p=>p.raft===b.id).forEach(p=>p.pos=k);board(g,k);if(g.queue.some(t=>t.type==='boarding'))g.queue.push({type:'checkAttacks',pos:k});else for(const c of at(g.creatures,k))attack(g,c);if(!free)g.moves--;
}
function roll(g,returnPhase){const type=['serpent','serpent','shark','shark','kaiju','kaiju'][randomInt(6)];g.die=type;log(g,`${active(g).name} rolled ${type==='serpent'?'a sea serpent':`a ${type}`}.`);if(!g.creatures.some(c=>c.type===type&&neighbors(g,c.pos).some(k=>canCreature(g,c,k)))){log(g,'No matching creature can move on the board.');if(returnPhase==='action')g.phase='action';else nextTurn(g);}else {g.phase='creature';g.creatureMove={type,left:type==='serpent'?1:2,id:null,returnPhase};}}
function makeRaft(g,k){if(g.rafts.length<12){g.rafts.push({id:randomUUID(),pos:k});board(g,k);}else {const options=g.rafts.filter(b=>!g.pawns.some(p=>p.raft===b.id)).map(b=>b.id);if(options.length)g.pending={type:'relocateRaft',owner:active(g).id,options,pos:k};}}
function sink(g,k){
 const c=cell(g,k),order=['beach','forest','mountain'];const lowest=order.find(type=>Object.values(g.cells).some(c=>c.land===type));if(!c.land||c.land!==lowest)fail(`Remove a ${lowest} tile first.`);
 const back=c.back;c.land=null;delete c.back;log(g,`${active(g).name} sank a ${lowest} tile.`);
 const abilities=['paddles','dolphin','dive','die','repellent'];
 if(abilities.includes(back)){active(g).hand.push({id:randomUUID(),type:back});log(g,'An ability was recovered and kept secret.');}
 else {
 log(g,`The tile revealed ${back}.`);
 if(back==='volcano'){c.volcano=true;g.volcanoes++;at(g.pawns,k).forEach(p=>kill(g,p));g.creatures=g.creatures.filter(x=>x.pos!==k);at(g.rafts,k).forEach(b=>destroyRaft(g,b));}
 if(back==='whirlpool'){const area=[k,...neighbors(g,k).filter(k=>water(g.cells[k]))];g.pawns.filter(p=>area.includes(p.pos)).forEach(p=>kill(g,p));g.rafts=g.rafts.filter(b=>!area.includes(b.pos));g.creatures=g.creatures.filter(x=>!area.includes(x.pos));}
 if(back==='raft'&&!kaijuAt(g,k))makeRaft(g,k);
 if(back==='shark'||back==='kaiju'){
 const existing=g.creatures.filter(c=>c.type===back),max=back==='shark'?6:2;
 if(!kaijuAt(g,k)||back==='kaiju'){
 if(existing.length<max){const cr={id:randomUUID(),type:back,pos:k};g.creatures.push(cr);attack(g,cr);}
 else g.pending={type:'spawn',owner:active(g).id,options:existing.map(x=>x.id),pos:k};
 }
 }
 }
 g.queue.push({type:'afterSink'});
}
function choose(g,who,a){const p=g.pending;if(who!==p.owner)fail('Waiting for another player to choose.');
 if(p.type==='defend'){
 const player=g.players.find(x=>x.id===who);if(a.use){const i=player.hand.findIndex(t=>t.type==='repellent');if(i<0)fail('No repellent available.');player.hand.splice(i,1);g.creatures=g.creatures.filter(x=>x.id!==p.creature);log(g,`${player.name} used repellent. Everyone in that space is safe.`);}else {p.task.defended.push(who);g.queue.unshift(p.task);}g.pending=null;
 }else {
 if(!p.options.includes(a.target))fail('Choose one of the highlighted options.');g.pending=null;
 if(p.type==='push'){arrive(g,g.pawns.find(x=>x.id===p.pawn),a.target);}
 if(p.type==='spawn'){const c=g.creatures.find(x=>x.id===a.target);c.pos=p.pos;attack(g,c);}
 if(p.type==='displace'&&a.target!=='stop'){const c=g.creatures.find(x=>x.id===p.creature);c.pos=a.target;const stopped=attack(g,c);if(p.left>1&&!stopped)g.queue.unshift({...p,from:a.target,left:p.left-1,canStop:true});}
 if(p.type==='kaijuOrder'){const chosen=p.tasks.find(t=>(t.pawn||t.creature)===a.target);g.queue.unshift(chosen,{type:'kaijuOrder',tasks:p.tasks.filter(t=>t!==chosen)});}
 if(p.type==='boarding'){g.pawns.find(x=>x.id===a.target).raft=p.raft;if(p.count>1)g.queue.unshift({...p,count:p.count-1});}
 if(p.type==='relocateRaft'){g.rafts.find(x=>x.id===a.target).pos=p.pos;board(g,p.pos);}
 }
}
function useAbility(g,a){const hand=active(g).hand;const t=hand.find(t=>t.id===a.tile);if(!t)fail('Ability not in your hand.');
 if(t.type==='repellent'){
 const c=g.creatures.find(c=>c.id===a.piece);if(!c||c.type==='serpent'||!at(g.pawns,c.pos).some(p=>p.owner===active(g).id))fail('Repellent needs a shark or kaiju sharing your adventurer’s space.');g.creatures=g.creatures.filter(x=>x.id!==c.id);
 }else if(t.type==='die'){roll(g,'action');}
 else if(t.type==='dive'){
 const c=g.creatures.find(c=>c.id===a.piece);if(!c||!water(cell(g,a.to))||at(g.pawns,a.to).length||raftAt(g,a.to)||at(g.creatures,a.to).length)fail('Dive requires a creature and an empty water space.');c.pos=a.to;
 }else {
 if(!Array.isArray(a.path)||a.path.length<1||a.path.length>2)fail('Choose a path of one or two spaces.');
 const kind=t.type==='paddles'?'raft':'pawn';
 const piece=kind==='raft'?g.rafts.find(b=>b.id===a.piece):g.pawns.find(p=>p.id===a.piece);
 if(kind==='raft'&&(!piece||!controlled(g,piece,active(g).id)))fail('Choose an empty raft or a raft you control.');
 if(kind==='pawn'&&(!piece||piece.owner!==active(g).id||!water(g.cells[piece.pos])||piece.raft))fail('Choose one of your swimmers.');
 let from=piece.pos;
 for(let i=0;i<a.path.length;i++){
 const to=a.path[i],c=cell(g,to);
 if(!neighbors(g,from).includes(to)||!viable(c)||kaijuAt(g,to))fail('Choose a legal adjacent path.');
 if(kind==='raft'&&(!water(c)||g.rafts.some(b=>b.id!==piece.id&&b.pos===to)))fail('Rafts need unoccupied water spaces.');
 if(kind==='pawn'&&i<a.path.length-1&&(!water(c)||(raftAt(g,to)&&g.pawns.filter(p=>p.raft===raftAt(g,to).id).length<3)))fail('Only the final dolphin space can be land.');
 from=to;
 }
 // The second step resumes after attack/boarding choices; eliminated pieces cannot continue.
 if(kind==='raft')moveRaft(g,piece.id,a.path[0],true);else movePawn(g,piece.id,a.path[0],true);
 if(a.path.length===2)g.queue.push({type:'abilityStep',kind,piece:piece.id,to:a.path[1]});

 }
 hand.splice(hand.findIndex(x=>x.id===t.id),1);log(g,`${active(g).name} used ${t.type}.`);
}
export function act(g,who,a){
 if(!a||typeof a.type!=='string')fail('Invalid action.');
 if(a.type==='start'){if(who!==g.host||g.stage!=='lobby')fail('Only the host can start the room.');startGame(g);return;}
 if(g.pending){if(a.type!=='choose')fail('Resolve the pending choice first.');choose(g,who,a);pump(g);return;}
 if(who!==active(g).id)fail('Wait for your turn.');
 if(g.stage==='setup'){
 const c=cell(g,a.to);
 if(g.phase==='place'){
 const pawn=g.pawns.find(p=>p.id===a.piece);if(a.type!=='place'||!pawn||pawn.owner!==who||pawn.placed||!c.land)fail('Select an unplaced adventurer and an island tile.');
 const count=at(g.pawns,a.to).length,empty=Object.values(g.cells).some(c=>c.land&&!at(g.pawns,key(c.q,c.r)).length);
 if(count>=(empty?1:2))fail('Fill empty tiles before sharing tiles.');pawn.placed=true;pawn.pos=a.to;
 if(g.pawns.every(p=>p.placed)){g.phase='rafts';g.turn=0;log(g,'Place your rafts on empty water beside the island.');}else g.turn=(g.turn+1)%g.players.length;
 }else {
 if(a.type!=='placeRaft'||!water(c)||raftAt(g,a.to)||at(g.creatures,a.to).length||!neighbors(g,a.to).some(k=>g.cells[k].land))fail('Choose empty water adjacent to land.');
 g.rafts.push({id:randomUUID(),pos:a.to});active(g).raftSupply--;g.turn=(g.turn+1)%g.players.length;
 if(g.players.every(p=>p.raftSupply===0)){g.stage='playing';g.turn=g.players.length-1;nextTurn(g);g.round=1;log(g,'The island is sinking. Treasure values are now hidden.');}
 }return;
 }
 if(g.stage!=='playing')fail('The expedition is not in progress.');
 if(g.phase==='action'){
 if(a.type==='move'){if(g.moves<1)fail('All three movements are spent.');if(a.kind==='raft')moveRaft(g,a.piece,a.to);else movePawn(g,a.piece,a.to);}
 else if(a.type==='ability')useAbility(g,a);
 else if(a.type==='endAction'){g.phase='sink';}
 else fail('Move a piece, use an ability, or finish actions.');
 }else if(g.phase==='sink'){if(a.type!=='sink')fail('Choose an island tile to sink.');sink(g,a.to);}
 else if(g.phase==='roll'){if(a.type!=='roll')fail('Roll the creature die.');roll(g,'turn');}
 else if(g.phase==='creature'){
 const m=g.creatureMove;
 if(a.type==='endCreature'){if(m.left===(m.type==='serpent'?1:2))fail('You must move a creature at least one space.');g.queue.push({type:'finishCreature',returnPhase:m.returnPhase});}
 else if(a.type==='moveCreature'){
 const c=g.creatures.find(c=>c.id===a.piece);if(!c||c.type!==m.type||(m.id&&m.id!==c.id)||!neighbors(g,c.pos).includes(a.to)||!canCreature(g,c,a.to))fail('Choose a matching creature and a legal adjacent space.');
 c.pos=a.to;m.id=c.id;m.left--;const stopped=attack(g,c);if(m.left===0||stopped)g.queue.push({type:'finishCreature',returnPhase:m.returnPhase});
 }else fail('Move the rolled creature.');
 }
 pump(g);
}
export function view(g,who){
 const result=structuredClone(g);delete result.host;delete result.queue;
 for(const c of Object.values(result.cells))delete c.back;
 result.players=result.players.map(p=>({...p,host:p.id===g.host,hand:p.id===who||g.stage==='finished'?p.hand:p.hand.map(()=>({type:'hidden'}))}));
 result.pawns=result.pawns.map(p=>{if(!(g.stage==='finished'||(g.stage==='setup'&&p.owner===who)))delete p.value;return p;});
 if(result.pending?.task)delete result.pending.task;if(result.pending?.tasks)delete result.pending.tasks;
 result.you=who;return result;
}
