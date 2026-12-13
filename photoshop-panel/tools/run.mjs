// Testlauf wie im Photoshop Panel: Gesichter per CPU, Engine, drei Stufen
import fs from 'fs';
globalThis.window = globalThis; globalThis.document = { createElement: () => ({ getContext: () => null }) };
const fa = await import('../../lib/face-api/face-api.esm.js'); const tf = fa.tf;
const E = await import('../src/engine.js');
await tf.setBackend('cpu'); await tf.ready();
const M=new URL('../../models/face/', import.meta.url).pathname;
async function load(net, name){ const man=JSON.parse(fs.readFileSync(M+name+'-weights_manifest.json')); const all=Buffer.concat(man[0].paths.map(p=>fs.readFileSync(M+p))); await net.loadFromWeightMap(tf.io.decodeWeights(all.buffer.slice(all.byteOffset,all.byteOffset+all.byteLength), man.flatMap(g=>g.weights))); }
await load(fa.nets.ssdMobilenetv1,'ssd_mobilenetv1_model'); await load(fa.nets.faceLandmark68Net,'face_landmark_68_model');
const [inp,out]=process.argv.slice(2);
const meta=JSON.parse(fs.readFileSync(inp+'.json')); const data=new Uint8Array(fs.readFileSync(inp+'.rgb'));
const full={w:meta.w,h:meta.h,data,k:1};
const small=E.downscaleImage(full,1280);
const res=await fa.detectAllFaces(tf.tensor3d(small.data,[small.h,small.w,3],'int32'),new fa.SsdMobilenetv1Options({minConfidence:0.42})).withFaceLandmarks();
const k=full.w/small.w;
const lms=res.map(r=>r.landmarks.positions.map(p=>[p.x*k,p.y*k])).filter(l=>Math.hypot(l[16][0]-l[0][0],l[16][1]-l[0][1])>40);
const G={noise:E.estimateNoise(full),longEdge:Math.max(full.w,full.h)};
const AUTO={blemish:70,marks:70,blemFade:100,texture:100,skin:50,tone:65,uniform:25,eyes:20,teeth:45,sharpen:20};
const P0={strokes:[],restores:[],spots:[],denoise:0,detail:0,exposure:0,contrast:0,warmth:0,blemish:0,marks:0,blemFade:100,texture:100,skin:0,tone:0,uniform:0,eyes:0,teeth:0,sharpen:0};
const P=Object.assign({},P0,AUTO,JSON.parse(process.argv[4]||'{}'));
const faces=lms.map((l,i)=>E.analyzeFace(full,l,i)); for(const F of faces) E.updateBlemishes(F,P.blemish/100,[],P.marks/100);
const t0=Date.now(); const r=E.renderFull(full,P,faces,G);
fs.writeFileSync(out+'.rgb',r); fs.writeFileSync(out+'.json',JSON.stringify({w:full.w,h:full.h,box:faces[0]?[faces[0].cx0,faces[0].cy0,faces[0].cw,faces[0].ch]:null}));
console.log('haare',faces.map(f=>f.hair&&f.hair.count).join());console.log(inp.split('/').pop(),'faces',faces.length,'stellen',faces.map(f=>f.count).join(),'render ms',Date.now()-t0);
