// Uncached path: every request runs the serverless function and Postgres (no edge cache).
const BASE="https://agricoop-marketplace-final-capstone.vercel.app", USERS=50, SECONDS=120, THINK=3000;
const urls=[`${BASE}/api/health`,`${BASE}/api/trpc/marketplace.byId?input=${encodeURIComponent(JSON.stringify({json:{id:65}}))}&nocache=`];
const lat=[];let ok=0,err=0;const codes={};const end=Date.now()+SECONDS*1000;
async function user(i){while(Date.now()<end){for(const u0 of urls){const u=u0.endsWith("=")?u0+Math.random():u0;const t=performance.now();try{const r=await fetch(u,{headers:{"user-agent":"agricoop-loadtest/1.0"}});await r.arrayBuffer();lat.push(performance.now()-t);codes[r.status]=(codes[r.status]||0)+1;r.ok?ok++:err++;}catch{err++;codes.network=(codes.network||0)+1;}}
await new Promise(r=>setTimeout(r,THINK/2+Math.random()*THINK));}}
const s=Date.now();await Promise.all(Array.from({length:USERS},(_, i)=>user(i)));const p=q=>{const a=[...lat].sort((x,y)=>x-y);return Math.round(a[Math.min(a.length-1,Math.floor(q/100*a.length))])};
console.log(JSON.stringify({target:"uncached function + database (/api/health, marketplace.byId)",users:USERS,seconds:Math.round((Date.now()-s)/1000),requests:ok+err,rps:+((ok+err)/((Date.now()-s)/1000)).toFixed(1),errorRate:(err/(ok+err)*100).toFixed(2)+"%",statusCodes:codes,p50:p(50),p95:p(95),p99:p(99)}));
