// Prints a script to run in a browser tab signed in to Dify: it creates the "Part 21 case flow" app if
// it's missing and saves the graph from case-flow.mjs as the draft. Usage: node scripts/dify/sync-in-browser.mjs
import fs from "node:fs";
const builder = fs.readFileSync(new URL("./case-flow.mjs", import.meta.url), "utf8").replace(/^export function/m, "function");
process.stdout.write(`${builder}
const csrf = document.cookie.split('; ').find(c=>c.startsWith('csrf_token=')||c.startsWith('__Host-csrf_token='))?.split('=').slice(1).join('=');
const H = {'content-type':'application/json', 'X-CSRF-Token': csrf};
const api = async (path, method='GET', body) => { const r = await fetch('/console/api'+path, {method, credentials:'include', headers:H, body: body?JSON.stringify(body):undefined}); const t = await r.text(); let j; try{j=JSON.parse(t)}catch{j=t}; return [r.status, j]; };
const list = await api('/apps?page=1&limit=50&name=Part%2021%20case%20flow');
let app = (list[1].data||[]).find(a=>a.name==='Part 21 case flow');
if (!app) { const c = await api('/apps','POST',{name:'Part 21 case flow', mode:'workflow', icon_type:'emoji', icon:'⚛️', icon_background:'#E0F2FE', description:'NCR or observation → QA screening → engineering evaluation → QA review and closure, or routing to the Responsible Officer → 2-day and 30-day NRC notices, or 21.21(b) referral. Rules and sign-offs stay in the Part 21 app.'}); app = c[1]; }
const g = buildCaseFlow();
const cur = await api('/apps/'+app.id+'/workflows/draft');
const save = await api('/apps/'+app.id+'/workflows/draft','POST',{graph:g.graph, features:g.features, hash: cur[0]===200 ? cur[1].hash : null, conversation_variables: []});
({appId: app.id, nodes: g.graph.nodes.length, draft: save[0], resp: JSON.stringify(save[1]).slice(0,300)})
`);
