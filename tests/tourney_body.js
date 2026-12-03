// Tournament-level logic tests for logic.js (standings, forfeits, bracket, replay, lottery, reveal hiding).
let pass=0,fail=0;const ok=(c,m)=>{if(c)pass++;else{fail++;console.log('FAIL',m)}};
const Z=()=>({st:Array(9).fill(0),tw:[0,1,2,3].map(()=>({h:0,t:0})),rp:[0,0,0,0,0],pk:0,f:[0,0,0],ps:Array(9).fill(0),pt:[],mt:0,ev:[]});
const pts=(n)=>{const s=Z();s.rp=[0,1,2,3,4].map(i=>i<n?1:0);return s};      // n uncovered ramp boxes = 6n points
const reset=()=>{S.cfg={teams:{},tie:{}};S.live={};S.meta={};S.sides={};VIS=false;HOLD=null};
const play=(mid,b,w,extra={})=>{S.sides[mid+'-b']=b;S.sides[mid+'-w']=w;S.meta[mid]={done:1,st:1,...extra}};
const ids=g=>standings(g).rows.map(r=>r.id).join(',');

// 1. points 3/1/0 and ordering
reset();
play('m01',pts(3),pts(1)); // A1 beats A2
play('m03',pts(2),pts(2)); // A3 draws A4
play('m05',pts(1),pts(4)); // A3 loses to A1
play('m07',pts(5),pts(0)); // A4 beats A2
play('m09',pts(2),pts(2)); // A1 draws A4
play('m11',pts(2),pts(1)); // A2 beats A3
let s=standings('A');
ok(s.complete,'group A complete after 6 matches');
const P=Object.fromEntries(s.rows.map(r=>[r.id,r.p]));
ok(P.A1===7&&P.A4===5&&P.A2===3&&P.A3===1,'points '+JSON.stringify(P));
ok(ids('A')==='A1,A4,A2,A3','order '+ids('A'));
// averages are in half points: A1 played 18,24,12 -> avg 18 pts = 36 half
ok(Math.abs(s.rows.find(r=>r.id==='A1').avg-36)<1e-9,'A1 average');

// 2. tie on points broken by average, then by lottery order
reset();
play('m01',pts(2),pts(1)); play('m03',pts(2),pts(1));   // A1, A3 win
play('m05',pts(1),pts(2));                              // A1 beats A3 (A1 is white)
play('m07',pts(3),pts(1));                              // A4 beats A2
play('m09',pts(1),pts(3));                              // A4 beats A1 (A4 white)
play('m11',pts(3),pts(1));                              // A2 beats A3
s=standings('A');
const pa=Object.fromEntries(s.rows.map(r=>[r.id,[r.p,r.avg]]));
ok(pa.A1[0]===6&&pa.A4[0]===6,'A1 and A4 both 6 points');
ok(s.rows[0].id===(pa.A1[1]>pa.A4[1]?'A1':'A4'),'higher average ranks first');
// identical points and averages -> lottery order decides
reset();
play('m01',pts(1),pts(1)); play('m03',pts(1),pts(1)); play('m05',pts(1),pts(1));
play('m07',pts(1),pts(1)); play('m09',pts(1),pts(1)); play('m11',pts(1),pts(1));
s=standings('A');ok(s.rows.every(r=>r.tied),'all four tied');
S.cfg.tie={A:['A4','A2','A1','A3']};ok(ids('A')==='A4,A2,A1,A3','lottery order applied');

// 3. forfeits: winner gets 3, match excluded from both averages; double forfeit = 0 each, not a draw
reset();
play('m01',pts(5),pts(0),{o:'w'});      // White (A2) forfeits -> A1 wins
play('m03',pts(2),pts(2),{o:'x'});      // both forfeit
s=standings('A');const R=Object.fromEntries(s.rows.map(r=>[r.id,r]));
ok(R.A1.p===3&&R.A2.p===0,'single forfeit points');
ok(R.A1.vn===0&&R.A2.vn===0,'forfeit excluded from averages');
ok(R.A3.p===0&&R.A4.p===0&&R.A3.D===0,'double forfeit: 0 points, no draw');
ok(result('m03').winner===null&&!result('m03').draw,'double forfeit has no winner and is not a draw');

// 4. bracket fills only when the group is complete, and follows A1 vs B2 / B1 vs A2
reset();
['m01','m03','m05','m07','m09','m11'].forEach((m,i)=>play(m,pts(5-i%3),pts(i%3)));
ok(teamOf('m13','b')!==null&&teamOf('m13','w')===null,'semi-final: A slot filled, B slot waits for group B');
['m02','m04','m06','m08','m10','m12'].forEach((m,i)=>play(m,pts(i%2?4:1),pts(i%2?0:3)));
const A=standings('A').rows,B=standings('B').rows;
ok(teamOf('m13','b')===A[0].id&&teamOf('m13','w')===B[1].id,'SF1 = A1st vs B2nd');
ok(teamOf('m14','b')===B[0].id&&teamOf('m14','w')===A[1].id,'SF2 = B1st vs A2nd');
play('m13',pts(4),pts(1)); play('m14',pts(0),pts(2));
ok(teamOf('m16','b')===A[0].id&&teamOf('m16','w')===A[1].id,'final = SF winners');
ok(teamOf('m15','b')===B[1].id&&teamOf('m15','w')===B[0].id,'3rd place = SF losers');

// 5. knockout tie -> replay -> still tied -> prelim average -> lottery
reset();
['m01','m03','m05','m07','m09','m11','m02','m04','m06','m08','m10','m12'].forEach(m=>play(m,pts(2),pts(1)));
play('m13',pts(2),pts(2));
let r=result('m13');ok(r.replay&&!r.winner,'semi tie requires replay');
S.meta.m13.rep=true; S.sides['m13r-b']=pts(1); S.sides['m13r-w']=pts(3);
r=result('m13');ok(r.winner==='w'&&r.rep,'replay result used');
S.sides['m13r-b']=pts(2); S.sides['m13r-w']=pts(2);
r=result('m13');
const ab=avgOf(teamOf('m13','b')),aw=avgOf(teamOf('m13','w'));
if(ab!==aw)ok(r.winner===(ab>aw?'b':'w')&&r.reason==='預賽平均分比序','tie after replay -> prelim average');
else{ok(r.reason.includes('待抽籤'),'tie after replay with equal average waits for lottery');S.meta.m13.lot='b';ok(result('m13').winner==='b','lottery decides')}

// 6. tie-break ladder inside one match: equal totals, Tower decides, then Stair, then Ramp
reset();
let b=Z(),w=Z();b.tw[0]={h:1,t:0};w.st[0]=1;            // both 4 points: tower vs stair
play('m01',b,w);r=result('m01');ok(r.winner==='b'&&r.reason==='Tower 比序','tower tie-break');
b=Z();w=Z();b.st[0]=1;w.pk=0;w.rp=[0,0,0,0,0];w.f=[0,0,0];
// 4 (stair) vs 4 via ... no other 4-point combo without tower, so check ramp-only vs stair
b=Z();w=Z();b.st=[0,0,0,0,0,0,0,0,0];b.rp=[1,0,0,0,0];w.st=[0,1,0,0,0,0,0,0,0];     // 6 ramp vs 6 stair
play('m01',b,w);r=result('m01');ok(r.winner==='w'&&r.reason==='Stair 比序','stair tie-break');

// 7. reveal mode: an unrevealed result is invisible to the audience board only
reset();S.cfg.mode='reveal';
play('m02',pts(5),pts(0));                       // confirmed earlier in live mode (no hold)
VIS=true;ok(result('m02').done,'result confirmed in live mode stays visible after switching to reveal');VIS=false;
play('m01',pts(5),pts(0),{hold:1});
VIS=true;ok(!result('m01').done&&standings('A').rows.every(r=>r.p===0),'hidden on board before reveal');
VIS=false;ok(result('m01').done,'visible to referees');
S.meta.m01.rv=1;VIS=true;ok(result('m01').done,'visible after reveal');
HOLD='m01';ok(!result('m01').done,'held during reveal animation');VIS=false;HOLD=null;

// 8. half-point formatting
ok(fmt(21)==='10.5'&&fmt(20)==='10'&&fmtD(365)==='182<small class="dec">.5</small>'&&bigN(365)==='3d'&&bigN(92)==='2','formatting');

console.log(`tournament logic: ${pass} passed, ${fail} failed`);process.exit(fail?1:0);
