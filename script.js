const $ = id => document.getElementById(id);
const GLYPH = {p:'♟',n:'♞',b:'♝',r:'♜',q:'♛',k:'♚'};
const NAME = {p:'pion',n:'kuda',b:'gajah',r:'benteng',q:'menteri',k:'raja'};
let game = new Chess(), redo = [], sel = null, flip = false, over = '', hint = null, hintLv = 0, evalW = 0;
let clock = {w:0,b:0}, inc = 0, tick = Date.now(), engine, job = null, pending = null, token = 0;

// Engine: satu pencarian sekaligus; hasil lama dibuang
async function startEngine(){
  try{
    const url='https://cdnjs.cloudflare.com/ajax/libs/stockfish.js/10.0.2/stockfish.js';
    engine = new Worker(URL.createObjectURL(new Blob([`importScripts('${url}')`],{type:'text/javascript'})));
    engine.onmessage = e => onEngine(String(e.data));
    engine.onerror = () => $('coach').textContent='Engine gagal dimuat. Cek koneksi, lalu muat ulang.';
    engine.postMessage('uci');
    maybeAI();
  }catch(e){ $('coach').textContent='Engine gagal: '+e.message; }
}
function search(opts, done){
  const next = {...opts, fen:game.fen(), token, done};
  if(job){ pending = next; engine.postMessage('stop'); } else run(next);
}
function run(j){
  job = j;
  engine.postMessage('setoption name Skill Level value '+j.skill);
  engine.postMessage('position fen '+j.fen);
  engine.postMessage('go depth '+j.depth);
}
function onEngine(line){
  if(!job) return;
  const m = line.match(/score (cp|mate) (-?\d+)/);
  if(m && job.token===token){
    let v = m[1]==='cp' ? +m[2] : (+m[2]>0 ? 10000 : -10000);
    evalW = job.fen.split(' ')[1]==='w' ? v : -v;
    $('bar').firstChild.style.height = Math.max(3,Math.min(97,50+evalW/20))+'%';
  }
  if(line.startsWith('bestmove')){
    const j = job; job = null;
    if(pending){ const p = pending; pending = null; run(p); }
    else if(j.token===token){ const u=line.split(' ')[1]; if(u!=='(none)') j.done({from:u.slice(0,2),to:u.slice(2,4),promotion:u[4]}); }
  }
}
function cancel(){ token++; pending=null; if(job) engine.postMessage('stop'); hint=null; hintLv=0; sel=null; $('coach').textContent=''; }

const aiTurn = () => $('mode').value==='cvc' || ($('mode').value==='ai' && game.turn()!==$('side').value);
const ended = () => over || game.game_over();
function maybeAI(){
  if(!engine || ended() || !aiTurn()) return;
  const [skill,depth] = $('level').value.split(',');
  search({skill,depth}, mv => setTimeout(()=>{ if(!ended() && aiTurn()) play(mv); },300));
}
function play(mv){
  const t = game.turn();
  if(!game.move(mv)) return;
  if(!over && clock[t]>0) clock[t]+=inc;
  redo=[]; cancel(); tick=Date.now(); render(); save(); maybeAI();
}
function askPromo(){
  return new Promise(res=>{ const d=$('promo');
    d.onclick=e=>{ if(e.target.value){ d.close(); res(e.target.value); } };
    d.showModal(); });
}
async function click(s){
  if(ended() || aiTurn()) return;
  const mv = sel && game.moves({square:sel,verbose:true}).find(m=>m.to===s);
  if(mv){
    const from=sel, promotion = mv.flags.includes('p') ? await askPromo() : undefined;
    return play({from,to:s,promotion});
  }
  const p=game.get(s); sel = p && p.color===game.turn() ? s : null; render();
}
function status(){
  if(over) return over;
  const who = game.turn()==='w'?'Putih':'Hitam';
  if(game.in_checkmate()) return 'Skakmat! '+(who==='Putih'?'Hitam':'Putih')+' menang.';
  if(game.in_stalemate()) return 'Remis: stalemate.';
  if(game.insufficient_material()) return 'Remis: bidak tidak cukup.';
  if(game.in_threefold_repetition()) return 'Remis: posisi berulang tiga kali.';
  if(game.in_draw()) return 'Remis: aturan 50 langkah.';
  return 'Giliran '+who+(game.in_check()?' (skak!)':'');
}
function xy(s){ let x=s.charCodeAt(0)-97, y=8-s[1]; return flip?[7-x,7-y]:[x,y]; }
function render(){
  const moves = sel ? game.moves({square:sel,verbose:true}) : [];
  const last = game.history({verbose:true}).pop();
  $('board').innerHTML='';
  for(let i=0;i<64;i++){
    const k=flip?63-i:i, f=k%8, r=8-Math.floor(k/8), s='abcdefgh'[f]+r, p=game.get(s);
    const b=document.createElement('button'), m=moves.find(m=>m.to===s);
    b.className='sq'+((f+r)%2?' d':'');
    if(p){ b.textContent=GLYPH[p.type]+'\uFE0E'; b.classList.add(p.color);
      if(p.type==='k'&&p.color===game.turn()&&game.in_check()) b.classList.add('check'); }
    if(s===sel) b.classList.add('sel');
    if(last&&(s===last.from||s===last.to)) b.classList.add('last');
    if(m) b.classList.add(p||m.flags.includes('e')?'cap':'dot');
    if(hint&&(s===hint.from||(hintLv>2&&s===hint.to))) b.classList.add('hint');
    b.setAttribute('aria-label',s+(p?' '+NAME[p.type]+(p.color==='w'?' putih':' hitam'):''));
    b.onclick=()=>click(s); $('board').append(b);
  }
  $('arrow').innerHTML='';
  if(hint&&hintLv>2){
    const [a,b]=xy(hint.from),[c,d]=xy(hint.to);
    $('arrow').innerHTML=`<defs><marker id="h" viewBox="0 0 4 4" refX="2" refY="2" markerWidth="3" markerHeight="3" orient="auto"><path d="M0 0L4 2L0 4z" fill="#39a96b"/></marker></defs><line x1="${a+.5}" y1="${b+.5}" x2="${c+.5}" y2="${d+.5}" stroke="#39a96b" stroke-width=".15" opacity=".85" marker-end="url(#h)"/>`;
  }
  $('status').textContent=status();
  const h=game.history(), rows=[];
  for(let i=0;i<h.length;i+=2) rows.push(`<li>${h[i]} ${h[i+1]||''}</li>`);
  $('moves').innerHTML=rows.join('');
  showClock();
}
function showClock(){
  const fmt=t=>$('time').value==='0,0'?'∞':Math.floor(t/60)+':'+String(Math.floor(t%60)).padStart(2,'0');
  const top=flip?'w':'b', bot=flip?'b':'w';
  $('ct').textContent=(top==='w'?'Putih ':'Hitam ')+fmt(clock[top]);
  $('cb').textContent=(bot==='w'?'Putih ':'Hitam ')+fmt(clock[bot]);
}
setInterval(()=>{
  const now=Date.now(), dt=(now-tick)/1000; tick=now;
  if($('time').value==='0,0'||ended()||!game.history().length) return;
  const t=game.turn(); clock[t]=Math.max(0,clock[t]-dt);
  if(!clock[t]){
    const enemy=t==='w'?'b':'w';
    const bare=game.fen().split(' ')[0].replace(/[^a-z]/gi,'').split('').filter(c=>(c===c.toUpperCase())===(enemy==='w')).length===1;
    over=bare?'Remis: waktu habis, lawan tinggal raja.':'Waktu habis. '+(enemy==='w'?'Putih':'Hitam')+' menang.';
    cancel(); render();
  } else showClock();
},200);
function resetClock(){ const [m,i]=$('time').value.split(',').map(Number); clock={w:m*60,b:m*60}; inc=i; }
function newGame(){ cancel(); game.reset(); redo=[]; over=''; resetClock(); flip=$('side').value==='b'; render(); save(); maybeAI(); }
function save(){ try{ localStorage.rin=JSON.stringify({pgn:game.pgn(),clock,inc,over,flip,set:['mode','side','level','time'].map(i=>$(i).value)}); }catch(e){} }
function restore(){
  try{ const d=JSON.parse(localStorage.rin); ['mode','side','level','time'].forEach((id,i)=>$(id).value=d.set[i]);
    game.load_pgn(d.pgn); ({clock,inc,over,flip}=d); return true; }catch(e){ return false; }
}
function advise(full){
  if(!engine||ended()) return;
  if(full) hintLv=3; else hintLv=Math.min(3,hintLv+1);
  if(hintLv===1){ $('coach').textContent=game.in_check()?'Rajamu diskak. Cari cara lari, blok, atau makan penyerang.':'Cek dulu skak, makan bidak, dan ancaman lawan.'; return; }
  $('coach').textContent='Engine berpikir...';
  search({skill:20,depth:14}, mv=>{
    hint=mv; const p=game.get(mv.from);
    $('coach').textContent=hintLv<3?`Coba gerakkan ${NAME[p.type]} di ${mv.from}.`:`Terbaik: ${mv.from} ke ${mv.to}. Evaluasi untuk putih: ${(evalW/100).toFixed(1)}.`;
    render();
  });
}
const actions={
  new:newGame,
  hint:()=>{ if(!aiTurn()) advise(false); },
  best:()=>{ if(!aiTurn()) advise(true); },
  auto:()=>{ if(engine&&!ended()&&!aiTurn()) search({skill:20,depth:14},play); },
  undo:()=>{ if($('mode').value==='cvc') return; cancel(); over='';
    do{ const m=game.undo(); if(!m) break; redo.push(m); }while(aiTurn());
    render(); save(); maybeAI(); },
  redo:()=>{ if(!redo.length) return; cancel();
    do{ game.move(redo.pop()); }while(redo.length&&aiTurn());
    render(); save(); maybeAI(); },
  flip:()=>{ flip=!flip; render(); },
  resign:()=>{ if(ended()) return; const loser=$('mode').value==='ai'?$('side').value:game.turn();
    cancel(); over=(loser==='w'?'Putih':'Hitam')+' menyerah.'; render(); save(); },
  draw:()=>{ if(ended()||$('mode').value==='cvc') return;
    const ok=$('mode').value==='pvp'?confirm('Lawan setuju remis?'):game.history().length>20&&Math.abs(evalW)<30;
    if(ok){ cancel(); over='Remis disepakati.'; render(); save(); } else $('coach').textContent='Tawaran remis ditolak.'; },
  fen:()=>$('io').value=game.fen(),
  pgn:()=>$('io').value=game.pgn(),
  load:()=>{ const t=$('io').value.trim(), g=new Chess();
    if(!(g.load(t)||(t&&g.load_pgn(t)))){ $('coach').textContent='FEN atau PGN tidak valid.'; return; }
    cancel(); game=g; redo=[]; over=''; resetClock(); render(); save(); maybeAI(); }
};
document.addEventListener('click',e=>{ const a=e.target.dataset.a; if(a) actions[a](); });
['mode','side','time'].forEach(id=>$(id).onchange=newGame);
$('level').onchange=()=>{ cancel(); render(); save(); maybeAI(); };
if(!restore()) resetClock();
render(); startEngine();
