// Counts top level cards and visible filled primary buttons on each tab at phone width.
// Run after building into .ci-serve (see tools/seed). Compare with tests/clutter-baseline.json.
const { chromium } = require('playwright');
const http = require('http'), fs = require('fs'), path = require('path');
const DIR=path.join(process.cwd(),'.ci-serve');
const mime={'.html':'text/html','.js':'text/javascript','.css':'text/css','.svg':'image/svg+xml','.json':'application/json','.wasm':'application/wasm'};
const srv=http.createServer((q,r)=>{let p=decodeURIComponent(q.url.split('?')[0]);if(p.endsWith('/'))p+='index.html';const f=path.join(DIR,p);fs.readFile(f,(e,d)=>{if(e){r.writeHead(404);r.end();}else{r.writeHead(200,{'content-type':mime[path.extname(f)]||'application/octet-stream'});r.end(d);}});});
(async()=>{await new Promise(r=>srv.listen(5279,r));
const b=await chromium.launch();
const ctx=await b.newContext({viewport:{width:390,height:844},timezoneId:'Europe/Lisbon',locale:'en-GB'});
const page=await ctx.newPage();
await page.clock.setFixedTime(new Date('2027-05-14T10:00:00Z'));
await page.goto('http://localhost:5279/seed.html');await page.waitForFunction(()=>document.title==='SEEDED',null,{timeout:30000});
const routes={today:'#/trip/trip-sample-lisbon-porto/today',itinerary:'#/trip/trip-sample-lisbon-porto',wallet:'#/kit',explore:'#/highlights'};
for(const [n,h] of Object.entries(routes)){
await page.goto('http://localhost:5279/'+h);await page.waitForTimeout(1500);
const r=await page.evaluate(()=>{const main=document.querySelector('main')||document.body;
const cards=[...main.querySelectorAll(':scope > section, :scope > .card, :scope > details, :scope > div > .card')].filter(e=>e.offsetHeight>0).length;
const prim=[...main.querySelectorAll('.btn-primary, button.primary')].filter(e=>e.offsetHeight>0).length;
return {cards,prim};});
console.log(n,JSON.stringify(r));}
await b.close();srv.close();})();
