const http=require('http'),fs=require('fs'),path=require('path');const R=process.env.WORK||process.cwd();
http.createServer((q,s)=>{const p=decodeURIComponent(q.url.split('?')[0]);
 if(q.method==='POST'&&p.startsWith('/save/')){const f=fs.createWriteStream(path.join(R,'dec',path.basename(p)));q.pipe(f);f.on('finish',()=>{s.writeHead(200);s.end('ok')});return}
 const f=path.join(R,p==='/'?'dec.html':p);fs.readFile(f,(e,d)=>{if(e){s.writeHead(404);s.end();return}const t={'.html':'text/html','.js':'text/javascript','.wasm':'application/wasm'}[path.extname(f)]||'application/octet-stream';s.writeHead(200,{'Content-Type':t});s.end(d)})}).listen(8300);
