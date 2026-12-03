/* ---------- match timer (the board computer is the timekeeper) ---------- */
const DUR=180000,LEAD=3000,POST=3000;
const T={};                                   // timer docs, keyed by match (+ "r" for a replay)
let corr=0,soundOn=false,ac=null,master=null,lastEl={},phoneNote={},resetArm=0,mtForce=0,ctlT=null,room=null;
let animUntil=0,animKind=null,animMid=null,seenVis={};
const tkOf=mid=>{const m=S.meta[mid]||{};return mid+(m.rep&&!isPre(mid)?'r':'')};
const tget=tk=>T[tk]||{st:'ready',base:0,at:0};
function elapsed(tk){const t=tget(tk);return t.st==='run'?t.base+(Date.now()+corr-t.at):t.base}
const mmss=ms=>{const s=Math.max(0,Math.ceil(ms/1000));return Math.floor(s/60)+':'+String(s%60).padStart(2,'0')};
const digits=s=>/\d/.test(s)?String(s).split('').map(c=>/\d/.test(c)?`<i>${c}</i>`:c===':'?'<span class="c">:</span>':c).join(''):`<span class="w">${s}</span>`;
function tset(tk,d){T[tk]=d;save('timers/'+tk,d)}
function tStart(mid){
  const tk=tkOf(mid),t=tget(tk),now=Date.now()+corr;
  if(t.st==='run')return;
  if(t.st==='ready'){tset(tk,{st:'run',base:-LEAD,at:now,pz:[]});if(soundOn&&route().v==='board'){SFX.beep();lastEl[tk]=-LEAD}}
  else if(t.base<DUR)tset(tk,{...t,st:'run',at:now});
  const m=S.meta[mid]||{};if(!m.tm||!m.st)setMeta(mid,{tm:1,st:1});
  if(S.live.m!==mid)setLive(mid);
}
function tPause(mid,why){
  const tk=tkOf(mid),t=tget(tk);if(t.st!=='run')return;
  const el=elapsed(tk);
  if(el<0){tset(tk,{st:'ready',base:0,at:0,pz:[]});return}
  if(el>=DUR)return;
  tset(tk,{...t,st:'pause',base:el,at:0,pz:[...(t.pz||[]),{el,why:why||'',ts:Date.now()}]});
  if(soundOn)SFX.horn();
}
function tAdj(mid,d){
  const tk=tkOf(mid),t=tget(tk);if(t.st==='ready')return;
  const el=elapsed(tk);if(el<0||el>=DUR)return;
  tset(tk,{...t,base:Math.min(DUR-1000,Math.max(0,t.base-d))});   // d = change in time remaining
}
function tReset(mid){tset(tkOf(mid),{st:'ready',base:0,at:0,pz:[]})}
function schedTarget(mid){const [h,mi]=rowOf(mid)[1].split(':').map(Number),d=new Date();d.setHours(h,mi,0,0);return d.getTime()}
function tView(mid){
  const tk=tkOf(mid),t=tget(tk),el=elapsed(tk);
  if((S.meta[mid]||{}).done)return {txt:'終場',cls:'end',sub:''};
  if(t.st==='ready'){
    const diff=schedTarget(mid)-Date.now();let sub='';
    if(Math.abs(diff)<6*3600e3)sub=diff>0?`${rowOf(mid)[1]} 開賽 · 還有 ${mmss(diff)}`:`表定 ${rowOf(mid)[1]} · 已延遲 ${mmss(-diff)}`;
    return {txt:'3:00',cls:'ready',sub};
  }
  if(el<0)return {txt:String(Math.ceil(-el/1000)),cls:'lead',sub:'準備'};
  if(el>=DUR)return {txt:'0:00',cls:'end',sub:el<DUR+POST?`終場 · ${Math.ceil((DUR+POST-el)/1000)} 秒後計分`:'終場'};
  const rem=DUR-el;
  if(t.st==='pause')return {txt:mmss(rem),cls:'pause',sub:'暫停'};
  return {txt:mmss(rem),cls:rem<=10000?'crit':rem<=20000?'warn':'',sub:rem<=20000?'禁止維修':''};
}

/* ---------- sound: original synthesized cues, FRC-like in spirit ---------- */
function actx(){
  if(!ac){const C=window.AudioContext||window.webkitAudioContext;if(!C)return null;ac=new C();master=ac.createGain();master.gain.value=.8;master.connect(ac.destination)}
  if(ac.state==='suspended')ac.resume();return ac;
}
function tone(f,t0,d,type,g,f2){
  const a=actx();if(!a)return;const T0=a.currentTime+t0,o=a.createOscillator(),v=a.createGain();
  o.type=type||'sine';o.frequency.setValueAtTime(f,T0);if(f2)o.frequency.linearRampToValueAtTime(f2,T0+d);
  v.gain.setValueAtTime(0,T0);v.gain.linearRampToValueAtTime(g||.2,T0+.012);v.gain.setValueAtTime(g||.2,T0+d*.6);v.gain.exponentialRampToValueAtTime(.001,T0+d);
  o.connect(v).connect(master);o.start(T0);o.stop(T0+d+.05);
}
function brass(f,t0,d,g){
  const a=actx();if(!a)return;const T0=a.currentTime+t0,lp=a.createBiquadFilter(),v=a.createGain();
  lp.type='lowpass';lp.frequency.setValueAtTime(900,T0);lp.frequency.linearRampToValueAtTime(2600,T0+.06);
  v.gain.setValueAtTime(0,T0);v.gain.linearRampToValueAtTime(g||.16,T0+.03);v.gain.setValueAtTime(g||.16,T0+d*.75);v.gain.exponentialRampToValueAtTime(.001,T0+d);
  for(const det of [-6,6]){const o=a.createOscillator();o.type='sawtooth';o.frequency.value=f;o.detune.value=det;o.connect(lp);o.start(T0);o.stop(T0+d+.05)}
  lp.connect(v).connect(master);
}
function chime(f,t0){for(const [r,g,d] of [[1,.14,1.4],[2,.035,.8]])tone(f*r,t0,d,'sine',g)}   // soft, low two-note chime
// every cue takes an offset in seconds so the 10 Hz loop can schedule it ahead on the audio clock
const SFX={
  beep:(o=0)=>tone(880,o,.14,'square',.1),
  hi:(o=0)=>tone(1320,o,.1,'square',.1),
  charge:(o=0)=>{[[392,0,.13],[523,.14,.13],[659,.28,.13],[784,.42,.28],[659,.74,.13],[784,.88,.7]].forEach(([f,t,d])=>brass(f,o+t,d))},
  bell:(o=0)=>{chime(587,o);chime(440,o+.42)},
  buzzer:(o=0)=>{tone(110,o,1.5,'sawtooth',.22);tone(117,o,1.5,'square',.12)},
  horn:(o=0)=>{brass(98,o,1.1,.2);brass(147,o,1.1,.1)},
  tick:()=>tone(1500,0,.05,'square',.06),
  fanfare:()=>{[[523,0,.16],[659,.16,.16],[784,.32,.16],[1047,.5,.9]].forEach(([f,t,d])=>brass(f,t,d,.15));brass(523,.5,.9,.08);brass(659,.5,.9,.08)}
};
// a barely-there 40 Hz hum keeps HDMI / Bluetooth / USB speakers from going to sleep, which clips the first beep
let keep=null;
function keepAwake(on){
  const a=actx();if(!a)return;
  if(on&&!keep){const o=a.createOscillator(),g=a.createGain();o.frequency.value=40;g.gain.value=.0006;o.connect(g).connect(master);o.start();keep=o}
  else if(!on&&keep){try{keep.stop()}catch(x){}keep=null}
}

/* ---------- 10 Hz loop: clock faces, cues, end-of-match prompt ---------- */
function tick(){
  const R=route();
  if(R.v==='board'){
    const mid=liveMid(),tk=tkOf(mid),v=tView(mid),e=$('btimer'),s=$('bsub');
    if(e){if(e.textContent!==v.txt)e.innerHTML=digits(v.txt);e.className='btimer '+v.cls;if(s&&s.textContent!==v.sub)s.textContent=v.sub}
    const pg=$('tprog'),cb=$('cbox');if(pg){const elx=elapsed(tk);pg.style.width=(tget(tk).st==='ready'?0:Math.min(1,Math.max(0,elx/DUR))*100)+'%'}if(cb)cb.className='clockbox '+v.cls;
    const t=tget(tk),el=elapsed(tk),pr=lastEl[tk];
    if(t.st==='run'&&pr!=null&&soundOn){
      const LA=250,due=x=>pr<x-LA&&el>=x-LA,at=x=>Math.max(0,(x-el)/1000);   // schedule 250 ms ahead, exactly on time
      for(const x of [-2000,-1000])if(due(x))SFX.beep(at(x));
      if(due(0))SFX.charge(at(0));
      if(due(DUR-20000))SFX.bell(at(DUR-20000));
      for(let k=9;k>=1;k--)if(due(DUR-k*1000))SFX.hi(at(DUR-k*1000));
      if(due(DUR))SFX.buzzer(at(DUR));
    }
    if(t.st==='run'&&room&&Math.floor(el/1000)!==Math.floor((pr??el)/1000)){try{room.emit('tick',{tk,el})}catch(x){}}
    lastEl[tk]=t.st==='run'?el:null;
    if(animUntil&&Date.now()>animUntil){animUntil=0;animKind=null;render()}
    if(trUntil&&Date.now()>trUntil){trUntil=0;render()}
    if(tbUntil&&Date.now()>tbUntil){tbUntil=0;render()}
    if(t.st==='run'&&pr!=null&&pr<DUR&&el>=DUR)setTimeout(render,0);   // 3:00 reached: shrink the clock back
  }
  if(R.v==='match'){
    const tk=tkOf(R.mid),v=tView(R.mid),e=$('clock');
    const pb=$('pzb');if(pb){const on=tget(tk).st==='run'&&elapsed(tk)<DUR&&!(S.meta[R.mid]||{}).done;if(pb.disabled===on)pb.disabled=!on}
    if(e){e.textContent=v.cls==='ready'?'未開始':v.cls==='lead'?'準備 '+v.txt:v.cls==='end'?'終場':(v.cls==='pause'?'暫停 ':'⏱ ')+v.txt;e.className='clock num '+v.cls}
    if(tget(tk).st!=='ready'&&elapsed(tk)>=DUR+POST&&!phoneNote[tk]){phoneNote[tk]=1;flash('終場 3 秒已過：請記錄 Stair／Tower 的終場狀態')}
  }
}

/* ---------- reveal animation ---------- */
function countUp(el,to,t0,d){
  const go=now=>{const p=Math.min(1,Math.max(0,(now-t0)/d));if(p<1)el.textContent=String(Math.floor(to/2*(1-Math.pow(1-p,3))));else el.innerHTML=fmtD(to);if(p<1&&animUntil)requestAnimationFrame(go)};
  el.textContent='0';requestAnimationFrame(go);
}
function playReveal(kind){
  const reduce=matchMedia('(prefers-reduced-motion: reduce)').matches,root=document.querySelector('.board');if(!root)return;
  if(reduce){if(soundOn)SFX.fanfare();return}
  const t0=performance.now();
  if(kind==='full'){
    root.querySelectorAll('.br2').forEach((row,i)=>{const at=t0+600+i*450;row.querySelectorAll('.num').forEach(n=>countUp(n,+n.dataset.to,at,400));if(soundOn)setTimeout(SFX.tick,600+i*450)});
    root.querySelectorAll('.big').forEach(n=>countUp(n,+n.dataset.to,t0+3500,3200));
    if(soundOn)setTimeout(SFX.fanfare,7100);
    setTimeout(()=>{const d=document.querySelector('.board .duel');if(d&&d.dataset.lead)d.classList.add(d.dataset.lead)},7000);
  }else if(soundOn)SFX.fanfare();
}
