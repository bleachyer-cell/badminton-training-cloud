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

export default {async fetch(req,env){
 const url=new URL(req.url);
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
