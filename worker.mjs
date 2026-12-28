// Private single-owner training calendar. Access code is verified by SHA-256.
const json=(data,status=200)=>new Response(JSON.stringify(data),{status,headers:{'content-type':'application/json; charset=utf-8','cache-control':'no-store','x-content-type-options':'nosniff','referrer-policy':'no-referrer'}});
async function authorized(req,env){
 const ACCESS_HASH=env.ACCESS_HASH;if(typeof ACCESS_HASH!=='string'||!(/^[a-f0-9]{64}$/.test(ACCESS_HASH)))throw Error('Access secret not configured');
 const h=req.headers.get('authorization')||'';if(!h.startsWith('Bearer ')||h.length>256)return false;
 const hash=Array.from(new Uint8Array(await crypto.subtle.digest('SHA-256',new TextEncoder().encode(h.slice(7))))).map(b=>b.toString(16).padStart(2,'0')).join('');
 let diff=0;for(let i=0;i<ACCESS_HASH.length;i++)diff|=hash.charCodeAt(i)^ACCESS_HASH.charCodeAt(i);return diff===0;
}
const date=s=>typeof s==='string'&&/^\d{4}-\d{2}-\d{2}$/.test(s)&&!isNaN(Date.parse(s))&&new Date(s+'T00:00:00Z').toISOString().slice(0,10)===s;
function valid(v){return v&&v.version===1&&v.entries&&typeof v.entries==='object'&&!Array.isArray(v.entries)&&Object.entries(v.entries).every(([k,r])=>date(k)&&r&&Number.isInteger(r.minutes)&&r.minutes>=0&&r.minutes<=1440&&typeof r.note==='string'&&r.note.length<=5000)&&Array.isArray(v.cycles)&&v.cycles.length>0&&v.cycles.every(c=>c&&typeof c.id==='string'&&typeof c.name==='string'&&c.name.trim()&&c.name.length<=60&&((date(c.start)&&(!c.end||(date(c.end)&&c.end>=c.start)))||(c.start===''&&c.end==='')))&&new Set(v.cycles.map(c=>c.id)).size===v.cycles.length&&v.cycles.some(c=>c.id===v.active)}

// B18 personal ledger: separate table, shared existing PIN rate limiter.
// Keep P, X and X4 distinct from their replacements so stored tickets still settle as purchased.
const b18Models=['B18-P','B18-X','B18-X4','B18-X95','B18-XB','B18-S2','B18-C32','B18-DS','B18-DSF','B18-C32N','B18-C44','B18-B','B18-E067','B18-E098','B18-E101','B18-E102','B18-E102G','B18-E102J07','B18-E102R13','B18-E102Q18','B18-E102B51','B18-E102WC32','B18-E102S39198','B18-E102D1699','B18-E102H0','B18-E102M1'];
const b18Amounts=new Set(Array.from({length:12},(_,i)=>18*i));
const b18BAmounts=new Set([0,22,44,66,88]);
const b18Obj=v=>v!==null&&typeof v==='object'&&!Array.isArray(v);
const b18Id=id=>/^20\d{5}$/.test(id)&&+id>=2020001&&+id%1000>=1&&+id%1000<=366;
function b18Valid(entries,deleted){
 return b18Obj(entries)&&b18Obj(deleted)&&Object.keys(entries).length+Object.keys(deleted).length<=30000&&Object.entries(entries).every(([id,e])=>b18Id(id)&&b18Obj(e)&&Object.keys(e).length>0&&!Object.hasOwn(deleted,id)&&Object.entries(e).every(([m,v])=>b18Models.includes(m)&&(m==='B18-B'?b18BAmounts:b18Amounts).has(v)))&&Object.entries(deleted).every(([id,v])=>b18Id(id)&&v===true);
}
// One-time ledger maintenance, executed only inside the authenticated state handler.
// Preserve the recorded amount; never infer an absent purchase. Keep the previous issue
// entry in a private D1 backup and make the correction + completion marker atomic.
async function b18RepairOnce(env){
 const name='ledger-repair-2026345-v1',model='B18-E102S39198';
 const issuePath='$.entries."2026345"',amountPath=issuePath+'."'+model+'"';
 await env.DB.prepare('CREATE TABLE IF NOT EXISTS b18_maintenance (name TEXT PRIMARY KEY, issue_entry TEXT NOT NULL, prior_revision INTEGER NOT NULL, completed INTEGER NOT NULL DEFAULT 0 CHECK(completed IN (0,1)))').run();
 const done=await env.DB.prepare('SELECT completed FROM b18_maintenance WHERE name=?').bind(name).first();
 if(done?.completed===1)return;
 await env.DB.batch([
  env.DB.prepare("INSERT OR IGNORE INTO b18_maintenance(name,issue_entry,prior_revision) SELECT ?,json_extract(payload,?),revision FROM b18_sync_state WHERE id=1 AND json_type(payload,?)='integer' AND json_extract(payload,?) IN (18,36,54,72)").bind(name,issuePath,amountPath,amountPath),
  env.DB.prepare('UPDATE b18_sync_state SET payload=json_set(payload,?,json_object(?,json_extract(payload,?))),revision=revision+1 WHERE id=1 AND revision=(SELECT prior_revision FROM b18_maintenance WHERE name=? AND completed=0) AND EXISTS (SELECT 1 FROM json_each(payload,?) WHERE key<>?)').bind(issuePath,model,amountPath,name,issuePath,model),
  env.DB.prepare('UPDATE b18_maintenance SET completed=1 WHERE name=? AND completed=0').bind(name)
 ]);
}

async function b18State(req,env){
 if(!['GET','PUT'].includes(req.method))return json({error:'Method not allowed'},405);
 await env.DB.prepare('CREATE TABLE IF NOT EXISTS b18_sync_state (id INTEGER PRIMARY KEY CHECK(id=1), payload TEXT NOT NULL, revision INTEGER NOT NULL CHECK(revision>0))').run();
 await b18RepairOnce(env);
 if(req.method==='GET'){
  const row=await env.DB.prepare('SELECT payload,revision FROM b18_sync_state WHERE id=1').first();
  return json(row?{...JSON.parse(row.payload),revision:row.revision}:{entries:{},deleted:{},revision:0});
 }
 if(Number(req.headers.get('Content-Length')||0)>1000000)return json({error:'数据过大'},413);
 const raw=await req.text();if(raw.length>1000000)return json({error:'数据过大'},413);
 let body;try{body=JSON.parse(raw)}catch{return json({error:'无效请求'},400)}
 if(!Number.isSafeInteger(body?.revision)||body.revision<0||!b18Valid(body.entries,body.deleted))return json({error:'无效账本数据'},400);
 const payload=JSON.stringify({entries:body.entries,deleted:body.deleted}),rev=body.revision;
 const result=rev===0?await env.DB.prepare('INSERT OR IGNORE INTO b18_sync_state(id,payload,revision) VALUES(1,?,1)').bind(payload).run():await env.DB.prepare('UPDATE b18_sync_state SET payload=?,revision=revision+1 WHERE id=1 AND revision=?').bind(payload,rev).run();
 if(result.meta.changes!==1)return json({error:'数据版本冲突，请同步后重试'},409);
 return json({revision:rev+1});
}


const DRAW_SOURCES=[
 ['上海福彩','https://www.swlc.net.cn/lottery/kl8.html?limit=50&view=previous','html'],
 ['江苏福彩','https://www.jslottery.com/winning_history?locale=zh-CN&lottery_type_id=17','html'],
 ['河北福彩','https://www.yzfcw.com/game/kl8Announce','hebei-html']
];
function drawText(v){return v.replace(/<[^>]*>/g,' ').replace(/&nbsp;|&#160;|&#xA0;/gi,' ').replace(/\s+/g,' ').trim();}
function parseDrawTable(html,source){
 const rows=new Map(),today=new Date(Date.now()+8*3600000).toISOString().slice(0,10);
 for(const match of html.matchAll(/<tr\b[^>]*>([\s\S]*?)<\/tr\s*>/gi)){
  const cells=[...match[1].matchAll(/<td\b[^>]*>([\s\S]*?)<\/td\s*>/gi)].map(m=>drawText(m[1]));
  for(let i=0;i+2<cells.length;i++){
   const code=cells[i].match(/^(20\d{5})(?:期)?$/),dateMatch=cells[i+1].match(/^(\d{4}-\d{2}-\d{2})(?:\s*[(（][^）)]*[）)])?$/);
   if(!code||!dateMatch)continue;
   const issue=+code[1],date=dateMatch[1],raw=cells[i+2];
   const compact=raw.replace(/\s/g,''),nums=/^\d{40}$/.test(compact)?compact.match(/../g).map(Number):raw.split(/[\s,，]+/).filter(Boolean).map(Number);
   if(issue%1000<1||issue%1000>366||date.slice(0,4)!==code[1].slice(0,4)||date>today||!Number.isFinite(Date.parse(date))||new Date(date+'T00:00:00Z').toISOString().slice(0,10)!==date||nums.length!==20||new Set(nums).size!==20||nums.some(n=>!Number.isInteger(n)||n<1||n>80))continue;
   nums.sort((a,b)=>a-b);const item={issue,date,nums,source};
   if(rows.has(issue)&&(rows.get(issue).date!==date||JSON.stringify(rows.get(issue).nums)!==JSON.stringify(nums)))throw Error('Source conflict');
   rows.set(issue,item);break;
  }
 }
 if(!rows.size)throw Error('No valid rows');
 return [...rows.values()].sort((a,b)=>a.issue-b.issue);
}


function parseHebeiDraw(html,source){
 const clean=html.replace(/<(script|style|template)\b[^>]*>[\s\S]*?<\/\1\s*>/gi,' ').replace(/<!--[\s\S]*?-->/g,' ');
 const plain=drawText(clean).replace(/&quot;|&#34;/g,'"');
 const titles=[...new Set([...plain.matchAll(/快乐\s*8\s*[”"」]?\s*第\s*(20\d{5})\s*期\s*开奖公告/g)].map(m=>m[1]))];
 const choices=[],defaults=[];
 const attr=(s,n)=>new RegExp('(?:^|\\s)'+n+'(?:\\s*=\\s*(?:"[^"]*"|\'[^\']*\'|[^\\s>]+))?(?=\\s|$)','i').test(s);
 for(const sel of clean.matchAll(/<select\b([^>]*)>([\s\S]*?)<\/select\s*>/gi)){
  if(attr(sel[1],'multiple')||attr(sel[1],'disabled'))continue;
  const opts=[...sel[2].matchAll(/<option\b([^>]*)>([\s\S]*?)<\/option\s*>/gi)];
  if(!opts.length||!opts.every(o=>/^20\d{5}$/.test(drawText(o[2]))))continue;
  const picked=opts.filter(o=>attr(o[1],'selected'));
  if(picked.length>1)throw Error('Source conflict');
  if(picked.length===1){if(!attr(picked[0][1],'disabled'))choices.push(drawText(picked[0][2]));continue;}
  // A standard single-select defaults to the first enabled option. Accept it
  // only when the official historical list independently anchors its position.
  if(opts.length<2||opts.some(o=>attr(o[1],'disabled')))continue;
  const ids=opts.map(o=>Number(drawText(o[2])));
  if(new Set(ids).size!==ids.length||ids.some((n,i)=>i>0&&n>=ids[i-1]))continue;
  const past=plain.match(/往期\s*开奖\s*(?:期次|期号)\s*开奖\s*号码\s*第\s*(20\d{5})\s*期\s*((?:\d{2}[\s,，]+){19}\d{2})(?!\d)/);
  if(!past)continue;
  const pn=past[2].split(/[\s,，]+/).map(Number);
  if(pn.length!==20||new Set(pn).size!==20||pn.some(n=>n<1||n>80))continue;
  if(ids[1]===Number(past[1])&&Math.floor(ids[0]/1000)===Math.floor(ids[1]/1000)&&ids[0]===ids[1]+1)defaults.push(String(ids[0]));
 }
 const ids=[...new Set([...titles,...choices,...defaults])];
 if(ids.length>1)throw Error('Source conflict');
 if(ids.length!==1)throw Error('No explicit issue');
 const current=plain.split(/往期\s*开奖/)[0];
 const dates=[...current.matchAll(/开奖日期\s*[:：]\s*(\d{4}-\d{2}-\d{2})(?:\s+\d{2}:\d{2}:\d{2})?/g)];
 const blocks=[...current.matchAll(/开奖\s*号码\s*[:：]\s*((?:\d{2}[\s,，]+){19}\d{2})(?!\d)(?=\s*(?:本期|河北\s*本期|$))/g)];
 if(dates.length!==1||blocks.length!==1)throw Error('No unique labelled draw');
 const issue=Number(ids[0]),date=dates[0][1],nums=blocks[0][1].split(/[\s,，]+/).map(Number),today=new Date(Date.now()+8*3600000).toISOString().slice(0,10);
 if(issue%1000<1||issue%1000>366||date.slice(0,4)!==ids[0].slice(0,4)||date>today||!Number.isFinite(Date.parse(date))||new Date(date+'T00:00:00Z').toISOString().slice(0,10)!==date||nums.length!==20||new Set(nums).size!==20||nums.some(n=>n<1||n>80))throw Error('Invalid draw');
 return [{issue,date,nums:nums.sort((a,b)=>a-b),source}];
}

function drawError(code){const e=new Error(code);e.drawCode=code;return e;}
async function officialRequest(url,headers,signal){
 // Follow ordinary redirects only within the same official origin, never to a third party.
 const origin=new URL(url).origin;let current=url;
 for(let i=0;i<3;i++){
  let res;try{res=await fetch(current,{headers,signal,redirect:'manual',cf:{cacheTtl:0,cacheEverything:false}});}catch(e){throw drawError(signal.aborted?'TIMEOUT':'NETWORK');}
  if([301,302,303,307,308].includes(res.status)){
   const loc=res.headers.get('location');if(!loc)throw drawError('REDIRECT');
   const next=new URL(loc,current);if(next.origin!==origin)throw drawError('REDIRECT_ORIGIN');current=next.href;continue;
  }
  return res;
 }
 throw drawError('REDIRECT_LIMIT');
}

async function fetchHebeiDetail(body,url,signal,name){
 // Discover the current official announcement from the overview; never pin an issue or infer its date.
 const clean=body.replace(/<(script|style|template)\b[^>]*>[\s\S]*?<\/\1\s*>/gi,' ').replace(/<!--[\s\S]*?-->/g,' ');
 const overview=drawText(clean).match(/快乐\s*8\s*第\s*(20\d{5})\s*期\s*每日开奖\s*((?:\d{1,2}[\s,，]+){19}\d{1,2})(?!\d)\s*开奖详情/);
 if(!overview) return parseHebeiDraw(body,name);
 const nums=overview[2].split(/[\s,，]+/).map(Number).sort((a,b)=>a-b);
 if(nums.length!==20||new Set(nums).size!==20||nums.some(n=>n<1||n>80))throw Error('Invalid overview');
 const urls=new Set();
 for(const m of clean.matchAll(/\bhref\s*=\s*(?:"([^"]+)"|'([^']+)'|([^\s>]+))/gi)){
  let target;try{target=new URL(m[1]||m[2]||m[3],url);}catch{continue;}
  if(target.origin===new URL(url).origin&&/^\/kjgg\/kl8\/\d+\.html$/.test(target.pathname))urls.add(target.origin+target.pathname);
 }
 if(urls.size!==1)throw Error('No unique current announcement');
 const response=await officialRequest([...urls][0],{Accept:'text/html,application/xhtml+xml'},signal);
 if(!response.ok)throw drawError('PAGE_HTTP_'+response.status);
 let html;try{html=await response.text();}catch{throw drawError(signal.aborted?'TIMEOUT':'BODY_READ');}
 const rows=parseHebeiDraw(html,name);
 if(rows.length!==1||rows[0].issue!==Number(overview[1])||rows[0].nums.join(',')!==nums.join(','))throw Error('Source conflict');
 return rows;
}

async function drawFetch(url,kind,name){
 const controller=new AbortController(),timer=setTimeout(()=>controller.abort(),9500);
 try{
  if(!['html','hebei-html'].includes(kind))throw drawError('UNSUPPORTED_SOURCE');
  const res=await officialRequest(url,{Accept:'text/html,application/xhtml+xml'},controller.signal);
  if(!res.ok)throw drawError('HTTP_'+res.status);
  let body;try{body=await res.text();}catch(e){throw drawError(controller.signal.aborted?'TIMEOUT':'BODY_READ');}
  try{return kind==='hebei-html'?await fetchHebeiDetail(body,url,controller.signal,name):parseDrawTable(body,name);}catch(e){throw drawError(e.drawCode||(e.message==='Source conflict'?'SOURCE_CONFLICT':'HTML_NO_VALID_ROWS'));}
 }catch(e){throw drawError(controller.signal.aborted?'TIMEOUT':e.drawCode||'UNKNOWN');}
 finally{clearTimeout(timer);}
}
function verifyDrawConsensus(all,checkedAt){
 const names=DRAW_SOURCES.map(x=>x[0]),groups=new Map(),conflicts=[],draws=[];
 const sources=names.map((name,i)=>({name,latest:all[i]?.status==='fulfilled'&&all[i].value.length?Math.max(...all[i].value.map(x=>x.issue)):null,error:all[i]?.status==='rejected'?(all[i].reason?.drawCode||'UNKNOWN'):null}));
 for(let i=0;i<names.length;i++){
  if(all[i]?.status!=='fulfilled')continue;
  const seen=new Map();
  for(const row of all[i].value){
   const key=row.date+'|'+row.nums.join(',');
   if(seen.has(row.issue)&&seen.get(row.issue)!==key){conflicts.push(row.issue);continue;}
   if(seen.has(row.issue))continue;
   seen.set(row.issue,key);
   if(!groups.has(row.issue))groups.set(row.issue,new Map());
   const g=groups.get(row.issue);
   if(!g.has(key))g.set(key,{row,voters:[]});
   g.get(key).voters.push(names[i]);
  }
 }
 for(const [issue,g] of groups){
  if(g.size!==1){conflicts.push(issue);continue;}
  const {row,voters}=[...g.values()][0];
  if(voters.length<2||conflicts.includes(issue))continue;
  draws.push({issue,date:row.date,nums:row.nums,source:voters.join(' + '),verifiedBy:voters,verifiedAt:checkedAt});
 }
 return {verification:'regional-official-v1',draws:draws.sort((a,b)=>a.issue-b.issue),sources,conflicts:[...new Set(conflicts)].sort((a,b)=>a-b),checkedAt};
}
async function b18Draws(req){
 if(req.method!=='GET')return json({error:'Method not allowed'},405);
 const all=await Promise.allSettled(DRAW_SOURCES.map(([name,url,kind])=>drawFetch(url,kind,name)));
 return json(verifyDrawConsensus(all,new Date().toISOString()));
}

export default {async fetch(req,env){
 const url=new URL(req.url);
 if(url.pathname==='/api/b18-draws')return b18Draws(req);
 if(url.pathname==='/api/health')return json({ok:true,storage:'D1',release:'cloud-pin-v2',configured:typeof env.ACCESS_HASH==='string'&&/^[a-f0-9]{64}$/.test(env.ACCESS_HASH)});
 if(url.pathname==='/api/b18-health')return json({ok:true,storage:'D1',release:'b18-ledger-v1',maintenanceVersion:1,amounts:[...b18Amounts],models:b18Models,configured:typeof env.ACCESS_HASH==='string'&&/^[a-f0-9]{64}$/.test(env.ACCESS_HASH)});
 const b18=url.pathname==='/api/b18-state';
 if(url.pathname!=='/api/state'&&!b18)return new Response('Not Found',{status:404,headers:{'content-type':'text/plain; charset=utf-8','cache-control':'no-store'}});
 try{
 const header=req.headers.get('authorization')||'';
 if(!/^Bearer [0-9]{4}$/.test(header))return json({error:'请输入四位访问码'},401);
 const bucket=Math.floor(Date.now()/600000);
 await env.DB.prepare('CREATE TABLE IF NOT EXISTS auth_attempts (id INTEGER PRIMARY KEY CHECK(id=1), bucket INTEGER NOT NULL, failures INTEGER NOT NULL)').run();
 const attempts=await env.DB.prepare('SELECT failures FROM auth_attempts WHERE id=1 AND bucket=?').bind(bucket).first();
 if(attempts&&attempts.failures>=10)return json({error:'尝试次数过多，请十分钟后再试'},429);
 if(!await authorized(req,env)){
 await env.DB.prepare('INSERT INTO auth_attempts(id,bucket,failures) VALUES(1,?,1) ON CONFLICT(id) DO UPDATE SET failures=CASE WHEN bucket=excluded.bucket THEN failures+1 ELSE 1 END,bucket=excluded.bucket').bind(bucket).run();
 return json({error:'访问码错误或未登录'},401);
 }
 if(b18)return await b18State(req,env);
 await env.DB.prepare('CREATE TABLE IF NOT EXISTS training_state (id INTEGER PRIMARY KEY CHECK (id=1), payload TEXT NOT NULL, revision INTEGER NOT NULL, updated_at TEXT NOT NULL DEFAULT CURRENT_TIMESTAMP)').run();
 if(req.method==='GET'){const row=await env.DB.prepare('SELECT payload, revision FROM training_state WHERE id=1').first();return json(row?{payload:JSON.parse(row.payload),revision:row.revision}:{payload:null,revision:0});}
 if(req.method!=='PUT')return json({error:'Method not allowed'},405);
 const raw=await req.text();if(raw.length>1000000)return json({error:'数据过大'},413);let body;try{body=JSON.parse(raw)}catch{return json({error:'无效请求'},400)}
 if(!Number.isSafeInteger(body.revision)||body.revision<0||!valid(body.payload))return json({error:'无效训练数据'},400);
 const payload=JSON.stringify(body.payload);
 const result=body.revision===0?await env.DB.prepare('INSERT OR IGNORE INTO training_state(id,payload,revision) VALUES(1,?,1)').bind(payload).run():await env.DB.prepare('UPDATE training_state SET payload=?, revision=revision+1, updated_at=CURRENT_TIMESTAMP WHERE id=1 AND revision=?').bind(payload,body.revision).run();
 if(result.meta.changes!==1)return json({error:'数据版本冲突，请同步后重试'},409);
 return json({ok:true,revision:body.revision+1});
 }catch(e){console.error('D1 request failed',e.message);return json({error:'云端数据库暂不可用'},503)}
}};
