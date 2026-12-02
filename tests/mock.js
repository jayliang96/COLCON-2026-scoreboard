// Mock of the artifact runtime for testing: a shared document DB (localStorage + BroadcastChannel), user and room.
(()=>{
  const KEY='__mockdb',bc=new BroadcastChannel('__mockdb'),rc=new BroadcastChannel('__mockroom');
  const lat=()=>window.__lat??30;
  let mem=null;const load=()=>mem||(mem=JSON.parse(localStorage.getItem(KEY)||'{}'));
  const store=s=>{mem=s;localStorage.setItem(KEY,JSON.stringify(s))};
  const subs=[];
  window.__writes=0;
  const snap=(id,d)=>({id,exists:true,data:()=>JSON.parse(JSON.stringify(d)),metadata:{fromCache:false,hasPendingWrites:false}});
  const emit=()=>{const s=load();for(const sub of subs){
    const changes=[],cur={};for(const p in s){const parts=p.split('/');if(parts.length===2&&parts[0]===sub.col)cur[parts[1]]=s[p]}
    for(const id in cur){const j=JSON.stringify(cur[id]);if(!(id in sub.known))changes.push({type:'added',id,d:cur[id]});else if(sub.known[id]!==j)changes.push({type:'modified',id,d:cur[id]});sub.known[id]=j}
    for(const id in sub.known)if(!(id in cur)){changes.push({type:'removed',id,d:JSON.parse(sub.known[id])});delete sub.known[id]}
    if(changes.length||!sub.first){sub.first=1;const docs=Object.keys(cur).map(id=>snap(id,cur[id]));
      const S={docs,size:docs.length,empty:!docs.length,metadata:{fromCache:false,hasPendingWrites:false},docChanges:()=>changes.map(c=>({type:c.type,doc:snap(c.id,c.d),oldIndex:-1,newIndex:-1}))};
      setTimeout(()=>sub.next(S),lat())}}};
  bc.onmessage=e=>{if(e.data&&e.data.s){mem=e.data.s;emit()}};
  const write=(path,fn)=>new Promise((res,rej)=>setTimeout(()=>{if(window.__offline){rej({code:'unavailable'});return}const s=JSON.parse(JSON.stringify(load()));fn(s);store(s);window.__writes++;bc.postMessage({s});emit();res()},lat()));
  const db={doc:p=>({path:p,set:d=>write(p,s=>{s[p]=JSON.parse(JSON.stringify(d))}),update:d=>{const s0=load();if(!(p in s0))return new Promise((_,rej)=>setTimeout(()=>rej({code:'invalid_argument'}),lat()));const dm=(b,q)=>{if(!b||typeof b!=='object'||Array.isArray(b)||!q||typeof q!=='object'||Array.isArray(q))return q;const o={...b};for(const k in q)o[k]=dm(b[k],q[k]);return o};return write(p,s=>{s[p]=dm(s[p],JSON.parse(JSON.stringify(d)))})},delete:()=>write(p,s=>{delete s[p]})}),
    collection:c=>({onSnapshot(next){const sub={col:c,next,known:{}};subs.push(sub);setTimeout(emit,lat());return()=>subs.splice(subs.indexOf(sub),1)}})};
  const room={emit:(t,d)=>rc.postMessage({t,d}),on:(t,fn)=>rc.addEventListener('message',e=>{if(e.data.t===t)fn(e.data.d)})};
  const user={can:async()=>true,id:async()=>'tester'};
  window.claude={use:async n=>{await new Promise(r=>setTimeout(r,20));return n==='db'?db:n==='room'?room:n==='user'?user:null}};
  if(window.__skew){const N=Date.now.bind(Date);Date.now=()=>N()+window.__skew}
})();
