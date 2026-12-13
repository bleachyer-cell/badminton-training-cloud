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
const b18Amounts=new Set([0,18,36,54,72]);
const b18Obj=v=>v!==null&&typeof v==='object'&&!Array.isArray(v);
const b18Id=id=>/^20\d{5}$/.test(id)&&+id>=2020001&&+id%1000>=1&&+id%1000<=366;
function b18Valid(entries,deleted){
 return b18Obj(entries)&&b18Obj(deleted)&&Object.keys(entries).length+Object.keys(deleted).length<=30000&&Object.entries(entries).every(([id,e])=>b18Id(id)&&b18Obj(e)&&Object.keys(e).length>0&&!Object.hasOwn(deleted,id)&&Object.entries(e).every(([m,v])=>['B18-P','B18-X'].includes(m)&&b18Amounts.has(v)))&&Object.entries(deleted).every(([id,v])=>b18Id(id)&&v===true);
}
async function b18State(req,env){
 if(!['GET','PUT'].includes(req.method))return json({error:'Method not allowed'},405);
 await env.DB.prepare('CREATE TABLE IF NOT EXISTS b18_sync_state (id INTEGER PRIMARY KEY CHECK(id=1), payload TEXT NOT NULL, revision INTEGER NOT NULL CHECK(revision>0))').run();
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
 ['中国福彩网','https://www.cwl.gov.cn/cwl_admin/front/cwlkj/search/kjxx/findDrawNotice?name=kl8&dayStart=&dayEnd=&pageNo=1&pageSize=50','cwl'],
 ['上海福彩','https://www.swlc.net.cn/lottery/kl8.html?limit=50&view=previous','html'],
 ['广西福彩','https://www.gxcaipiao.com.cn/notice/list/kl8/1.html','html']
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
   if(rows.has(issue)&&JSON.stringify(rows.get(issue).nums)!==JSON.stringify(nums))throw Error('Source conflict');
   rows.set(issue,item);break;
  }
 }
 if(!rows.size)throw Error('No valid rows');
 return [...rows.values()].sort((a,b)=>a.issue-b.issue);
}

function parseNational(j){
 if(!j||j.state!==0||!Array.isArray(j.result)||!j.result.length)throw Error('Invalid national response');
 const rows=new Map(),today=new Date(Date.now()+8*3600000).toISOString().slice(0,10);
 for(const x of j.result){
  if(!x||typeof x.code!=='string'||!/^20\d{5}$/.test(x.code)||typeof x.date!=='string'||typeof x.red!=='string')throw Error('Invalid national row');
  if(x.name!==undefined&&!['kl8','快乐8','快乐八'].includes(x.name))throw Error('Wrong game');
  const dm=x.date.match(/^(\d{4}-\d{2}-\d{2})(?:\s*[(（][^）)]*[）)])?$/),parts=x.red.split(',').map(v=>v.trim());
  const id=Number(x.code),date=dm?.[1],nums=parts.map(Number);
  if(!date||date>today||date.slice(0,4)!==x.code.slice(0,4)||!Number.isFinite(Date.parse(date))||new Date(date+'T00:00:00Z').toISOString().slice(0,10)!==date||id%1000<1||id%1000>366||parts.length!==20||parts.some(v=>!/^\d{1,2}$/.test(v))||new Set(nums).size!==20||nums.some(n=>n<1||n>80)||rows.has(id))throw Error('Invalid or duplicate national draw');
  rows.set(id,{issue:id,date,nums:nums.sort((a,b)=>a-b),source:'中国福彩网'});
 }
 return [...rows.values()].sort((a,b)=>a.issue-b.issue);
}
const NATIONAL_PAGE='https://www.cwl.gov.cn/html5/ygkj/wqkjgg/kl8/';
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
async function drawFetch(url,kind,name){
 const controller=new AbortController(),timer=setTimeout(()=>controller.abort(),9500);
 try{
  const headers={Accept:kind==='html'?'text/html,application/xhtml+xml':'application/json'};
  if(kind==='cwl'){
   headers.Referer=NATIONAL_PAGE;
   // Ordinary public website session initialization; no challenge or access-control bypass.
   const home=await officialRequest(NATIONAL_PAGE,{Accept:'text/html,application/xhtml+xml'},controller.signal);
   if(!home.ok)throw drawError('PAGE_HTTP_'+home.status);
   let set=[];
   try{set=typeof home.headers.getSetCookie==='function'?home.headers.getSetCookie():typeof home.headers.getAll==='function'?home.headers.getAll('Set-Cookie'):[];}catch{}
   const cookies=set.map(v=>v.split(';')[0].trim()).filter(v=>/^[A-Za-z0-9_.-]+=[^;\r\n]*$/.test(v));
   if(cookies.length)headers.Cookie=cookies.join('; ');
   if(home.body)await home.body.cancel();
  }
  const res=await officialRequest(url,headers,controller.signal);
  if(!res.ok)throw drawError('HTTP_'+res.status);
  let body;try{body=await res.text();}catch(e){throw drawError(controller.signal.aborted?'TIMEOUT':'BODY_READ');}
  if(kind==='cwl'){
   let j;try{j=JSON.parse(body);}catch{throw drawError('NOT_JSON');}
   if(!Array.isArray(j?.result)||!j.result.length)throw drawError('EMPTY_API');
   try{return parseNational(j);}catch{throw drawError('INVALID_API_ROWS');}
  }
  try{return parseDrawTable(body,name);}catch(e){throw drawError(e.message==='Source conflict'?'SOURCE_CONFLICT':'HTML_NO_VALID_ROWS');}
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
 return {verification:'multi-official-v1',draws:draws.sort((a,b)=>a.issue-b.issue),sources,conflicts:[...new Set(conflicts)].sort((a,b)=>a-b),checkedAt};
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
 if(url.pathname==='/api/b18-health')return json({ok:true,storage:'D1',release:'b18-ledger-v1',configured:typeof env.ACCESS_HASH==='string'&&/^[a-f0-9]{64}$/.test(env.ACCESS_HASH)});
 const b18=url.pathname==='/api/b18-state';
 if(url.pathname!=='/api/state'&&!b18)return env.ASSETS.fetch(req);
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
