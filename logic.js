const FACES=[4,6,8];
const ST=[[8,12,16],[14,21,28],[18,27,36]];            // 半分：LOW ×1 / MID ×1.75 / HIGH ×2.25
const TW=[[0,0,0],[8,12,16],[24,36,48],[44,66,88],[68,102,136]]; // 半分：0~4+ 層
const TIER=['LOW','MID','HIGH'],TMUL=['×1','×1.75','×2.25'],HMUL=['','×1','×3','×5.5','×8.5'];
const STAGE={A:'A 組預賽',B:'B 組預賽',SF1:'四強一',SF2:'四強二',T3:'季軍賽',F:'冠軍賽'};
const SCHED=[['m01','18:40','A','A1','A2'],['m02','18:48','B','B1','B2'],['m03','18:56','A','A3','A4'],['m04','19:04','B','B3','B4'],['m05','19:12','A','A3','A1'],['m06','19:20','B','B3','B1'],['m07','19:28','A','A4','A2'],['m08','19:36','B','B4','B2'],['m09','19:44','A','A1','A4'],['m10','19:52','B','B1','B4'],['m11','20:00','A','A2','A3'],['m12','20:08','B','B2','B3'],['m13','20:31','SF1','A#1','B#2'],['m14','20:39','SF2','B#1','A#2'],['m15','20:57','T3','L:m13','L:m14'],['m16','21:05','F','W:m13','W:m14']];
const TEAMS=['A1','A2','A3','A4','B1','B2','B3','B4'];
const S={cfg:{teams:{},tie:{}},live:{},meta:{},sides:{}};
let VIS=false,HOLD=null;   // true while rendering the audience board: unrevealed results stay hidden
const NO=id=>+id.slice(1,3);
const rowOf=mid=>SCHED.find(r=>r[0]===mid);
const isPre=mid=>{const g=rowOf(mid)[2];return g==='A'||g==='B'};
const fmt=h=>{const v=h/2;return Number.isInteger(v)?String(v):v.toFixed(1)};
// half point shown as a small ".5" so big numbers keep their width
const fmtD=h=>{const s=fmt(h),i=s.indexOf('.');return i<0?s:`${s.slice(0,i)}<small class="dec">${s.slice(i)}</small>`};
const bigN=h=>{const s=fmt(h);return String(Math.floor(Math.abs(h/2))).length+(s.includes('.')?'d':'')};
const blank=()=>({st:Array(9).fill(0),tw:[0,1,2,3].map(()=>({h:0,t:0})),rp:[0,0,0,0,0],pk:0,f:[0,0,0],ps:Array(9).fill(0),pt:[],mt:0,ev:[]});
const sk=(mid,rep,c)=>mid+(rep?'r':'')+'-'+c;
const isObj=v=>!!v&&typeof v==='object'&&!Array.isArray(v);
// sides are stored with arrays as index-keyed objects (so two phones can merge edits); accept both shapes
function side(k){const d=S.sides[k],b=blank();if(!d)return b;for(const x in b){let v=d[x];if(isObj(v)&&Array.isArray(b[x]))v=b[x].map((z,i)=>v[i]!==undefined?v[i]:z);if(Array.isArray(v)||typeof v==='number')b[x]=v}return b}
function calc(a,o){
  const stv=arr=>arr.reduce((s,n,i)=>s+n*ST[i/3|0][i%3],0);
  const tv=a.tw.map(x=>TW[x.h][x.t]);
  const ord=tv.map((v,i)=>[v,i]).sort((x,y)=>y[0]-x[0]||x[1]-y[1]).slice(0,3).filter(x=>x[0]>0);
  const keep=new Set(ord.map(x=>x[1]));
  const stair=stv(a.st),tower=ord.reduce((s,x)=>s+x[0],0),ramp=a.rp.filter(Boolean).length*12,park=a.pk?32:0;
  const foul=o.f[1]*20+o.f[2]*60;
  const prot=stv(a.ps)+a.pt.reduce((s,x)=>s+TW[x.h][x.t],0);
  return {stair,tower,ramp,park,foul,prot,total:stair+tower+ramp+park+foul+prot,tv,keep};
}
function result(mid){
  const m=S.meta[mid]||{},pre=isPre(mid),rep=!!m.rep&&!pre;
  const A=side(sk(mid,rep,'b')),B=side(sk(mid,rep,'w'));
  const b=calc(A,B),w=calc(B,A),o=m.o||'n';
  // hidden only if it was confirmed in reveal mode and not yet revealed (hold), or during its reveal animation
  const hid=VIS&&((S.cfg.mode==='reveal'&&m.done&&m.hold&&!m.rv)||HOLD===mid);   // HOLD: standings wait until the reveal animation ends
  const r={b,w,done:!!m.done&&!hid,hid,o,pre,rep,winner:null,draw:false,replay:false,reason:'',valid:pre&&o==='n'};
  if(o==='b'){r.winner='w';r.reason='Black 判負'}
  else if(o==='w'){r.winner='b';r.reason='White 判負'}
  else if(o==='x'){r.reason='雙方判負'}
  else{
    for(const [k,l] of [['total','總分'],['tower','Tower 比序'],['stair','Stair 比序'],['ramp','Ramp 比序']])
      if(b[k]!==w[k]){r.winner=b[k]>w[k]?'b':'w';r.reason=l;break}
    if(!r.winner){
      if(pre){r.draw=true;r.reason='和局'}
      else if(!rep){r.replay=true;r.reason='同分，需重賽'}
      else{
        const ab=avgOf(teamOf(mid,'b')),aw=avgOf(teamOf(mid,'w'));
        if(ab!=null&&aw!=null&&ab!==aw){r.winner=ab>aw?'b':'w';r.reason='預賽平均分比序'}
        else if(m.lot==='b'||m.lot==='w'){r.winner=m.lot;r.reason='抽籤'}
        else r.reason='重賽仍同分，待抽籤';
      }
    }
  }
  return r;
}
function standings(g){
  const rows=TEAMS.filter(t=>t[0]===g).map(id=>({id,p:0,W:0,D:0,L:0,n:0,sum:0,vn:0,avg:0}));
  const by=Object.fromEntries(rows.map(r=>[r.id,r]));let done=0;
  for(const row of SCHED){
    if(row[2]!==g)continue;const r=result(row[0]);if(!r.done)continue;done++;
    const B=by[row[3]],W=by[row[4]];B.n++;W.n++;
    if(r.o==='x'){B.L++;W.L++}
    else if(r.draw){B.p++;W.p++;B.D++;W.D++}
    else if(r.winner){const wn=r.winner==='b'?B:W,ls=r.winner==='b'?W:B;wn.p+=3;wn.W++;ls.L++}
    if(r.valid){B.sum+=r.b.total;W.sum+=r.w.total;B.vn++;W.vn++}
  }
  rows.forEach(r=>r.avg=r.vn?r.sum/r.vn:0);
  const tie=((S.cfg.tie||{})[g])||[],ti=id=>{const i=tie.indexOf(id);return i<0?99:i};
  rows.sort((x,y)=>y.p-x.p||y.avg-x.avg||ti(x.id)-ti(y.id)||x.id.localeCompare(y.id));
  rows.forEach(r=>r.tied=rows.some(o=>o!==r&&o.p===r.p&&o.avg===r.avg));
  return {rows,complete:done===6};
}
function avgOf(t){if(!t)return null;const x=standings(t[0]).rows.find(r=>r.id===t);return x?x.avg:null}
function teamOf(mid,c){
  const ref=rowOf(mid)[c==='b'?3:4];
  if(/^[AB]\d$/.test(ref))return ref;
  if(ref.includes('#')){const [g,k]=ref.split('#'),s=standings(g);return s.complete?s.rows[k-1].id:null}
  const [t,m]=ref.split(':'),r=result(m);if(!r.done||!r.winner)return null;
  return teamOf(m,(t==='W')===(r.winner==='b')?'b':'w');
}
const SLOT={'A#1':'A 組第一','A#2':'A 組第二','B#1':'B 組第一','B#2':'B 組第二','W:m13':'四強一勝者','L:m13':'四強一敗者','W:m14':'四強二勝者','L:m14':'四強二敗者'};
const tdisp=id=>{const n=(S.cfg.teams||{})[id];return n?id+' '+n:id};
function label(mid,c){const t=teamOf(mid,c);return t?tdisp(t):SLOT[rowOf(mid)[c==='b'?3:4]]}
/* ---------- analysis ---------- */
const CATS=[['stair','Stair'],['tower','Tower'],['ramp','Ramp'],['park','Parking']];
const mean=a=>a.reduce((s,v)=>s+v,0)/a.length;
function timing(a,m){
  if(!m.t0&&!m.tm)return null;const pos=(a.ev||[]).filter(e=>e.d>0);if(!pos.length)return null;
  if(pos.filter(e=>e.t>=-5&&e.t<=200).length/pos.length<.6)return null;
  const tot=pos.reduce((s,e)=>s+e.d,0),rp=pos.filter(e=>e.k==='ramp');
  const ev=(a.ev||[]).filter(e=>e.t>=-5&&e.t<=200),curve=Array.from({length:19},(_,i)=>ev.filter(e=>Math.max(0,e.t)<=i*10).reduce((s,e)=>s+e.d,0));
  return {curve,first:Math.max(0,Math.min(...pos.map(e=>e.t))),ramp:rp.length?Math.max(...rp.map(e=>e.t)):null,late:pos.filter(e=>e.t>=150).reduce((s,e)=>s+e.d,0)/tot};
}
function teamRecords(){
  const rec={};TEAMS.forEach(t=>rec[t]=[]);
  for(const row of SCHED){
    const mid=row[0],m=S.meta[mid]||{};if(!result(mid).done||(m.o||'n')!=='n')continue;   // result() respects reveal-mode hiding
    const rep=!!m.rep&&!isPre(mid);
    for(const c of ['b','w']){
      const oc=c==='b'?'w':'b',t=teamOf(mid,c),ot=teamOf(mid,oc);if(!t)continue;
      const a=side(sk(mid,rep,c)),o=side(sk(mid,rep,oc)),x=calc(a,o);
      rec[t].push({mid,opp:ot,stair:x.stair,tower:x.tower,ramp:x.ramp,park:x.park,own:x.stair+x.tower+x.ramp+x.park,total:x.total,
        sd:a.st.reduce((s,n)=>s+n,0),td:a.tw.reduce((s,y,i)=>s+(x.keep.has(i)?y.h:0),0),rn:a.rp.filter(Boolean).length,pk:a.pk?1:0,
        tn:a.tw.filter((y,i)=>x.keep.has(i)&&y.h>0).length,th:Math.max(0,...a.tw.map(y=>y.h)),fc:a.f[1]+a.f[2],fw:a.f[0],give:a.f[1]*20+a.f[2]*60,got:x.foul,mt:a.mt||0,tm:timing(a,m)});
    }
  }
  return rec;
}
const mcurve=ts=>ts[0].curve.map((_,i)=>mean(ts.map(t=>t.curve[i])));
/* qualification outlook for a group: enumerate win/draw/loss of every unplayed prelim (≤ 3^6) on points only */
function qual(g){
  const ids=TEAMS.filter(t=>t[0]===g),p0=Object.fromEntries(ids.map(t=>[t,0])),left=[],played=Object.fromEntries(ids.map(t=>[t,0]));
  for(const row of SCHED){if(row[2]!==g)continue;const r=result(row[0]);
    if(!r.done){left.push(row);continue}played[row[3]]++;played[row[4]]++;
    if(r.o==='x')continue;if(r.draw){p0[row[3]]++;p0[row[4]]++}else if(r.winner)p0[row[r.winner==='b'?3:4]]+=3}
  const st=standings(g);
  if(!left.length)return {complete:true,rows:st.rows.map((x,i)=>({id:x.id,p:x.p,max:x.p,left:0,st:i<2?'in':'out',next:null}))};
  const acc={};ids.forEach(t=>acc[t]={all:{safe:1,out:1},W:null,D:null,L:null});
  const nx=Object.fromEntries(ids.map(t=>[t,left.find(r=>r[3]===t||r[4]===t)||null]));
  for(let s=0;s<3**left.length;s++){
    const p={...p0},oc={};let k=s;
    left.forEach(row=>{const o=k%3;k=(k-o)/3;const b=row[3],w=row[4];
      if(o===0){p[b]+=3;oc[row[0]]={[b]:'W',[w]:'L'}}else if(o===1){p[b]++;p[w]++;oc[row[0]]={[b]:'D',[w]:'D'}}else{p[w]+=3;oc[row[0]]={[b]:'L',[w]:'W'}}});
    for(const t of ids){
      const ge=ids.filter(o=>o!==t&&p[o]>=p[t]).length,gt=ids.filter(o=>o!==t&&p[o]>p[t]).length,safe=ge<=1,out=gt>=2;
      const A=acc[t];A.all.safe&=safe;A.all.out&=out;
      if(nx[t]){const r=oc[nx[t][0]][t];A[r]=A[r]||{safe:1,out:1};A[r].safe&=safe;A[r].out&=out}}
  }
  const lab=x=>x.safe?'in':x.out?'out':'tbd';
  const rows=st.rows.map(x=>{const A=acc[x.id],n=left.filter(r=>r[3]===x.id||r[4]===x.id).length;
    return {id:x.id,p:p0[x.id],max:p0[x.id]+3*n,left:n,st:lab(A.all),next:nx[x.id]&&{mid:nx[x.id][0],W:lab(A.W),D:lab(A.D),L:lab(A.L)}}});
  return {complete:false,rows};
}
// one-line outlook for a team's next match, e.g. 勝即出線
function qualLine(q){
  if(q.st==='in')return '已出線';if(q.st==='out')return '已淘汰';if(!q.next)return '待定';
  const {W,D,L}=q.next;
  if(D==='in')return '不敗即出線';if(W==='in')return '勝即出線';
  if(W==='out')return '已淘汰';if(L==='out'&&D==='out')return '必須取勝';if(L==='out')return '不能輸';return '看其他場';
}
function analysis(){
  const rec=teamRecords(),all=Object.values(rec).flat(),lg={};
  const lt=all.map(x=>x.tm).filter(Boolean),lgCurve=lt.length?mcurve(lt):null;
  CATS.forEach(([k])=>lg[k]=all.length?mean(all.map(r=>r[k])):0);
  return TEAMS.map(t=>{
    const r=rec[t],n=r.length;if(!n)return {id:t,n:0};
    const sum=k=>r.reduce((s,x)=>s+x[k],0),avg=k=>sum(k)/n,mu=avg('own');
    const sd=n>1?Math.sqrt(r.reduce((s,x)=>s+(x.own-mu)**2,0)/(n-1)):null;
    const idx={};CATS.forEach(([k])=>idx[k]=lg[k]>0?avg(k)/lg[k]:null);
    const rk=CATS.filter(([k])=>k!=='park'&&idx[k]!=null&&avg(k)>0).sort((x,y)=>idx[y[0]]-idx[x[0]]);
    const opp=[],sup=[];
    for(const x of r){const orr=(rec[x.opp]||[]).filter(y=>y.mid!==x.mid),me=(rec[x.opp]||[]).find(y=>y.mid===x.mid);
      if(orr.length){const oa=mean(orr.map(y=>y.own));opp.push(oa);if(me)sup.push(me.own-oa)}}
    const tms=r.map(x=>x.tm).filter(Boolean),rps=tms.map(x=>x.ramp).filter(v=>v!=null);
    return {id:t,n,mu,sd,avgTotal:avg('total'),share:Object.fromEntries(CATS.map(([k])=>[k,mu?avg(k)/mu:0])),idx,
      main:rk[0]||null,second:rk[1]||null,dice:(sum('sd')+sum('td'))/n,spd:sum('sd')?sum('stair')/sum('sd'):null,tpd:sum('td')?sum('tower')/sum('td'):null,
      rr:sum('rn')/(5*n),dpd:(sum('sd')+sum('td'))?(sum('stair')+sum('tower'))/(sum('sd')+sum('td')):null,pr:sum('pk')/n,opp:opp.length?mean(opp):null,sup:sup.length?mean(sup):null,
      fc:sum('fc'),fw:sum('fw'),give:sum('give'),got:sum('got'),mt:sum('mt'),per:r.map(x=>({mid:x.mid,own:x.own})),
      tm:tms.length?{n:tms.length,first:mean(tms.map(x=>x.first)),ramp:rps.length?mean(rps):null,late:mean(tms.map(x=>x.late)),curve:mcurve(tms)}:null,
      hi:Math.max(...r.map(x=>x.own)),lo:Math.min(...r.map(x=>x.own)),prog:n>1?r[n-1].own-r[0].own:null,tn:avg('tn'),th:Math.max(...r.map(x=>x.th)),lgCurve};
  });
}
