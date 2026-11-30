/* Monthly calendar report: offline rendering from authenticated cloud snapshot. */
(function(){
'use strict';
const W=1600,H=1132, FONT='"Microsoft YaHei","PingFang SC","Noto Sans CJK SC",sans-serif';
const colors={ink:'#16352a',muted:'#557168',green:'#166548',light:'#e9f5ed',line:'#cbdcd1',outside:'#f0f2f1',orange:'#a65b20',warm:'#fff0df',white:'#ffffff'};
const weekdays=['周日','周一','周二','周三','周四','周五','周六'];
const parse=s=>new Date(s+'T12:00:00Z'), iso=d=>d.toISOString().slice(0,10), first=s=>s.slice(0,7)+'-01';
const step=(s,n)=>{const d=parse(s);d.setUTCDate(d.getUTCDate()+n);return iso(d)};
const next=s=>{const d=parse(first(s));d.setUTCMonth(d.getUTCMonth()+1);return iso(d)};
const wd=s=>weekdays[parse(s).getUTCDay()], monthName=s=>s.slice(0,4)+'年'+Number(s.slice(5,7))+'月';
const duration=m=>m===0?'0 小时':(Math.floor(m/60)?Math.floor(m/60)+'小时':'')+(m%60?m%60+'分钟':'');
const safe=s=>s.replace(/[\\/:*?"<>|\u0000-\u001f]/g,'_').slice(0,70);
function summary(entries,a,b,today){const rows=Object.entries(entries).filter(([d,r])=>d>=a&&d<=b&&d<=today&&r.minutes>0);return {minutes:rows.reduce((n,[d,r])=>n+r.minutes,0),days:rows.length}}
function font(ctx,size,bold=false){ctx.font=(bold?'700 ':'400 ')+size+'px '+FONT;ctx.textBaseline='top'}
function text(ctx,s,x,y,size,color=colors.ink,bold=false){font(ctx,size,bold);ctx.fillStyle=color;ctx.fillText(String(s),x,y)}
function right(ctx,s,x,y,size,color=colors.ink,bold=false){font(ctx,size,bold);ctx.fillStyle=color;ctx.textAlign='right';ctx.fillText(String(s),x,y);ctx.textAlign='left'}
function wrap(ctx,s,width,size=22,bold=false){font(ctx,size,bold);const out=[];for(const para of String(s).split(/\r?\n/)){let line='';for(const ch of para){if(line&&ctx.measureText(line+ch).width>width){out.push(line);line=ch}else line+=ch}out.push(line)}return out}
function rect(ctx,x,y,w,h,fill,stroke){ctx.fillStyle=fill;ctx.fillRect(x,y,w,h);if(stroke){ctx.strokeStyle=stroke;ctx.lineWidth=1.5;ctx.strokeRect(x+.75,y+.75,w-1.5,h-1.5)}}
function canvas(){const c=document.createElement('canvas');c.width=W;c.height=H;const ctx=c.getContext('2d',{alpha:false});if(!ctx)throw Error('浏览器不支持图片生成');rect(ctx,0,0,W,H,colors.white);return c}
function makeContext(data){const c=data.cycle;const end=c.end||data.today;if(!c.start||end<c.start)throw Error('周期尚未开始');const total=summary(data.entries,c.start,end,data.today);return {...data,end,total,status:c.end?(c.end<=data.today?'已结束':'进行中 · 已设结束日期'):'进行中 · 尚未结束'}}
function header(ctx,d,m,title,sub){
 rect(ctx,0,0,W,9,colors.green);
 text(ctx,'BADMINTON  /  训练日历',54,34,22,colors.green,true);
 text(ctx,title,54,74,52,colors.ink,true);
 right(ctx,duration(d.total.minutes)+'  /  '+d.total.days+' 天',1546,42,34,colors.green,true);
 right(ctx,'周期累计训练',1546,86,19,colors.muted);
 const label=d.cycle.name+'  ·  '+d.cycle.start+' — '+(d.cycle.end||'进行中（截至 '+d.today+'）');
 const lines=wrap(ctx,label,1492,21);
 for(const [i,line] of lines.entries())text(ctx,line,54,141+i*26,21,colors.muted);
 text(ctx,sub,54,204,26,colors.green,true);
}
function footer(ctx,s){rect(ctx,54,1070,1492,1,'#dde6e0');text(ctx,s,54,1084,18,colors.muted);right(ctx,'BADMINTON  /  TRAINING LOG',1546,1084,18,colors.muted)}
function tile(ctx,x,y,w,h,fill,stroke,radius=12){
 ctx.beginPath();ctx.roundRect(x+.75,y+.75,w-1.5,h-1.5,radius);ctx.fillStyle=fill;ctx.fill();
 if(stroke){ctx.strokeStyle=stroke;ctx.lineWidth=1.5;ctx.stroke()}
}
function compactDuration(m){const h=Math.floor(m/60),min=m%60;return h?(h+'h'+(min?' '+min+'min':'')):min+'min'}
function monthPage(d,m){
 const c=canvas(),ctx=c.getContext('2d'),limit=step(next(m),-1),total=summary(d.entries,d.cycle.start>m?d.cycle.start:m,d.end<limit?d.end:limit,d.today);
 header(ctx,d,m,monthName(m),'本月  '+duration(total.minutes)+'  /  '+total.days+' 个训练日');
 const legend=[['训练','#e6f3e9',112],['取消 / 备注','#fff0df',180],['周期外','#eef1ef',112]];
 let lx=1546-legend.reduce((n,[,,w])=>n+w,0);
 for(const [label,color,w] of legend){tile(ctx,lx,210,19,19,color,'#dce5df',4);text(ctx,label,lx+27,208,19,colors.muted);lx+=w}
 const x0=54,y0=281,gap=9,cw=(1492-gap*6)/7,offset=(parse(m).getUTCDay()+6)%7,n=Number(limit.slice(8)),rows=Math.ceil((offset+n)/7),ch=(766-gap*(rows-1))/rows;
 for(let j=0;j<7;j++){font(ctx,22,true);ctx.textAlign='center';ctx.fillStyle=j>=5?'#86978e':colors.muted;ctx.fillText(weekdays[(j+1)%7],x0+j*(cw+gap)+cw/2,248);ctx.textAlign='left'}
 const extras=[];
 for(let i=0;i<rows*7;i++){
  const x=x0+(i%7)*(cw+gap),y=y0+Math.floor(i/7)*(ch+gap),s=step(m,i-offset);
  if(s<m||s>limit)continue;
  const inside=s>=d.cycle.start&&s<=d.end&&s<=d.today,r=inside?d.entries[s]:null,train=r&&r.minutes>0,note=r&&r.note&&r.note.trim(),cancel=note&&!train&&/取消|停训/.test(r.note);
  const fill=!inside?'#eef1ef':train?'#e6f3e9':note?'#fff0df':'#fafcfb';
  const border=!inside?'#e6eae7':train?'#c0dfca':note?'#f0d6b7':'#e1e9e3';
  tile(ctx,x,y,cw,ch,fill,border);
  text(ctx,Number(s.slice(8)),x+14,y+10,26,inside?colors.ink:'#a7b2ab',true);
  if(!inside)continue;
  if(train)text(ctx,compactDuration(r.minutes),x+14,y+43,36,colors.green,true);
  else if(cancel)text(ctx,'取消',x+14,y+45,28,colors.orange,true);
  if(note){
   const top=(train||cancel)?85:43, size=19, lh=23, max=Math.max(1,Math.floor((ch-top-6)/lh));
   const lines=wrap(ctx,r.note,cw-28,size),overflow=lines.length>max;
   const show=overflow?lines.slice(0,Math.max(0,max-1)).concat(['备注见续页']):lines;
   for(let j=0;j<show.length;j++)text(ctx,show[j],x+14,y+top+j*lh,size,train?'#3d6350':colors.orange);
   if(overflow)extras.push({date:s,note:r.note});
  }
 }
 footer(ctx,monthName(m)+(extras.length?'  ·  长备注见续页':''));
 return {canvas:c,extras};
}
function* notePages(d,m,extras){
 let c=null,ctx=null,y=0,num=0;
 const start=()=>{c=canvas();ctx=c.getContext('2d');num++;header(ctx,d,m,monthName(m)+' · 备注续页','完整备注 · 按日期排列');y=258;footer(ctx,monthName(m)+' · 备注续页 '+num)};
 for(const row of extras){
  if(!c)start();
  const lines=wrap(ctx,row.note,1434,23);
  let idx=0;while(idx<lines.length){
   if(y+92>1045){yield c;start()}
   text(ctx,row.date+' '+wd(row.date)+(idx?'（续）':''),62,y,24,colors.green,true);y+=39;
   while(idx<lines.length&&y+31<=1045){text(ctx,lines[idx++],62,y,23);y+=31}
   y+=20;
   if(idx<lines.length){yield c;start()}
  }
 }
 if(c)yield c;
}
function* pages(d,months){for(const m of months){const {canvas:c,extras}=monthPage(d,m);yield c;yield* notePages(d,m,extras)}}
function blob(c,type,quality){return new Promise((resolve,reject)=>c.toBlob(b=>b?resolve(b):reject(Error('图片生成失败')),type,quality))}
function save(b,name){const a=document.createElement('a'),url=URL.createObjectURL(b);a.href=url;a.download=name;document.body.append(a);a.click();a.remove();setTimeout(()=>URL.revokeObjectURL(url),60000)}
// Minimal PDF writer, each landscape A4 page is a high-resolution calendar image.
// Binary lengths and cross-reference offsets are byte-accurate; no network dependencies.
async function pdf(d,months){const encoder=new TextEncoder(),parts=[],offsets=[0];let pos=0,objects=2;const kids=[];
 function append(x){const b=typeof x==='string'?encoder.encode(x):x;parts.push(b);pos+=b.byteLength}
 function begin(n){offsets[n]=pos;append(n+' 0 obj\n')}
 function end(){append('\nendobj\n')}
 function object(n,s){begin(n);append(s);end()}
 append('%PDF-1.4\n%');append(new Uint8Array([226,227,207,211]));append('\n');
 for(const c of pages(d,months)){
  const bytes=new Uint8Array(await (await blob(c,'image/jpeg',.95)).arrayBuffer());
  const page=++objects,img=++objects,content=++objects;kids.push(page+' 0 R');
  object(page,'<< /Type /Page /Parent 2 0 R /MediaBox [0 0 841.89 595.28] /Resources << /XObject << /Im0 '+img+' 0 R >> >> /Contents '+content+' 0 R >>');
  begin(img);append('<< /Type /XObject /Subtype /Image /Width '+W+' /Height '+H+' /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length '+bytes.byteLength+' >>\nstream\n');append(bytes);append('\nendstream');end();
  const commands='q\n841.89 0 0 595.28 0 0 cm\n/Im0 Do\nQ\n';object(content,'<< /Length '+encoder.encode(commands).byteLength+' >>\nstream\n'+commands+'endstream');
  c.width=c.height=1;
 }
 object(1,'<< /Type /Catalog /Pages 2 0 R >>');object(2,'<< /Type /Pages /Count '+kids.length+' /Kids ['+kids.join(' ')+'] >>');
 const xref=pos;append('xref\n0 '+(objects+1)+'\n0000000000 65535 f \n');for(let i=1;i<=objects;i++)append(String(offsets[i]).padStart(10,'0')+' 00000 n \n');append('trailer\n<< /Size '+(objects+1)+' /Root 1 0 R >>\nstartxref\n'+xref+'\n%%EOF\n');
 return new Blob(parts,{type:'application/pdf'});
}
async function png(d,months,name){const limit=4;let group=[],part=0;
 async function flush(){if(!group.length)return;const c=document.createElement('canvas');c.width=W;c.height=group.length*H;const ctx=c.getContext('2d',{alpha:false});if(!ctx)throw Error('图片过长，请使用PDF或单月导出');for(let i=0;i<group.length;i++){ctx.drawImage(group[i],0,i*H);group[i].width=group[i].height=1}const b=await blob(c,'image/png');save(b,name+(part?'_续'+(part+1):'')+'.png');part++;group=[];c.width=c.height=1;}
 for(const c of pages(d,months)){group.push(c);if(group.length===limit)await flush()}
 await flush();
}
async function run(data,kind){if(document.fonts&&document.fonts.ready)await document.fonts.ready;const d=makeContext(data),months=[];for(let m=first(d.cycle.start);m<=first(d.end);m=next(m)){months.push(m);if(months.length>121)throw Error('周期超过十年，请缩短导出范围')};const base=safe(d.cycle.name)+'_'+d.cycle.start+'_'+(d.cycle.end||'进行中');
 if(kind==='month'){if(!months.includes(data.month))throw Error('当前月份不在此周期内，请切换月份');return png(d,[data.month],base+'_'+data.month.slice(0,7))}
 if(kind==='pdf'){const b=await pdf(d,months);save(b,base+'_月历.pdf');return}
 return png(d,months,base+'_月历长图');
}
window.CalendarExport={run};
})();
