import fs from 'fs';
const E = await import('../src/engine.js?'+Date.now());
const [inp,lmf,out,box,...vars]=process.argv.slice(2);
const meta=JSON.parse(fs.readFileSync(inp+'.json')); const data=new Uint8Array(fs.readFileSync(inp+'.rgb'));
const full={w:meta.w,h:meta.h,data,k:1}; const lms=JSON.parse(fs.readFileSync(lmf));
const G={noise:E.estimateNoise(full),longEdge:Math.max(full.w,full.h)};
const AUTO={blemish:70,marks:70,blemFade:100,texture:100,skin:50,tone:65,uniform:25,eyes:20,teeth:45,sharpen:20,hair:100,undereye:50};
const P0={strokes:[],restores:[],spots:[],denoise:0,detail:0,exposure:0,contrast:0,warmth:0,blemish:0,marks:0,blemFade:100,texture:100,skin:0,tone:0,uniform:0,eyes:0,teeth:0,sharpen:0};
const faces=lms.map((l,i)=>E.analyzeFace(full,l,i));
const [x,y,w,h]=box.split(',').map(Number); const outs=[];
for(const v of vars){const P=Object.assign({},P0,AUTO,JSON.parse(v)); for(const F of faces) E.updateBlemishes(F,P.blemish/100,[],P.marks/100);
 const pl=E.renderRegion(full,x,y,w,h,P,faces,G); const b=Buffer.alloc(w*h*3); for(let i=0;i<w*h;i++)for(let c=0;c<3;c++)b[i*3+c]=Math.max(0,Math.min(255,pl[c][i]+0.5)); outs.push(b);}
fs.writeFileSync(out,Buffer.concat(outs)); console.log('hair',faces[0].hair&&faces[0].hair.count);
