import fs from 'fs';
const E = await import('../src/engine.js?'+Date.now());
const [inp,lmf,qx,qy]=process.argv.slice(2);
const meta=JSON.parse(fs.readFileSync(inp+'.json')); const data=new Uint8Array(fs.readFileSync(inp+'.rgb'));
const full={w:meta.w,h:meta.h,data,k:1}; const lms=JSON.parse(fs.readFileSync(lmf));
const F=E.analyzeFace(full,lms[0],0); E.updateBlemishes(F,0.7,[],0.7);
const {aw,ah}=F;
for(const c of F.comps){ const fx=F.cx0+(c.x+0.5)*F.ax, fy=F.cy0+(c.y+0.5)*F.ay; const d=Math.hypot(fx-qx,fy-qy);
 if(d<400){ const i=Math.round(c.y)*aw+Math.round(c.x); console.log(c.ok,Math.round(fx),Math.round(fy),'r',(c.rad*F.ax).toFixed(1),'peak',c.peak.toFixed(1),'dA',F.dA[i].toFixed(3),'rA',F.rA[i].toFixed(2),'Y',F.Y[i].toFixed(0),'mY',F.mY.toFixed(0));}}
console.log('stats',JSON.stringify(F.stats),'s',F.s,'ax',F.ax);
