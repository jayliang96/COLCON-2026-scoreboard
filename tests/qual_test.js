// qualification outlook: whatever the remaining prelims produce, a team marked 出線 must finish top 2 and 淘汰 must not
const fs=require('fs'),path=require('path');
require('vm').runInThisContext(fs.readFileSync(path.join(__dirname,'..','logic.js'),'utf8').replace(/^const /gm,'var ').replace(/^let /gm,'var '));
let fail=0,checks=0;
const R=n=>Math.floor(Math.random()*n);
const play=(mid,o)=>{S.meta[mid]={done:true};const v=()=>({st:[R(4),R(3),0,0,0,0,0,0,R(2)]});
  const a=v(),b=v();if(o==='d')b.st=a.st.slice();else if(o==='b'){a.st[8]+=5}else{b.st[8]+=5}S.sides[mid+'-b']=a;S.sides[mid+'-w']=b};
for(let it=0;it<3000;it++){
  S.meta={};S.sides={};
  const pre=SCHED.slice(0,12),k=R(13),order=[...pre].sort(()=>Math.random()-.5);
  order.slice(0,k).forEach(r=>play(r[0],'bdw'[R(3)]));
  const q={A:qual('A'),B:qual('B')};
  order.slice(k).forEach(r=>play(r[0],'bdw'[R(3)]));
  for(const g of ['A','B']){const top=standings(g).rows.slice(0,2).map(x=>x.id);
    for(const x of q[g].rows){checks++;
      if(x.st==='in'&&!top.includes(x.id)){fail++;if(fail<5)console.log('in but out',g,x)}
      if(x.st==='out'&&top.includes(x.id)){fail++;if(fail<5)console.log('out but in',g,x)}}}
}
console.log(`qualification outlook: ${checks} checks, ${fail} failures`);process.exit(fail?1:0);
