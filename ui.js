let prevTb,tbUntil=0,tbKind='',prevFocus,trUntil=0,trKind='',sty='e',selT=null,sortK='mu',sortD=-1,bt='auto',db=null,ro=false,edC='b',protOpen=false,resetAsk=false,syncS=['busy','連線中…'];
const undo=[],pend={},saving={},tmr={};
try{bt=['light','dark'].includes(localStorage.getItem('colcon-bt'))?localStorage.getItem('colcon-bt'):'auto'}catch(e){}
try{edC=localStorage.getItem('colcon-c')==='w'?'w':'b'}catch(e){}
const esc=s=>String(s??'').replace(/[&<>"']/g,c=>({'&':'&amp;','<':'&lt;','>':'&gt;','"':'&quot;',"'":'&#39;'}[c]));
const $=id=>document.getElementById(id);

function route(){
  const h=location.hash.slice(1),m=h.match(/^ref-(m\d\d)$/);
  if(h==='setup'||h==='ref'||h==='board'||h==='stats')return{v:h};
  if(m&&rowOf(m[1]))return{v:'match',mid:m[1]};
  return{v:innerWidth<700?'ref':'board'};
}
function setSync(k,t){syncS=[k,t];const e=$('sync');if(e){e.className='sync '+k;e.lastChild.textContent=t}}
function flash(t){const e=$('toast');e.textContent=t;e.classList.add('on');clearTimeout(flash.t);flash.t=setTimeout(()=>e.classList.remove('on'),2600)}

/* ---------- storage ---------- */
const busy=p=>(p in pend)||saving[p];
const base={},retryN={};   // base: last state confirmed by the store, per path; writes send only what changed since then
function toDB(path,d){if(!path.startsWith('sides/'))return d;const o={...d};for(const k of ['st','ps','rp','f','tw'])if(Array.isArray(o[k]))o[k]=Object.fromEntries(o[k].map((v,i)=>[i,v]));return o}
function diff(a,b){if(!isObj(a)||!isObj(b))return JSON.stringify(a)===JSON.stringify(b)?undefined:a;const o={};let n=0;for(const k in a){const d=diff(a[k],b[k]);if(d!==undefined){o[k]=d;n++}}return n?o:undefined}
function deepMerge(b,p){if(!isObj(b)||!isObj(p))return p;const o={...b};for(const k in p)o[k]=deepMerge(b[k],p[k]);return o}
function saveLocal(){try{localStorage.setItem('colcon-state',JSON.stringify(S));localStorage.setItem('colcon-timers',JSON.stringify(T))}catch(e){}}
function loadLocal(){try{const j=JSON.parse(localStorage.getItem('colcon-state')||'null');if(j)Object.assign(S,j);Object.assign(T,JSON.parse(localStorage.getItem('colcon-timers')||'{}'))}catch(e){}}
function save(path,data){
  if(!db){saveLocal();return}
  pend[path]=data;clearTimeout(tmr[path]);setSync('busy','儲存中…');
  tmr[path]=setTimeout(()=>flush(path),250);
}
async function put(path,data){
  const full=toDB(path,data),b0=base[path];
  const once=async()=>{
    if(b0){const p=diff(full,b0);if(p===undefined)return;try{await db.doc(path).update(p);base[path]=deepMerge(b0,p);return}catch(e){if(!(e&&e.code==='invalid_argument'))throw e}}
    await db.doc(path).set(full);base[path]=full;   // first write, or the document was removed elsewhere
  };
  try{await once();return true}catch(e){
    const c=e&&e.code;
    if(c==='invalid_argument'){ro=true;setSync('ro','唯讀：此帳號沒有寫入權限');render();return false}
    if(c==='quota_exceeded'){setSync('bad','資料庫已滿，請到設定清除舊資料');return false}
    return 'retry';
  }}
async function flush(path){
  if(saving[path]||!(path in pend))return;
  saving[path]=true;const d=pend[path];delete pend[path];
  const ok=await put(path,d);saving[path]=false;
  if(ok==='retry'){                         // network trouble: keep the edit and try again, newest data wins
    if(!(path in pend))pend[path]=d;
    const n=retryN[path]=(retryN[path]||0)+1,wait=Math.min(10000,1000*2**Math.min(n,4));
    setSync('bad',`連線中斷：${Object.keys(pend).length} 筆修改暫存在這台裝置，恢復後自動送出`);
    clearTimeout(tmr[path]);tmr[path]=setTimeout(()=>flush(path),wait);return;
  }
  retryN[path]=0;
  if(path in pend)return flush(path);
  if(ok&&!Object.keys(pend).length&&!Object.values(saving).some(Boolean))setSync('ok','已同步');
}
function setMeta(mid,p){S.meta[mid]={...(S.meta[mid]||{}),...p};save('matches/'+mid,S.meta[mid]);render()}
function setLive(mid){S.live={m:mid};save('event/live',S.live);render()}
function editSide(mid,fn){
  const m=S.meta[mid]||{};
  if(m.done){flash('這場已確認終場；要修改請先按「取消確認」');return}
  const k=sk(mid,!!m.rep&&!isPre(mid),edC),before=JSON.stringify(side(k)),a=JSON.parse(before);
  fn(a);if(JSON.stringify(a)===before)return;
  const tk0=tkOf(mid),tt=tget(tk0);
  if(tt.st!=='ready'||m.t0){const t=tt.st!=='ready'?Math.round(elapsed(tk0)/1000):Math.round((Date.now()-m.t0)/1000),Z=blank(),c0=calc(JSON.parse(before),Z),c1=calc(a,Z);
    for(const [q] of CATS)if(c1[q]!==c0[q]){a.ev=(a.ev||[]).slice(-199);a.ev.push({t,k:q,d:c1[q]-c0[q]})}}
  undo.push([k,before,mid]);if(undo.length>80)undo.shift();
  S.sides[k]=a;save('sides/'+k,a);
  if(!m.st)setMeta(mid,{st:1});
  if(S.live.m!==mid)setLive(mid);
  render();
}

/* ---------- views ---------- */
function nav(v){
  const L=[['board','看板'],['ref','計分'],['stats','分析'],['setup','設定']];
  return `<b class="brand"><img src="logo.png" alt="COLCON"><span class="num">2026</span></b>${L.map(([h,t])=>`<a href="#${h}" class="${v===h||(v==='match'&&h==='ref')?'on':''}">${t}</a>`).join('')}
  ${v==='board'?`<button class="fsb ${soundOn?'':'snd'}" data-act="snd">${soundOn?'🔊 音效開':'🔈 啟用音效'}</button><button class="fsb" data-act="bt">${{auto:'自動',light:'淺色',dark:'深色'}[bt]}</button><button class="fsb" data-act="fs">全螢幕</button>`:''}
  <span id="sync" class="sync ${syncS[0]}"><i></i><span>${esc(syncS[1])}</span></span>`;
}
const BRK=[['Stair','stair'],['Tower','tower'],['Ramp','ramp'],['Parking','park'],['犯規加分','foul'],['保護分','prot']];
function liveMid(){return S.live.m&&rowOf(S.live.m)?S.live.m:(SCHED.find(r=>!(S.meta[r[0]]||{}).done)||SCHED[15])[0]}
function vBoard(){
  const mid=liveMid(),row=rowOf(mid),m=S.meta[mid]||{},reveal=S.cfg.mode==='reveal';
  VIS=false;const r=result(mid);VIS=true;
  const show=!reveal||(m.done&&(m.rv||!m.hold));                       // may the audience see the numbers?
  const vis=m.done&&show?'done':show?'live':'hid';
  const prev=seenVis[mid];seenVis[mid]=vis;
  if(prev&&prev!=='done'&&vis==='done'&&!animUntil){animKind=prev==='hid'?'full':'short';animMid=mid;animUntil=Date.now()+(animKind==='full'?9400:2600);setTimeout(()=>playReveal(animKind),30)}
  const anim=animUntil&&animMid===mid?animKind:null;
  HOLD=anim==='full'?mid:null;
  const tag=m.done&&show?'<span class="tag end">終場</span>':m.st?'<span class="tag">進行中</span>':'<span class="tag next">即將開始</span>';
  const win=m.done&&show?r.winner:null;
  const pan=c=>`<div class="pan ${c==='b'?'blk':'wht'} ${win?(win===c?'win':'lose'):''}"><div class="sd">${c==='b'?'Black':'White'}${win===c?'<span class="wtag">WINNER</span>':''}</div><div class="tn"><span class="tnt">${lblH(mid,c)}</span></div><div class="big num ${show?'':'hidn'}" data-n="${show?bigN(r[c].total):1}" data-to="${r[c].total}">${anim==='full'?'0':show?fmtD(r[c].total):'–'}</div></div>`;
  const verdict=m.done&&show?(r.winner?`${esc(label(mid,r.winner))} 獲勝 · ${r.reason}`:r.reason):(show&&r.replay?'目前同分':'');
  const ko=!isPre(mid)||SCHED.slice(0,12).every(x=>result(x[0]).done);
  const next=SCHED.filter(x=>x[0]!==mid&&!(S.meta[x[0]]||{}).done&&NO(x[0])>NO(mid)).slice(0,3);
  const mx=Math.max(1,...BRK.flatMap(([,k])=>[r.b[k],r.w[k]]));
  const diff=show?r.b.total-r.w.total:0;
  const lead=anim==='full'?'最終比分':diff?(m.done?`差距 <b class="num">${fmt(Math.abs(diff))}</b> 分`:`<b>${diff>0?'Black':'White'}</b> 領先 <b class="num">${fmt(Math.abs(diff))}</b> 分`):(m.done?'同分':'目前同分');
  const tv=tView(mid),started=tget(tkOf(mid)).st!=='ready';
  const focus=started&&!(m.done&&show&&!anim);
  if(prevFocus!==undefined&&prevFocus!==focus&&!trUntil&&performance.now()>2500&&!matchMedia('(prefers-reduced-motion: reduce)').matches){trKind=focus?'hide':'show';trUntil=Date.now()+950}
  prevFocus=focus;
  const tr=trUntil&&Date.now()<trUntil?'tr-'+trKind:'';
  const leadCls=diff>0?'lb':diff<0?'lw':'';
  const tt0=tget(tkOf(mid)),tbig=tt0.st!=='ready'&&elapsed(tkOf(mid))<DUR&&!m.done;
  if(prevTb!==undefined&&prevTb!==tbig&&!tbUntil&&performance.now()>2500&&!matchMedia('(prefers-reduced-motion: reduce)').matches){tbKind=tbig?'grow':'shrink';tbUntil=Date.now()+950}
  prevTb=tbig;
  const tb=tbUntil&&Date.now()<tbUntil?'tb-'+tbKind:(tbig?'tbig':'');
  const prem=tt0.st==='ready'&&!m.done&&r.b.total===0&&r.w.total===0;   // before kick-off: names only, centred
  const pw=tt0.st==='ready'?0:Math.min(1,Math.max(0,elapsed(tkOf(mid))/DUR))*100;
  const preMatch=tget(tkOf(mid)).st==='ready'&&!m.done&&r.b.total===0&&r.w.total===0;
  const midHtml=preMatch?preHtml(mid):show?`<div class="lead">${lead}</div>${BRK.map(([l,k])=>`<div class="br2"><span class="lb">${l}</span><b class="num nb" data-to="${r.b[k]}">${anim==='full'?'0':fmtD(r.b[k])}</b><div class="bb"><i style="width:${r.b[k]/mx*100}%"></i></div><div class="bw"><i style="width:${r.w[k]/mx*100}%"></i></div><b class="num nw" data-to="${r.w[k]}">${anim==='full'?'0':fmtD(r.w[k])}</b></div>`).join('')}`
    :`<div class="hidmsg"><b>${m.done?'分數已確認':'計分中'}</b><span>${m.done?'即將揭曉結果':'比分將於終場揭曉'}</span></div>`;
  return `<div class="board ${bt==='light'?'lt':bt==='dark'?'dk':''} ${anim?'anim-'+anim:''} ${focus&&tr!=='tr-hide'?'focus':''} ${tr} ${tb} ${(tbig&&!show&&tb!=='tb-shrink')||(prem&&tb!=='tb-grow')?'nmc':''}" data-s="${sty}">
   <section class="hero">
    <div class="lhead"><div class="lh-l">${tag}<b>第 ${NO(mid)} 場</b><span>${STAGE[row[2]]}${r.rep?' · 重賽':''}</span><span class="mut num">${row[1]}</span></div>
     <div class="clockbox ${tv.cls}" id="cbox"><span id="btimer" class="btimer ${tv.cls}">${digits(tv.txt)}</span><div class="tprog"><i id="tprog" style="width:${pw}%"></i></div><small id="bsub">${tv.sub}</small></div>
     <div class="lh-r"><span class="verdict">${verdict}</span></div></div>
    <div class="duel ${anim==='full'?'':leadCls} ${show?'':'hide'}" data-lead="${leadCls}">${pan('b')}
     <div class="mid">${midHtml}</div>
     ${pan('w')}</div>
   </section>
   <div class="lower">
    ${ko?`<section class="card wide"><h2 data-k="Knockout">淘汰賽</h2>${bracket()}</section>`:stdT('A')+stdT('B')}
    <section class="upn"><h2 class="uph" data-k="Up Next">接下來</h2>${next.length?`<ol>${next.map(x=>`<li><span class="num nt">#${NO(x[0])}</span><div><small>${STAGE[x[2]]} · ${x[1]}</small><div class="vs2"><span>${esc(label(x[0],'b'))}</span><i>vs</i><span>${esc(label(x[0],'w'))}</span></div></div></li>`).join('')}</ol>`:'<p class="mut">沒有後續場次</p>'}</section>
   </div>
   ${ctlBar(mid)}</div>`;
}
// team label for the score panels: id and name in separate spans so reveal mode can stack them
function lblH(mid,c){const t=teamOf(mid,c);if(!t)return esc(label(mid,c));const n=(S.cfg.teams||{})[t];return `<span class="tid">${t}</span>${n?` <span class="tnm2">${esc(n)}</span>`:''}`}
// pre-match comparison for the middle panel (only past, already public results)
function preHtml(mid){
  const row=rowOf(mid),tb=teamOf(mid,'b'),tw=teamOf(mid,'w'),g=row[2];
  const ko={SF1:'勝者晉級冠軍賽 · 敗者打季軍賽',SF2:'勝者晉級冠軍賽 · 敗者打季軍賽',T3:'季軍賽',F:'冠軍賽 · 勝者奪冠'}[g];
  const top=ko||`${STAGE[g]} · 第 ${Math.floor((NO(mid)-1)/4)+1} 輪`;
  const A=Object.fromEntries(analysis().map(x=>[x.id,x]));
  const sb=tb&&standings(tb[0]),sw=tw&&standings(tw[0]);
  const st=t=>{const s=standings(t[0]),i=s.rows.findIndex(r=>r.id===t);return {rk:i+1,r:s.rows[i]}};
  const xb=tb?A[tb]:null,xw=tw?A[tw]:null;
  if(!tb||!tw||(!(xb&&xb.n)&&!(xw&&xw.n)))return `<div class="pre"><div class="pre-top">${esc(top)}</div><div class="vsbig">VS</div><div class="pre-sub">表定 ${row[1]} 開賽</div></div>`;
  const B=st(tb),W=st(tw),num=(v,f)=>v==null?'—':f(v);
  const rows=[
    ['組內排名',`第 ${B.rk} 名`,`第 ${W.rk} 名`],
    ['戰績',`${B.r.W}-${B.r.D}-${B.r.L}`,`${W.r.W}-${W.r.D}-${W.r.L}`],
    ['平均得分',xb.n?xb.mu:null,xw.n?xw.mu:null,1],
    ['Stair 平均',xb.n?xb.mu*xb.share.stair:null,xw.n?xw.mu*xw.share.stair:null,1],
    ['Tower 平均',xb.n?xb.mu*xb.share.tower:null,xw.n?xw.mu*xw.share.tower:null,1],
    ['Ramp 清空率',xb.n?xb.rr:null,xw.n?xw.rr:null,2],
  ];
  const main=x=>{if(!x||!x.n)return '—';const s=x.idx.stair??0,t=x.idx.tower??0;return s===0&&t===0?'—':t>=s?'Tower':'Stair'};
  rows.push(['主攻方向',main(xb),main(xw)]);
  if(isPre(mid)){const q=qual(g);if(!q.complete){const qb=q.rows.find(x=>x.id===tb),qw=q.rows.find(x=>x.id===tw),lb=qualLine(qb),lw=qualLine(qw);
    if(lb!=='看其他場'||lw!=='看其他場')rows.splice(2,0,['出線形勢',lb,lw])}}
  const fmtV=(v,k)=>v==null?'—':k===2?Math.round(v*100)+'%':fmtD(v);
  return `<div class="pre"><div class="pre-top">${esc(top)}</div>${rows.map(([l,b,w,k])=>{
    if(!k)return `<div class="br2 txt"><span class="lb">${l}</span><b class="nb">${esc(b)}</b><b class="nw">${esc(w)}</b></div>`;
    const m=Math.max(1e-9,b||0,w||0);
    return `<div class="br2"><span class="lb">${l}</span><b class="num nb">${fmtV(b,k)}</b><div class="bb"><i style="width:${(b||0)/m*100}%"></i></div><div class="bw"><i style="width:${(w||0)/m*100}%"></i></div><b class="num nw">${fmtV(w,k)}</b></div>`}).join('')}</div>`;
}
function ctlBar(mid){
  const t=tget(tkOf(mid)),m=S.meta[mid]||{},reveal=S.cfg.mode==='reveal',el=elapsed(tkOf(mid));
  const run=t.st==='run'&&el<DUR;
  return `<div class="ctl" id="ctl"><span class="ctl-t">計時台 · 第 ${NO(mid)} 場</span>
   <button data-act="tgo" class="${run?'':'pri'}">${run?'❚❚ 暫停':t.st==='pause'?'▶ 繼續':'▶ 開始'}<kbd>Space</kbd></button>
   <button data-act="tadj" data-d="1000">+1 秒<kbd>←</kbd></button><button data-act="tadj" data-d="-1000">−1 秒<kbd>→</kbd></button>
   <button data-act="treset" class="${resetArm&&Date.now()-resetArm<2500?'warn':''}">${resetArm&&Date.now()-resetArm<2500?'再按一次重設':'重設'}<kbd>R</kbd></button>
   <button data-act="reveal" ${reveal&&m.done&&m.hold&&!m.rv?'class="pri"':'disabled'}>揭曉<kbd>Enter</kbd></button>
   <span class="ctl-m">比分：<button data-act="mode" data-k="live" class="${reveal?'':'on'}">即時</button><button data-act="mode" data-k="reveal" class="${reveal?'on':''}">終場揭曉</button></span></div>`;
}
// knockout bracket: semis → final, with the 3rd-place match set apart on the right
function bracket(){
  const d=x=>result(x).done,on=c=>c?' on':'';
  return `<div class="brk2"><div class="bc sf">${bm('m13')}${bm('m14')}</div>
   <div class="bj"><span class="u${on(d('m13'))}"></span><span class="d${on(d('m14'))}"></span><span class="h${on(d('m13')&&d('m14'))}"></span></div>
   <div class="bc fn">${bm('m16')}</div><div class="bc t3">${bm('m15')}</div></div>`;
}
function bm(mid){
  const row=rowOf(mid),r=result(mid),m=S.meta[mid]||{};
  const line=c=>`<div class="r ${m.done&&r.winner===c?'win':''}"><span>${esc(label(mid,c))}${mid==='m16'&&m.done&&r.winner===c?'<i class="champ">冠軍</i>':''}</span><b class="num">${m.st||m.done?fmt(r[c].total):''}</b></div>`;
  return `<div class="bm ${mid==='m16'?'final':''}"><h3>${STAGE[row[2]]}${r.rep?' · 重賽':''}</h3>${line('b')}${line('w')}</div>`;
}
function stdT(g){
  const s=standings(g);
  return `<section class="card"><h2 data-k="Group ${g}">${g} 組積分${s.complete?' · 已完賽':''}</h2><table class="std"><thead><tr><th class="t">#</th><th class="t">隊伍</th><th>勝和負</th><th>積分</th><th>平均分</th></tr></thead><tbody>${s.rows.map((x,i)=>`<tr class="${i<2?'q':''}"><td class="t"><span class="rk num">${i+1}</span></td><td class="t"><span class="tnm" title="${esc(tdisp(x.id))}">${esc(tdisp(x.id))}</span></td><td class="num">${x.W}-${x.D}-${x.L}</td><td class="num pts">${x.p}</td><td class="num">${x.vn?(x.avg/2).toFixed(1):'—'}</td></tr>`).join('')}</tbody></table></section>`;
}
function vRef(){
  const item=row=>{const id=row[0],m=S.meta[id]||{},r=result(id),st=m.done?'done':m.st?'live':'';
    return `<a class="mi" href="#ref-${id}"><span class="no num">${NO(id)}</span><span><small>${row[1]} · ${STAGE[row[2]]}</small><br>${esc(label(id,'b'))} <i class="mut">vs</i> ${esc(label(id,'w'))}</span><span class="rt">${st?`<b class="num">${fmt(r.b.total)} : ${fmt(r.w.total)}</b><br>`:''}<span class="badge ${st}">${m.done?'已確認':m.st?'進行中':'未開始'}</span></span></a>`};
  return `<div class="wrap"><h1>選擇場次</h1><h2 class="gh">預賽</h2><div class="mlist">${SCHED.slice(0,12).map(item).join('')}</div><h2 class="gh">淘汰賽</h2><div class="mlist">${SCHED.slice(12).map(item).join('')}</div></div>`;
}
function stairW(arr,f){
  return `<div class="stair">${[2,1,0].map(t=>`<div class="srow" style="margin-left:${(2-t)*0}px"><div class="lab"><b>${TIER[t]}</b><span class="mut">${TMUL[t]}</span></div>${[0,1,2].map(j=>{const i=t*3+j;const v=arr[i]*ST[t][j],p=Math.min(100,Math.round(v/72*100));return `<div class="sc" style="--h:${p}%"><button class="plus ${p>=50?'hot':''}" data-act="st" data-f="${f}" data-i="${i}" data-d="1"><small>${FACES[j]} 點</small><b class="num">${arr[i]}</b><small>${arr[i]?'= '+fmt(arr[i]*ST[t][j]):'+1'}</small></button><button class="minus" data-act="st" data-f="${f}" data-i="${i}" data-d="-1" ${arr[i]?'':'disabled'} aria-label="減一">−</button></div>`}).join('')}</div>`).join('')}</div>`;
}
function rampW(n){
  return `<div class="rs" style="--p:${n/5*100}%"><div class="rtrack"><i></i></div>${[0,1,2,3,4,5].map(k=>`<button class="rn ${k<=n?'on':''} ${k===n?'cur':''}" data-act="rp" data-n="${k}" aria-label="清空 ${k} 個"><b class="num">${k}</b></button>`).join('')}</div><div class="rlab">${[0,1,2,3,4,5].map(k=>`<span class="num">${k?'+'+k*6:'0'}</span>`).join('')}</div>`;
}
function towerW(arr,f,keep){
  return arr.map((x,i)=>{const dim=keep&&x.h&&!keep.has(i);
    return `<div class="tower ${dim?'dim':''}"><div class="stack">${[4,3,2,1].map(k=>`<button class="cell ${k<=x.h?'on':''} ${k===x.h?'top':''}" data-act="tw" data-f="${f}" data-i="${i}" data-k="${k}" aria-label="第${k}層">${k===x.h?`<span class="num">${FACES[x.t]}</span>`:k>x.h?`<small>${k===4?'4+':k}</small>`:''}</button>`).join('')}</div>
    <div class="tl">${x.h?(x.h===4?'4+':x.h)+' 層 '+HMUL[x.h]:'空'}</div><div class="tv num">${dim?'不計':fmt(TW[x.h][x.t])}</div>
    <button class="mini" data-act="twclr" data-f="${f}" data-i="${i}">${f==='pt'?'移除':'清除'}</button></div>`}).join('');
}
function vMatch(mid){
  const row=rowOf(mid),m=S.meta[mid]||{},r=result(mid),pre=r.pre,rep=r.rep;
  const a=side(sk(mid,rep,edC)),c=r[edC],oc=edC==='b'?'w':'b';
  const segB=x=>`<button class="${x} ${edC===x?'on':''}" data-act="side" data-c="${x}"><span><small>${x==='b'?'Black 方':'White 方'}</small><br>${esc(label(mid,x))}</span><b class="num">${fmt(r[x].total)}</b></button>`;
  const ctr=(i,l,s)=>`<div class="ctr"><div>${l}</div><small class="mut">${s}</small><div class="n num">${a.f[i]}</div><div class="bt"><button data-act="f" data-i="${i}" data-d="-1" ${a.f[i]?'':'disabled'} aria-label="減一">−</button><button data-act="f" data-i="${i}" data-d="1" aria-label="加一">+</button></div></div>`;
  const OUT=[['n','正常'],['b','Black 判負'],['w','White 判負'],['x','雙方判負']];
  const vtxt=r.winner?`${esc(label(mid,r.winner))} ${m.done?'獲勝':'領先'} · ${r.reason}`:r.reason||'同分';
  return `<div class="wrap match ${m.done?'locked':''}">
  <div class="mh"><div class="mtop"><a href="#ref" class="back">← 場次</a><span>第 ${NO(mid)} 場 · ${STAGE[row[2]]}${rep?' · 重賽':''} · ${row[1]}</span></div>
   <div class="tbar"><span id="clock" class="clock num"></span><button id="pzb" class="startb" data-act="tpause" disabled>❚❚ 暫停</button></div>
   <div class="seg">${segB('b')}${segB('w')}</div><p class="hint">正在記錄：<b>${edC==='b'?'Black':'White'} 方</b>的場上狀態</p></div>
  ${m.done?'<div class="note">這場已確認終場，內容已鎖定。要修改請到最下方按「取消確認」。</div>':''}
  ${ro?'<div class="note bad">這個帳號沒有寫入權限，請請擁有者把你分享為 Contributor。</div>':''}
  <section class="sec"><h3>Tower <span class="num">${fmt(c.tower)}</span></h3><p class="hint">點第幾格就是幾層；再點頂層切換 4 → 6 → 8。自動取最高 3 座。</p><div class="towers">${towerW(a.tw,'tw',c.keep)}</div></section>
  <section class="sec"><h3>Stair <span class="num">${fmt(c.stair)}</span></h3><p class="hint">點格子 +1 顆，下方 − 減一顆。</p>${stairW(a.st,'st')}</section>
  <section class="sec"><h3>Ramp <span class="num">${fmt(c.ramp)}</span></h3><p class="hint">清空了幾個方框就點幾（沒有任何 Dice 投影覆蓋才算）。</p>${rampW(a.rp.filter(Boolean).length)}</section>
  <section class="sec"><h3>Parking <span class="num">${fmt(c.park)}</span></h3><button class="tg ${a.pk?'on':''}" data-act="pk">${a.pk?'✓ 完全停在己方 Parking（+16）':'未停妥 · 點此標記'}</button></section>
  <section class="sec"><h3>${edC==='b'?'Black':'White'} 方犯規 <span class="mut sm">加分給對手</span></h3><div class="fouls">${ctr(0,'警告','0 分')}${ctr(1,'一般犯規','對手 +10')}${ctr(2,'重大犯規','對手 +30')}</div><p class="hint">一般升級為重大：一般 −1、重大 +1（30 取代 10）。</p></section>
  <section class="sec"><h3>${edC==='b'?'Black':'White'} 方維修 <span class="mut sm">不影響分數，只供分析</span></h3><div class="mtrow"><button data-act="mt" data-d="-1" ${a.mt?'':'disabled'} aria-label="減一">−</button><div><b class="num">${a.mt}</b> 次</div><button data-act="mt" data-d="1" aria-label="加一">+</button></div></section>
  <section class="sec"><h3>保護分 <span class="num">${fmt(c.prot)}</span></h3>
   <button class="tg ghost" data-act="prot">${protOpen?'收合':'對手犯規破壞了 Stair／Tower？點此登記'}</button>
   ${protOpen?`<p class="hint">登記「被破壞前」的有效狀態。</p><h4>被破壞的 Stair Dice</h4>${stairW(a.ps,'ps')}<h4>被破壞的塔</h4><div class="towers">${towerW(a.pt,'pt',null)}</div><button class="tg ghost" data-act="ptadd">＋ 新增一座被破壞的塔</button>`:''}</section>
  <section class="sec judge"><h3>判定</h3><div class="vline">${vtxt}</div>
   <div class="outs">${OUT.map(([k,l])=>`<button class="${(m.o||'n')===k?'on':''}" data-act="out" data-o="${k}">${l}</button>`).join('')}</div>
   <p class="hint">判負含棄權與取消該場資格；該場不列入雙方預賽平均分。</p>
   ${!pre&&r.replay&&!m.rep?'<button class="tg warn" data-act="rep" data-v="1">同分 → 開始重賽（重賽從 0 分計，原場紀錄保留）</button>':''}
   ${rep&&!m.done?'<button class="tg ghost" data-act="rep" data-v="0">取消重賽，回到原場比分</button>':''}
   ${rep&&r.o==='n'&&(r.reason==='抽籤'||r.reason.includes('待抽籤'))?`<div class="outs two"><button class="${m.lot==='b'?'on':''}" data-act="lot" data-c="b">Black 抽中</button><button class="${m.lot==='w'?'on':''}" data-act="lot" data-c="w">White 抽中</button></div>`:''}
   ${S.live.m!==mid?'<button class="tg ghost" data-act="live">在看板上投影這場</button>':'<p class="hint">✓ 看板正在投影這場</p>'}
   <button class="tg ${m.done?'ghost':'go'}" data-act="done">${m.done?'取消確認（重新開放修改）':'確認終場（雙方代表無異議）'}</button></section>
  ${(()=>{const i=SCHED.findIndex(x=>x[0]===mid),pv=SCHED[i-1],nx=SCHED[i+1];return `<nav class="pn">${pv?`<a href="#ref-${pv[0]}" class="pnb"><small>上一場</small><b>← 第 ${NO(pv[0])} 場</b></a>`:'<span></span>'}${nx?`<a href="#ref-${nx[0]}" class="pnb nx"><small>下一場</small><b>第 ${NO(nx[0])} 場 →</b></a>`:'<span></span>'}</nav>`})()}
  ${undo.length&&!m.done?'<button class="undo" data-act="undo">↶ 復原</button>':''}</div>`;
}
function vSetup(){
  const ties=['A','B'].map(g=>{const s=standings(g),t=s.rows.filter(x=>x.tied);
    return t.length?`<h4>${g} 組同積分同平均（抽籤後排順序）</h4>${s.rows.map((x,i)=>x.tied?`<div class="tie"><span class="num">${i+1}</span><span>${esc(tdisp(x.id))}</span><button data-act="tie" data-g="${g}" data-id="${x.id}" data-d="-1" aria-label="上移">↑</button><button data-act="tie" data-g="${g}" data-id="${x.id}" data-d="1" aria-label="下移">↓</button></div>`:'').join('')}`:''}).join('');
  return `<div class="wrap"><h1>設定</h1>
  <section class="sec"><h3>隊名</h3><div class="teams">${TEAMS.map(t=>`<label class="fi"><span class="num">${t}</span><input data-team="${t}" maxlength="40" value="${esc((S.cfg.teams||{})[t]||'')}" placeholder="輸入隊名"></label>`).join('')}</div><p class="hint">離開輸入框就會儲存。</p></section>
  <section class="sec"><h3>看板比分顯示</h3><div class="outs two"><button class="${S.cfg.mode==='reveal'?'':'on'}" data-act="mode" data-k="live">即時顯示</button><button class="${S.cfg.mode==='reveal'?'on':''}" data-act="mode" data-k="reveal">終場揭曉</button></div><p class="hint">終場揭曉：比賽中看板不顯示比分，裁判確認終場後由計時台按 Enter 播放揭曉動畫。裁判手機一律顯示比分。</p></section>
  <section class="sec"><h3>抽籤順位</h3>${ties||'<p class="hint">目前沒有需要抽籤的同分隊伍。</p>'}</section>
  <section class="sec"><h3>備份</h3><p class="hint">複製這段文字存起來；需要時貼回下方匯入。</p><textarea id="exp" readonly rows="3">${esc(JSON.stringify({cfg:S.cfg,live:S.live,meta:S.meta,sides:S.sides}))}</textarea><button class="tg ghost" data-act="copy">複製備份</button>
   <textarea id="imp" rows="3" placeholder="貼上備份文字"></textarea><button class="tg ghost" data-act="imp">匯入並覆蓋目前資料</button></section>
  <section class="sec"><h3>清除比賽資料</h3><p class="hint">刪除所有場次比分（保留隊名）。</p>${resetAsk?'<div class="outs two"><button class="danger" data-act="reset2">確定清除</button><button data-act="reset0">取消</button></div>':'<button class="tg ghost" data-act="reset">清除所有比分…</button>'}</section>
  <section class="sec"><h3>多裝置使用</h3><p class="hint">裁判手機與投影電腦都要登入 Claude 並開啟此頁。其他裁判需由擁有者分享為「Contributor」才能計分；只看不改用「Viewer」即可。</p></section></div>`;
}
const CC={stair:'#e8771f',tower:'#3d6fd1',ramp:'#2f9e5b',park:'#9a9893'};
const h2=v=>v==null?'—':(v/2).toFixed(1),pct=v=>v==null?'—':Math.round(v*100)+'%',sec=v=>v==null?'—':Math.round(v)+' 秒';
// cumulative own score over match time: team vs. all teams
function curveSvg(X){
  const c=X.tm.curve,g=X.lgCurve||c,W=640,H=200,l=40,r=16,t=14,b=28,mx=Math.max(20,...c,...g)*1.12,
    xs=i=>l+i/18*(W-l-r),ys=v=>t+(1-Math.max(0,v)/mx)*(H-t-b),path=a=>a.map((v,i)=>(i?'L':'M')+xs(i).toFixed(1)+' '+ys(v).toFixed(1)).join(''),
    step=mx/2>200?100:mx/2>100?50:mx/2>40?20:10,ticks=[];for(let v=0;v<=mx;v+=step*2)ticks.push(v);
  return `<div class="curve"><h4>得分走勢 ⏱ <span class="mut sm">平均累積自身得分 · ${X.tm.n} 場</span></h4>
   <div class="clg"><span><i class="me"></i>${esc(X.id)}</span><span><i class="lg"></i>全場平均</span></div>
   <svg viewBox="0 0 ${W} ${H}" role="img" aria-label="${esc(X.id)} 得分走勢">
    ${ticks.map(v=>`<line x1="${l}" x2="${W-r}" y1="${ys(v)}" y2="${ys(v)}" class="gl"/><text x="${l-6}" y="${ys(v)+4}" text-anchor="end">${v/2}</text>`).join('')}
    ${[0,30,60,90,120,150,180].map(s=>`<text x="${xs(s/10)}" y="${H-8}" text-anchor="middle">${s}s</text>`).join('')}
    <path d="${path(g)}" class="lgp"/><path d="${path(c)}" class="mep"/>
    <circle cx="${xs(18)}" cy="${ys(c[18])}" r="4" class="med"/><text x="${xs(18)-8}" y="${ys(c[18])-9}" text-anchor="end" class="mev">${h2(c[18])}</text>
   </svg></div>`;
}
function vStats(){
  const A=analysis(),hide=!!(S.cfg||{}).hideTime,P=A.filter(x=>x.n);
  if(!P.length)return `<div class="wrap wide"><h1>隊伍分析</h1><div class="note">還沒有已確認的比賽，分析會在第一場確認終場後出現。</div></div>`;
  if(!P.some(x=>x.id===selT))selT=[...P].sort((x,y)=>y.mu-x.mu)[0].id;
  const byMu=[...P].sort((x,y)=>y.mu-x.mu),mxS=Math.max(...P.map(x=>x.mu)),X=P.find(x=>x.id===selT);
  /* 1. structure overview */
  const ov=`<section class="sec"><div class="shead"><h3>得分結構</h3><div class="lg">${CATS.map(([k,l])=>`<span><i style="background:${CC[k]}"></i>${l}</span>`).join('')}</div></div>
   <p class="hint">每隊每場平均自身得分，依高低排序。點一隊看細節。</p>
   <div class="ovl">${byMu.map(x=>`<button class="ovr ${x.id===selT?'on':''}" data-act="sel" data-t="${x.id}"><span class="ovn">${esc(tdisp(x.id))}</span><span class="ovb">${CATS.map(([k])=>{const v=x.mu*x.share[k];return v>0?`<i style="width:${v/mxS*100}%;background:${CC[k]}"></i>`:''}).join('')}</span><b class="num">${h2(x.mu)}</b><span class="ovm" style="color:${x.main?CC[x.main[0]]:'inherit'}">${x.main?x.main[1]:'—'}</span></button>`).join('')}</div></section>`;
  /* 0. group outlook + head-to-head */
  const qs=['A','B'].map(g=>{const q=qual(g),ids=TEAMS.filter(t=>t[0]===g);
    const cell=(r,c)=>{if(r===c)return '<td class="x"></td>';const row=SCHED.find(s=>s[2]===g&&((s[3]===r&&s[4]===c)||(s[3]===c&&s[4]===r)));const res=result(row[0]);
      if(!res.done)return `<td class="up num">${row[1]}</td>`;const me=row[3]===r?'b':'w',op=me==='b'?'w':'b';
      const k=res.o==='x'?'L':res.draw?'D':res.winner===me?'W':'L';return `<td class="h2h ${k}"><b>${{W:'勝',D:'和',L:'負'}[k]}</b><span class="num">${fmt(res[me].total)}–${fmt(res[op].total)}</span></td>`};
    const chip=x=>x.st==='in'?'<span class="qc in">出線</span>':x.st==='out'?'<span class="qc out">淘汰</span>':`<span class="qc tbd">${qualLine(x)}</span>`;
    return `<div class="qg"><h4>${g} 組${q.complete?' · 預賽完成':''}</h4><div><table class="qt"><colgroup><col><col class="cp"><col class="cq">${ids.map(()=>'<col class="cm">').join('')}</colgroup><thead><tr><th class="t">隊伍</th><th>積分</th><th>形勢</th>${ids.map(t=>`<th>${t}</th>`).join('')}</tr></thead>
     <tbody>${q.rows.map((x,i)=>`<tr><td class="t" title="${esc(tdisp(x.id))}"><span class="rk num">${i+1}</span><span class="tnm">${esc(tdisp(x.id))}</span></td><td class="num pts">${x.p}${x.left?`<small> / ${x.max}</small>`:''}</td><td>${chip(x)}</td>${ids.map(c=>cell(x.id,c)).join('')}</tr>`).join('')}</tbody></table></div></div>`}).join('');
  const qsec=`<section class="sec"><h3>預賽形勢</h3><p class="hint">積分後的「/ N」是剩下的比賽全勝時的最高積分。形勢只看積分：同分時要比平均分，所以會顯示「看其他場」。交手表以列的隊伍為主，例如「勝 120–95」是該隊 120 分。</p><div class="qgs">${qs}</div></section>`;
  /* 2. team detail */
  const mx=Math.max(1,...P.flatMap(y=>y.per.map(p=>p.own)));
  const det=`<section class="sec det">
   <div class="chips">${A.map(x=>`<button class="${x.id===selT?'on':''}" data-act="sel" data-t="${x.id}" ${x.n?'':'disabled'}>${x.id}</button>`).join('')}</div>
   <header class="dh"><h2>${esc(tdisp(X.id))}</h2>${X.main?`<span class="mainb" style="--c:${CC[X.main[0]]}">主攻 ${X.main[1]}${X.second?` · 次 ${X.second[1]}`:''}</span>`:''}${X.n<3?'<span class="badge">樣本少</span>':''}</header>
   <div class="kpis">
    <div><span class="num">${h2(X.mu)}</span><small>平均自身得分 · ${X.n} 場</small></div>
    <div><span class="num">${X.sd==null?'—':'±'+h2(X.sd)}</span><small>穩定度（標準差）</small></div>
    <div><span class="num">${X.dice.toFixed(1)}</span><small>獲取 Dice／場 · 開場 20 顆的 ${pct(X.dice/20)}</small></div>
    <div><span class="num">${h2(X.dpd)}</span><small>每顆 Dice 得分 · Stair ${h2(X.spd)}／Tower ${h2(X.tpd)}</small></div>
   </div>
   <div class="dg">
    <div><h4>各項得分</h4><table class="ct"><thead><tr><th class="t">項目</th><th>平均</th><th>佔比</th><th class="t">和全場平均比</th></tr></thead><tbody>${CATS.map(([k,l])=>{const v=X.idx[k];return `<tr><td class="t"><i class="dot" style="background:${CC[k]}"></i>${l}</td><td class="num">${h2(X.mu*X.share[k])}</td><td class="num">${pct(X.share[k])}</td><td><div class="ixr"><div class="trk"><i style="width:${v==null?0:Math.min(v,2)/2*100}%;background:${CC[k]}"></i><b></b></div><span class="num">${v==null?'—':v.toFixed(2)+'×'}</span></div></td></tr>`}).join('')}</tbody></table>
     <p class="hint">Tower 每場平均 ${X.tn.toFixed(1)} 座、最高 ${X.th>=4?'4+':X.th} 層 · Ramp 清空率 ${pct(X.rr)} · Parking 成功率 ${pct(X.pr)} · 中線 = 全場平均</p></div>
    <div><h4>各場自身得分</h4><p class="hint hl">最高 <b class="num">${h2(X.hi)}</b> · 最低 <b class="num">${h2(X.lo)}</b>${X.prog==null?'':` · 首場→末場 <b class="num">${(X.prog>=0?'+':'')+h2(X.prog)}</b>`}</p><div class="per">${X.per.map(p=>`<div><span class="num">${h2(p.own)}</span><i style="height:${p.own/mx*100}%"></i><small>第 ${NO(p.mid)} 場</small></div>`).join('')}</div></div>
   </div>
   <div class="sg">
    <div><h4>對抗</h4><dl class="kv"><dt>對手平均實力</dt><dd class="num">${h2(X.opp)}</dd><dt>對手比平常多／少拿</dt><dd class="num">${X.sup==null?'—':(X.sup>=0?'+':'')+h2(X.sup)}</dd></dl></div>
    <div><h4>犯規與維修</h4><dl class="kv"><dt>犯規（一般＋重大／警告）</dt><dd class="num">${X.fc} / ${X.fw}</dd><dt>送出／拿到犯規分</dt><dd class="num">${h2(X.give)} / ${h2(X.got)}</dd><dt>維修次數</dt><dd class="num">${X.mt}</dd></dl></div>
    ${hide?'':`<div><h4>時間 ⏱ <span class="mut sm">${X.tm?X.tm.n:0}/${X.n} 場有效</span></h4><dl class="kv"><dt>首次得分</dt><dd class="num">${X.tm?sec(X.tm.first):'—'}</dd><dt>Ramp 清完</dt><dd class="num">${X.tm?sec(X.tm.ramp):'—'}</dd><dt>最後 30 秒得分佔比</dt><dd class="num">${X.tm?pct(X.tm.late):'—'}</dd></dl></div>`}
   </div>${hide||!X.tm?'':curveSvg(X)}</section>`;
  /* 3. full table */
  const COLS=[['id','隊伍',x=>esc(tdisp(x.id)),1],['n','場數',x=>x.n],['mu','平均得分',x=>h2(x.mu)],['sd','穩定度 ±',x=>h2(x.sd)],['dice','Dice／場',x=>x.n?x.dice.toFixed(1):'—'],['dpd','分／顆',x=>h2(x.dpd)],['hi','最高',x=>h2(x.hi)],['prog','進步',x=>x.prog==null?'—':(x.prog>=0?'+':'')+h2(x.prog)],['rr','Ramp 清空',x=>x.n?pct(x.rr):'—'],['pr','Parking',x=>x.n?pct(x.pr):'—'],['main','主攻',x=>x.main?x.main[1]:'—',1]];
  const key=x=>sortK==='main'?(x.main?x.main[1]:''):sortK==='id'?x.id:(x[sortK]??-1e9);
  const rows=[...A].sort((x,y)=>{if(!x.n!==!y.n)return x.n?-1:1;const a=key(x),b=key(y);return (a>b?1:a<b?-1:0)*sortD});
  const tb=`<section class="sec"><h3>完整數據</h3><p class="hint">點欄位標題排序，點一列看細節。</p><div class="scroll"><table class="at"><thead><tr>${COLS.map(([k,l,,t])=>`<th class="${t?'t':''} c-${k}"><button data-act="sort" data-k="${k}">${l}${sortK===k?(sortD<0?' ↓':' ↑'):''}</button></th>`).join('')}</tr></thead>
   <tbody>${rows.map(x=>`<tr class="${x.n?'':'dimr'} ${x.id===selT?'sel':''}" ${x.n?`data-act="sel" data-t="${x.id}"`:''}>${COLS.map(([k,,f,t])=>`<td class="${t?'t':'num'} c-${k}">${f(x)}</td>`).join('')}</tr>`).join('')}</tbody></table></div></section>`;
  return `<div class="wrap wide"><div class="sth"><h1>隊伍分析</h1><button class="pill" data-act="showtime">${hide?'⏱ 時間數據：隱藏':'⏱ 時間數據：顯示'}</button></div>
   <p class="hint">只計已確認、正常完賽的場次（含淘汰賽）。自身得分 = Stair＋Tower＋Ramp＋Parking，不含犯規加分與保護分。</p>
   ${qsec}${ov}${det}${tb}
   <section class="sec"><h3>指標說明</h3><ul class="ex">
   <li><b>獲取 Dice</b>：每場擺進得分位置的 Dice 數，對照己方開場 20 顆（Dice 不分所屬，可能超過 100%）。Tower 只算前 3 座，4 層以上記 4 顆，會略低估。</li>
   <li><b>每顆 Dice 得分</b>：(Stair＋Tower) ÷ 獲取 Dice。Ramp 是清空方框，與 Dice 數無關，不列入。</li>
   <li><b>主攻</b>：Stair、Tower、Ramp 中「隊伍平均 ÷ 全場平均」最高的一項；Parking 是終場例行動作，不列入。</li>
   <li><b>穩定度</b>：各場自身得分的標準差，越小越穩。<b>對手比平常多／少拿</b>為負代表壓制了對手。</li>
   <li><b>進步</b>：最後一場自身得分減第一場（含淘汰賽）。<b>Tower 座數</b>只算計分的前 3 座。</li>
   <li><b>得分走勢</b>：用裁判輸入分數的時間點累加，每 10 秒取一點；輸入時間有延遲，終點也可能和最後總分略有差距。</li>
   <li><b>⏱ 時間</b>：需在開賽時按「開始計時」，大多數輸入落在開賽 200 秒內才採計。</li></ul></section></div>`;
}
// never redraw while a finger/mouse is down: a redraw between press and release would swallow the tap
let ptrDown=false,renderLater=false;
document.addEventListener('pointerdown',()=>{ptrDown=true},true);
const ptrUp=()=>{if(!ptrDown)return;ptrDown=false;if(renderLater){renderLater=false;setTimeout(render,0)}};
document.addEventListener('pointerup',ptrUp,true);document.addEventListener('pointercancel',ptrUp,true);
function render(){
  if(ptrDown){renderLater=true;return}
  const R=route(),app=$('app');
  if(R.v==='setup'&&document.activeElement&&document.activeElement.matches('#app input,#app textarea'))return;
  $('nav').innerHTML=nav(R.v);
  document.body.dataset.v=R.v;
  if(R.v==='board'&&((animUntil&&Date.now()<animUntil)||(trUntil&&Date.now()<trUntil)||(tbUntil&&Date.now()<tbUntil))){$('nav').innerHTML=nav(R.v);return}
  const flip=R.v==='board'?[...document.querySelectorAll('.board .pan .tnt')].map(e=>e.getBoundingClientRect()):null,tb0=tbUntil;
  VIS=R.v==='board';
  try{app.innerHTML=R.v==='board'?vBoard():R.v==='setup'?vSetup():R.v==='stats'?vStats():R.v==='match'?vMatch(R.mid):vRef()}finally{VIS=false;HOLD=null}
  if(flip&&flip.length&&tbUntil&&!tb0)document.querySelectorAll('.board .pan .tnt').forEach((e,i)=>{const a=flip[i],b=e.getBoundingClientRect();if(!a||!b.width||(Math.abs(a.left-b.left)<2&&Math.abs(a.top-b.top)<2))return;
    e.animate([{transform:`translate(${a.left-b.left}px,${a.top-b.top}px) scale(${a.width/b.width})`,transformOrigin:'top left'},{transform:'none',transformOrigin:'top left'}],{duration:900,easing:'cubic-bezier(.65,0,.35,1)'})});
}

/* ---------- events ---------- */
document.addEventListener('click',async e=>{
  const b=e.target.closest('[data-act]');if(!b)return;
  const d=b.dataset,act=d.act,R=route();
  if(act==='side'){edC=d.c;try{localStorage.setItem('colcon-c',edC)}catch(x){}render();return}
  if(act==='bt'){bt={auto:'light',light:'dark',dark:'auto'}[bt];try{localStorage.setItem('colcon-bt',bt)}catch(x){}render();return}
  if(act==='sel'){selT=d.t;render();if(e.target.closest('.ovl,.at'))document.querySelector('.det')?.scrollIntoView({behavior:matchMedia('(prefers-reduced-motion: reduce)').matches?'auto':'smooth',block:'start'});return}
  if(act==='sort'){if(sortK===d.k)sortD=-sortD;else{sortK=d.k;sortD=-1}render();return}
  if(act==='snd'){actx();soundOn=!soundOn;if(soundOn)SFX.beep();render();return}
  if(act==='mode'){S.cfg=JSON.parse(JSON.stringify(S.cfg));S.cfg.mode=d.k;save('event/cfg',S.cfg);render();return}
  if(R.v==='board'&&['tgo','tadj','treset','reveal'].includes(act)){boardKey(act,d);return}
  if(act==='prot'){protOpen=!protOpen;render();return}
  if(act==='fs'){try{await document.documentElement.requestFullscreen()}catch(x){flash('此視窗不支援全螢幕，請按 F11')}return}
  if(act==='copy'){const t=$('exp');try{await navigator.clipboard.writeText(t.value);flash('已複製')}catch(x){t.select();flash('請手動複製選取的文字')}return}
  if(ro&&act!=='reset0'){flash('沒有寫入權限');return}
  if(act==='reset'){resetAsk=true;render();return}
  if(act==='reset0'){resetAsk=false;render();return}
  if(act==='reset2'){resetAsk=false;await wipe();flash('已清除');return}
  if(act==='imp'){await doImport();return}
  if(act==='showtime'){S.cfg=JSON.parse(JSON.stringify(S.cfg));S.cfg.hideTime=!S.cfg.hideTime;save('event/cfg',S.cfg);render();return}
  if(act==='tie'){const s=standings(d.g),ids=s.rows.map(x=>x.id),i=ids.indexOf(d.id),j=i+ +d.d;
    if(j<0||j>=ids.length||!s.rows[j].tied||s.rows[j].p!==s.rows[i].p||s.rows[j].avg!==s.rows[i].avg)return;
    [ids[i],ids[j]]=[ids[j],ids[i]];S.cfg=JSON.parse(JSON.stringify(S.cfg));S.cfg.tie=S.cfg.tie||{};S.cfg.tie[d.g]=ids;save('event/cfg',S.cfg);render();return}
  if(R.v!=='match')return;const mid=R.mid,m=S.meta[mid]||{};
  switch(act){
    case 'tw':editSide(mid,a=>{const x=a[d.f][+d.i],k=+d.k;if(x.h===k)x.t=(x.t+1)%3;else x.h=k});break;
    case 'twclr':editSide(mid,a=>{if(d.f==='pt')a.pt.splice(+d.i,1);else a.tw[+d.i]={h:0,t:0}});break;
    case 'ptadd':editSide(mid,a=>{if(a.pt.length<12)a.pt.push({h:1,t:0})});break;
    case 'st':editSide(mid,a=>{const i=+d.i;a[d.f][i]=Math.max(0,a[d.f][i]+ +d.d)});break;
    case 'rp':editSide(mid,a=>{const n=+d.n;a.rp=[0,1,2,3,4].map(i=>i<n?1:0)});break;
    case 'pk':editSide(mid,a=>{a.pk=a.pk?0:1});break;
    case 'f':editSide(mid,a=>{const i=+d.i;a.f[i]=Math.max(0,a.f[i]+ +d.d)});break;
    case 'out':if(m.done){flash('請先取消確認');break}setMeta(mid,{o:d.o,st:1});break;
    case 'rep':if(m.done){flash('請先取消確認');break}setMeta(mid,{rep:d.v==='1'});break;
    case 'lot':if(m.done){flash('請先取消確認');break}setMeta(mid,{lot:d.c});break;
    case 'done':setMeta(mid,m.done?{done:false,rv:0,hold:0}:{done:true,st:1,hold:S.cfg.mode==='reveal'?1:0});flash(m.done?'已重新開放修改':'已確認終場');break;
    case 'live':setLive(mid);break;
    case 'tpause':tPause(mid,'主裁判');flash('已暫停：由計時台按空白鍵繼續');render();break;
    case 'mt':{const tk=tkOf(mid),el=elapsed(tk);if(+d.d>0&&tget(tk).st==='run'&&el>=DUR-20000&&el<DUR&&Date.now()-mtForce>3000){mtForce=Date.now();flash('剩不到 20 秒，規則不允許申請維修；仍要記錄請再按一次');break}editSide(mid,a=>{a.mt=Math.max(0,(a.mt||0)+ +d.d)});break}
    case 'undo':{const u=undo.pop();if(!u)break;if((S.meta[u[2]]||{}).done){undo.push(u);flash('請先取消確認');break}
      S.sides[u[0]]=JSON.parse(u[1]);save('sides/'+u[0],S.sides[u[0]]);if(u[2]!==mid)location.hash='ref-'+u[2];render();break}
  }
});
document.addEventListener('change',e=>{const t=e.target.dataset&&e.target.dataset.team;if(!t||ro)return;
  S.cfg=JSON.parse(JSON.stringify(S.cfg));S.cfg.teams=S.cfg.teams||{};S.cfg.teams[t]=e.target.value.trim().slice(0,40);save('event/cfg',S.cfg);setTimeout(render,0)});
document.addEventListener('focusout',()=>setTimeout(()=>{if(route().v==='setup')render()},50));

async function wipe(){
  const sides=Object.keys(S.sides),ms=Object.keys(S.meta);
  S.sides={};S.meta={};S.live={};undo.length=0;
  if(!db){saveLocal();render();return}
  setSync('busy','清除中…');render();
  try{for(const k of sides){await db.doc('sides/'+k).delete();delete base['sides/'+k]}for(const k of ms){await db.doc('matches/'+k).delete();delete base['matches/'+k]}await db.doc('event/live').delete();delete base['event/live'];setSync('ok','已同步')}
  catch(x){setSync('bad','清除未完成，請再試一次')}
}
async function doImport(){
  let j;try{j=JSON.parse($('imp').value)}catch(x){flash('備份格式不正確');return}
  if(!j||typeof j!=='object'||typeof j.sides!=='object'||typeof j.meta!=='object'){flash('備份格式不正確');return}
  await wipe();
  S.cfg=j.cfg&&typeof j.cfg==='object'?j.cfg:{teams:{},tie:{}};S.live=j.live||{};
  for(const k in j.meta)if(/^m\d\d$/.test(k))S.meta[k]=j.meta[k];
  for(const k in j.sides)if(/^m\d\dr?-[bw]$/.test(k))S.sides[k]=j.sides[k];
  if(!db){saveLocal();render();flash('已匯入');return}
  setSync('busy','匯入中…');
  save('event/cfg',S.cfg);save('event/live',S.live);   // queued: retried automatically if the network drops
  for(const k in S.meta)save('matches/'+k,S.meta[k]);
  for(const k in S.sides)save('sides/'+k,S.sides[k]);
  await new Promise(r=>setTimeout(r,600));
  setSync('ok','已同步');render();flash('已匯入');
}

function boardKey(act,d){
  const mid=liveMid(),m=S.meta[mid]||{};
  if(act==='tgo'){const t=tget(tkOf(mid));if(t.st==='run'&&elapsed(tkOf(mid))<DUR)tPause(mid,'計時台');else if(elapsed(tkOf(mid))<DUR)tStart(mid)}
  else if(act==='tadj')tAdj(mid,+d.d);
  else if(act==='treset'){if(resetArm&&Date.now()-resetArm<2500){resetArm=0;tReset(mid);flash('計時已重設')}else{resetArm=Date.now();setTimeout(render,2600)}}
  else if(act==='reveal'){if(S.cfg.mode==='reveal'&&m.done&&m.hold&&!m.rv)setMeta(mid,{rv:Date.now()})}
  render();
}
document.addEventListener('keydown',e=>{
  if(route().v!=='board'||e.target.closest('input,textarea')||e.metaKey||e.ctrlKey||e.altKey)return;
  const k=e.key,map={' ':['tgo'],ArrowLeft:['tadj',{d:1000}],ArrowRight:['tadj',{d:-1000}],r:['treset'],R:['treset'],Enter:['reveal']}[k];
  if(!map)return;e.preventDefault();if(ro){flash('沒有寫入權限');return}boardKey(map[0],map[1]||{});
});
document.addEventListener('mousemove',()=>{if(route().v!=='board')return;document.body.classList.add('ctl-on');clearTimeout(ctlT);ctlT=setTimeout(()=>document.body.classList.remove('ctl-on'),2800)});
setInterval(tick,100);
/* ---------- boot ---------- */
addEventListener('hashchange',()=>{protOpen=false;resetAsk=false;render()});
render();
(async()=>{
  try{db=window.claude&&claude.use?await claude.use('db'):null}catch(x){db=null}
  if(!db){loadLocal();setSync('bad','未連線：資料只存在這台裝置');render();return}
  try{const u=await claude.use('user');if(u&&u.can){const c=await u.can('data.write');if(c===false)ro=true}}catch(x){}
  const timer=setTimeout(()=>setSync('bad','暫時連不到資料，畫面可能不是最新'),10000);
  const fin=s=>{if(!s.metadata.fromCache){clearTimeout(timer);if(!Object.keys(pend).length)setSync(ro?'ro':'ok',ro?'唯讀：此帳號沒有寫入權限':'已同步')}};
  const fail=()=>{clearTimeout(timer);setSync('bad','連線中斷，請重新整理頁面')};
  const sub=(col,apply)=>db.collection(col).onSnapshot(s=>{for(const ch of s.docChanges()){const p=col+'/'+ch.doc.id;if(busy(p))continue;const v=ch.type==='removed'?null:ch.doc.data();if(v)base[p]=v;else delete base[p];apply(ch.doc.id,v)}fin(s);render()},fail);
  sub('sides',(id,v)=>{if(v)S.sides[id]=v;else delete S.sides[id]});
  sub('matches',(id,v)=>{if(v)S.meta[id]=v;else delete S.meta[id]});
  sub('timers',(id,v)=>{const pv=T[id];if(v)T[id]=v;else delete T[id];if(pv&&pv.st==='run'&&v&&v.st==='pause'&&route().v==='board'&&soundOn)SFX.horn()});
  try{room=await claude.use('room');if(room)room.on('tick',p=>{if(route().v==='board'||!p||typeof p.el!=='number'||typeof p.tk!=='string')return;const t=tget(p.tk);if(t.st!=='run')return;const loc=t.base+(Date.now()-t.at);const want=Math.max(-30000,Math.min(30000,p.el-loc)),dd=want-corr;if(Math.abs(dd)>1000)corr=want;else if(Math.abs(dd)>250)corr+=Math.max(-150,Math.min(150,dd))})}catch(x){room=null}
  sub('event',(id,v)=>{if(id==='cfg')S.cfg=v||{teams:{},tie:{}};if(id==='live')S.live=v||{}});
})();
