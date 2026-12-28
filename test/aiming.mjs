import fs from 'node:fs';
const L=fs.readFileSync(process.argv[2],'utf8').trim().split('\n').map(JSON.parse),ev=L.flatMap(x=>x.r.map(e=>Object.assign(e,{cal:x.cal}))),A=L[0].w/L[0].h,t0=ev[0][0];
const fr=ev.filter(e=>e[1]==='f'),a=ev.filter(e=>e[1]==='a'),sh=ev.filter(e=>e[1]==='shot'),acts=ev.filter(e=>e[1]==='act');
const pc=(v,p)=>{const o=[...v].sort((x,y)=>x-y);return o.length?+o[Math.floor(p*(o.length-1))].toFixed(3):null};
const idx=t=>{let lo=0,hi=fr.length-1;while(lo<hi){const m=(lo+hi+1)>>1;if(fr[m][0]<=t)lo=m;else hi=m-1}return lo};
console.log('other actions:',acts.filter(e=>e[2]!=='fire').map(e=>((e[0]-t0)/1000).toFixed(0)+'s '+e[2]).join(' ')||'none');
const near=s=>s[4].map(([x,y,r,m])=>({x,y,r,m,d:Math.hypot((s[2]-x)*A,s[3]-y)/r})).sort((p,q)=>p.d-q.d)[0];
let over=[],shake=[],times=[],corr=[];
for(let i=1;i<sh.length;i++){const n=near(sh[i]);if(!n||n.d>1.06||n.m)continue;const s=idx(Math.max(sh[i-1][0],sh[i][0]-1500)),e=idx(sh[i][0]),p0=fr[s],dx=(n.x-p0[2])*A,dy=n.y-p0[3],D=Math.hypot(dx,dy);if(D<.2)continue;let mx=0,ent=0,inside=false;for(let k=s;k<=e;k++){const px=(fr[k][2]-p0[2])*A,py=fr[k][3]-p0[3];mx=Math.max(mx,(px*dx+py*dy)/D);const q=Math.hypot((fr[k][2]-n.x)*A,fr[k][3]-n.y)<n.r;if(q&&!inside)ent++;inside=q}over.push((mx-D)/D);corr.push(ent);times.push(fr[e][0]-p0[0]);
 const w=fr.slice(idx(sh[i][0]-150),e+1),cx=w.reduce((u,f)=>u+f[2],0)/w.length,cy=w.reduce((u,f)=>u+f[3],0)/w.length;shake.push(Math.sqrt(w.reduce((u,f)=>u+((f[2]-cx)*A)**2+(f[3]-cy)**2,0)/w.length))}
console.log(`moves to still targets ${over.length}: overshoot p50 ${pc(over,.5)} p75 ${pc(over,.75)} p90 ${pc(over,.9)}; entered target more than once ${corr.filter(c=>c>1).length}; time p50 ${pc(times,.5)} ms; motion in last 150 ms (screen heights) p50 ${pc(shake,.5)}`);
let g={s:[0,0],m:[0,0]};for(const s of sh){const n=near(s);if(!n)continue;const z=n.m?g.m:g.s;z[1]++;if(n.d<=1.06)z[0]++}console.log('hits still',g.s.join('/'),'moving',g.m.join('/'));
let st={s:0};const run=[];for(const e of a){const l=run.at(-1);if(l)st.s=Math.hypot(e[6][1]-l[1],e[6][2]-l[2]);run.push([e[6][0],e[6][1],e[6][2]])}
const tr=[];for(let i=0;i+30<run.length;i+=15){const w=run.slice(i,i+30),n=30,mt=w.reduce((u,r)=>u+r[0],0)/n;let R=0,ok=true;for(const c of[1,2]){const m=w.reduce((u,r)=>u+r[c],0)/n;let xy=0,xx=0;for(const r of w){xy+=(r[0]-mt)*(r[c]-m);xx+=(r[0]-mt)**2}const b=xy/xx;if(Math.abs(b)*1000>2||Math.max(...w.map(r=>r[c]))-Math.min(...w.map(r=>r[c]))>3)ok=false;R+=w.reduce((u,r)=>u+(r[c]-m-b*(r[0]-mt))**2,0)/n}if(ok)tr.push(Math.sqrt(R))}
console.log(`hand held still: ${tr.length} windows, tremor p50 ${pc(tr,.5)} deg`);
for(const m of[0,1]){const o=[];for(let D=-60;D<=100;D+=20){let h=0,n=0;for(const s of sh){const c=near(s);if(!c||c.m!==m)continue;n++;const f=fr[idx(s[0]-10-D)];if(Math.hypot((f[2]-c.x)*A,f[3]-c.y)/c.r<=1.06)h++}o.push(`${D+10}:${h}/${n}`)}console.log(m?'moving (target frozen)':'still','look back',o.join(' '))}
const c=ev.findLast(e=>e.cal).cal;console.log('cal',c.halfYaw.toFixed(1),c.halfPitch.toFixed(1),'raw',ev.filter(e=>e[1]==='rawcal').map(e=>e.slice(2).map(x=>x.toFixed(1)).join('x')).join(' '));
