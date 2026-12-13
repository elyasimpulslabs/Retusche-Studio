const {chromium}=require('playwright');(async()=>{const b=await chromium.launch();const p=await b.newPage();await p.goto('http://localhost:8300/dec.html');
for(const n of process.argv.slice(2)){const t=Date.now();try{console.log(n,JSON.stringify(await p.evaluate(x=>dec(x),n)),Date.now()-t,'ms')}catch(e){console.log(n,'ERR',e.message.slice(0,200))}}await b.close()})();
