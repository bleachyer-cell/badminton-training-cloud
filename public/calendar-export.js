/* Monthly calendar report: offline rendering from authenticated cloud snapshot. */
(function(){
'use strict';
const W=1600,H=1132, FONT='"Microsoft YaHei","PingFang SC","Noto Sans CJK SC",sans-serif';
const colors={ink:'#172b46',muted:'#63758c',green:'#2766ca',light:'#e8efff',line:'#dce5f2',outside:'#f0f3f7',orange:'#a43d51',warm:'#fce5e8',white:'#ffffff'};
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
function footer(ctx,s){rect(ctx,54,1070,1492,1,'#dce5f2');text(ctx,s,54,1084,18,colors.muted);right(ctx,'BADMINTON  /  TRAINING LOG',1546,1084,18,colors.muted)}
function tile(ctx,x,y,w,h,fill,stroke,radius=12){
 ctx.beginPath();ctx.roundRect(x+.75,y+.75,w-1.5,h-1.5,radius);ctx.fillStyle=fill;ctx.fill();
 if(stroke){ctx.strokeStyle=stroke;ctx.lineWidth=1.5;ctx.stroke()}
}
function compactDuration(m){const h=Math.floor(m/60),min=m%60;return h?(h+'h'+(min?' '+min+'min':'')):min+'min'}
function monthPage(d,m){
 const c=canvas(),ctx=c.getContext('2d'),limit=step(next(m),-1),total=summary(d.entries,d.cycle.start>m?d.cycle.start:m,d.end<limit?d.end:limit,d.today);
 header(ctx,d,m,monthName(m),'本月  '+duration(total.minutes)+'  /  '+total.days+' 个训练日');
 const legend=[['训练','#e2f3d8',112],['取消 / 备注','#fce5e8',180],['周期外','#eef2f7',112]];
 let lx=1546-legend.reduce((n,[,,w])=>n+w,0);
 for(const [label,color,w] of legend){tile(ctx,lx,210,19,19,color,'#d7e2f0',4);text(ctx,label,lx+27,208,19,colors.muted);lx+=w}
 const x0=54,y0=281,gap=9,cw=(1492-gap*6)/7,offset=(parse(m).getUTCDay()+6)%7,n=Number(limit.slice(8)),rows=Math.ceil((offset+n)/7),ch=(766-gap*(rows-1))/rows;
 for(let j=0;j<7;j++){font(ctx,22,true);ctx.textAlign='center';ctx.fillStyle=j>=5?'#7c8da4':colors.muted;ctx.fillText(weekdays[(j+1)%7],x0+j*(cw+gap)+cw/2,248);ctx.textAlign='left'}
 const extras=[];
 for(let i=0;i<rows*7;i++){
  const x=x0+(i%7)*(cw+gap),y=y0+Math.floor(i/7)*(ch+gap),s=step(m,i-offset);
  if(s<m||s>limit)continue;
  const inside=s>=d.cycle.start&&s<=d.end&&s<=d.today,r=inside?d.entries[s]:null,train=r&&r.minutes>0,note=r&&r.note&&r.note.trim(),cancel=note&&!train&&/取消|停训/.test(r.note);
  const fill=!inside?'#eef2f7':train?'#e2f3d8':note?'#fce5e8':'#f8fafd';
  const border=!inside?'#e4e9f1':train?'#cfe6c5':note?'#efd0d5':'#e2e8f1';
  tile(ctx,x,y,cw,ch,fill,border);
  text(ctx,Number(s.slice(8)),x+14,y+10,26,inside?colors.ink:'#a1acbc',true);
  if(!inside)continue;
  if(train)text(ctx,compactDuration(r.minutes),x+14,y+43,36,colors.green,true);
  else if(cancel)text(ctx,'取消',x+14,y+45,28,colors.orange,true);
  if(note){
   const top=(train||cancel)?85:43, size=19, lh=23, max=Math.max(1,Math.floor((ch-top-6)/lh));
   const lines=wrap(ctx,r.note,cw-28,size),overflow=lines.length>max;
   const show=overflow?lines.slice(0,Math.max(0,max-1)).concat(['备注见续页']):lines;
   for(let j=0;j<show.length;j++)text(ctx,show[j],x+14,y+top+j*lh,size,train?'#316344':colors.orange);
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
// Compact two-column overview; identical month cards regardless of cycle length.
const OW=2400,OH=1698,HEAD=182,RH=735,MARGIN=36,GAP=22,CARD=(OW-2*MARGIN-GAP)/2,BG='#f5f7fc';
function surface(w,h,fill=BG){const c=document.createElement('canvas');c.width=w;c.height=h;const ctx=c.getContext('2d',{alpha:false});if(!ctx)throw Error('浏览器不支持图片生成');rect(ctx,0,0,w,h,fill);return c}
function overviewHeader(ctx,d,range='',page=''){
 tile(ctx,36,20,OW-72,82,'#e3edff',null,18);
 text(ctx,'羽毛球训练日历',58,36,46,colors.ink,true);
 right(ctx,range,OW-58,37,25,colors.muted,true);
 if(page)right(ctx,page,OW-58,68,19,colors.muted);
 const cancels=Object.entries(d.entries).filter(([s,r])=>s>=d.cycle.start&&s<=d.end&&s<=d.today&&!r.minutes&&/取消|停训/.test(r.note||'')).length;
 const meta=d.cycle.name+'  ·  '+d.cycle.start+' — '+(d.cycle.end||'进行中');
 tile(ctx,36,110,OW-72,58,'#ffffff','#dce5f2',13);
 let mx=58;const metaw=1110;const metaLines=wrap(ctx,meta,metaw,22);
 text(ctx,metaLines[0]+(metaLines.length>1?'…':''),mx,129,22,colors.muted);
 const stats=[['累计',compactDuration(d.total.minutes)],['训练日',d.total.days+'天'],['取消',cancels+'次']];
 let x=1220;
 for(const [label,value] of stats){text(ctx,label,x,132,21,colors.muted);font(ctx,21);const w=ctx.measureText(label).width;text(ctx,value,x+w+13,123,30,colors.ink,true);font(ctx,30,true);x+=w+13+ctx.measureText(value).width+50;}
}
function overviewMonth(ctx,d,m,x,y,extras){
 const w=CARD,h=RH-10,limit=step(next(m),-1),offset=(parse(m).getUTCDay()+6)%7,n=Number(limit.slice(8));
 tile(ctx,x,y,w,h,'#ffffff','#d9e4f2',20);
 tile(ctx,x+15,y+15,w-30,58,'#e3edff',null,12);
 text(ctx,monthName(m),x+35,y+26,33,colors.green,true);
 const total=summary(d.entries,d.cycle.start>m?d.cycle.start:m,d.end<limit?d.end:limit,d.today);
 right(ctx,compactDuration(total.minutes)+'  /  '+total.days+'天',x+w-35,y+31,24,colors.green,true);
 const pad=18,space=5,cw=(w-2*pad-space*6)/7,gridY=y+108,ch=97;
 for(let j=0;j<7;j++){font(ctx,21,true);ctx.fillStyle=j>=5?'#6e819a':colors.muted;ctx.textAlign='center';ctx.fillText(weekdays[(j+1)%7],x+pad+j*(cw+space)+cw/2,y+85);ctx.textAlign='left'}
 for(let i=0;i<42;i++){
  const s=step(m,i-offset);if(s<m||s>limit)continue;
  const bx=x+pad+(i%7)*(cw+space),by=gridY+Math.floor(i/7)*(ch+space),inside=s>=d.cycle.start&&s<=d.end&&s<=d.today;
  const r=inside?d.entries[s]:null,train=r&&r.minutes>0,note=r&&r.note&&r.note.trim(),cancel=note&&!train&&/取消|停训/.test(r.note);
  const fill=!inside?'#eef2f7':train?'#e2f3d8':note?'#fce5e8':'#f8fafd';
  const stroke=!inside?'#e4e9f1':train?'#cfe6c5':note?'#efd0d5':'#e2e8f1';
  tile(ctx,bx,by,cw,ch,fill,stroke,8);
  text(ctx,Number(s.slice(8)),bx+9,by+8,24,inside?colors.ink:'#a1acbc',true);
  if(!inside)continue;
  if(train||cancel){
   const label=train?compactDuration(r.minutes):'取消';
   let fs=25;font(ctx,fs,true);while(ctx.measureText(label).width>cw-48&&fs>15)font(ctx,--fs,true);
   right(ctx,label,bx+cw-9,by+9,fs,train?'#28623e':colors.orange,true);
  }
  if(note){
   const lines=wrap(ctx,r.note,cw-18,17),overflow=lines.length>2;
   const show=overflow?[lines[0],'备注见下方']:lines;
   show.forEach((line,j)=>text(ctx,line,bx+9,by+41+j*20,17,train?'#316344':colors.orange));
   if(overflow)extras.push({date:s,note:r.note});
  }
 }
}
function* overviewRows(d,months,extras){
 for(let i=0;i<months.length;i+=2){const c=surface(OW,RH),ctx=c.getContext('2d');overviewMonth(ctx,d,months[i],MARGIN,0,extras);if(months[i+1])overviewMonth(ctx,d,months[i+1],MARGIN+CARD+GAP,0,extras);yield c}
}
function* overviewNotes(extras){
 if(!extras.length)return;
 // Full notes follow the calendars, retaining original text and date.
 const maxH=RH, startY=62, lineH=31;
 let c=surface(OW,maxH),ctx=c.getContext('2d'),y=startY;
 const title=()=>text(ctx,'完整备注',MARGIN,13,29,colors.green,true);title();
 for(const row of extras){
  const lines=wrap(ctx,row.note,OW-2*MARGIN-34,24);let idx=0;
  while(idx<lines.length){
   if(y+79>maxH-22){yield c;c=surface(OW,maxH);ctx=c.getContext('2d');title();y=startY}
   text(ctx,row.date+(idx?'（续）':''),MARGIN+15,y,25,colors.green,true);y+=37;
   while(idx<lines.length&&y+lineH<=maxH-22){text(ctx,lines[idx++],MARGIN+15,y,24,colors.ink);y+=lineH}
   y+=15;
   if(idx<lines.length){yield c;c=surface(OW,maxH);ctx=c.getContext('2d');title();y=startY}
  }
 }
 const trimmed=surface(OW,Math.min(maxH,y+16));trimmed.getContext('2d').drawImage(c,0,0);c.width=c.height=1;yield trimmed;
}
function overviewLegend(ctx,y){let x=42;for(const [label,color,w] of [['训练','#e2f3d8',146],['取消 / 备注','#fce5e8',212],['周期外','#eef2f7',150]]){tile(ctx,x,y+9,22,22,color,'#dce5f2',5);text(ctx,label,x+30,y+8,21,colors.muted);x+=w}right(ctx,'BADMINTON  /  TRAINING LOG',OW-42,y+8,20,colors.muted)}
function* overviewBands(d,months){
 const extras=[],headerCanvas=surface(OW,HEAD);
 overviewHeader(headerCanvas.getContext('2d'),d,monthName(months[0])+' — '+monthName(months[months.length-1]));
 yield headerCanvas;
 yield* overviewRows(d,months,extras);
 yield* overviewNotes(extras);
 const foot=surface(OW,48);overviewLegend(foot.getContext('2d'),0);yield foot;
}
function* pages(d,months){
 const count=Math.ceil(months.length/4);
 for(let i=0;i<months.length;i+=4){
  const group=months.slice(i,i+4),extras=[],c=surface(OW,OH),ctx=c.getContext('2d');
  overviewHeader(ctx,d,monthName(group[0])+' — '+monthName(group[group.length-1]),'第 '+(i/4+1)+' / '+count+' 组');
  for(let j=0;j<group.length;j++)overviewMonth(ctx,d,group[j],MARGIN+(j%2)*(CARD+GAP),HEAD+Math.floor(j/2)*RH,extras);
  overviewLegend(ctx,OH-42);yield c;
  for(const band of overviewNotes(extras)){
   const notePage=surface(OW,OH),nc=notePage.getContext('2d');overviewHeader(nc,d,'备注续页');nc.drawImage(band,0,HEAD);band.width=band.height=1;yield notePage;
  }
 }
}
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
  begin(img);append('<< /Type /XObject /Subtype /Image /Width '+c.width+' /Height '+c.height+' /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length '+bytes.byteLength+' >>\nstream\n');append(bytes);append('\nendstream');end();
  const commands='q\n841.89 0 0 595.28 0 0 cm\n/Im0 Do\nQ\n';object(content,'<< /Length '+encoder.encode(commands).byteLength+' >>\nstream\n'+commands+'endstream');
  c.width=c.height=1;
 }
 object(1,'<< /Type /Catalog /Pages 2 0 R >>');object(2,'<< /Type /Pages /Count '+kids.length+' /Kids ['+kids.join(' ')+'] >>');
 const xref=pos;append('xref\n0 '+(objects+1)+'\n0000000000 65535 f \n');for(let i=1;i<=objects;i++)append(String(offsets[i]).padStart(10,'0')+' 00000 n \n');append('trailer\n<< /Size '+(objects+1)+' /Root 1 0 R >>\nstartxref\n'+xref+'\n%%EOF\n');
 return new Blob(parts,{type:'application/pdf'});
}
// A single PNG for the entire cycle. For tall reports, stream raster bands into
// one standards-compliant PNG rather than allocating an enormous mobile canvas.
const crcTable=Uint32Array.from({length:256},(_,i)=>{let c=i;for(let j=0;j<8;j++)c=(c&1)?(0xedb88320^(c>>>1)):(c>>>1);return c>>>0});
function chunk(type,data){const b=new Uint8Array(data.length+12),v=new DataView(b.buffer);v.setUint32(0,data.length);for(let i=0;i<4;i++)b[i+4]=type.charCodeAt(i);b.set(data,8);let crc=0xffffffff;for(let i=4;i<data.length+8;i++)crc=crcTable[(crc^b[i])&255]^(crc>>>8);v.setUint32(data.length+8,(crc^0xffffffff)>>>0);return b}
async function singlePng(bands,width,name){
 // Stream one continuous zlib image with PNG scanline filters. Works on current mobile browsers.
 if(typeof CompressionStream==='function'){
  const compressor=new CompressionStream('deflate'),writer=compressor.writable.getWriter(),reader=compressor.readable.getReader(),parts=[];let height=0;
  const reading=(async()=>{for(;;){const {value,done}=await reader.read();if(done)break;if(value.length)parts.push(chunk('IDAT',value))}})();
  // Attach a rejection handler immediately so errors do not become unhandled.
  reading.catch(()=>{});
  try{
   for(const c of bands){
    if(c.width!==width)throw Error('图片宽度不一致');
    const rgba=c.getContext('2d').getImageData(0,0,width,c.height).data;
    // RGB + Sub filter: very compact on flat-color calendars.
    const stride=width*3+1,raw=new Uint8Array(stride*c.height);
    for(let y=0;y<c.height;y++){
     let a=y*width*4,b=y*stride;raw[b++]=1;let pr=0,pg=0,pb=0;
     for(let x=0;x<width;x++,a+=4){const r=rgba[a],g=rgba[a+1],bl=rgba[a+2];raw[b++]=r-pr;raw[b++]=g-pg;raw[b++]=bl-pb;pr=r;pg=g;pb=bl}
    }
    height+=c.height;c.width=c.height=1;await writer.write(raw);
   }
   await writer.close();await reading;
  }catch(e){try{await writer.abort(e)}catch{};try{await reading}catch{};throw e}
  const ihdr=new Uint8Array(13),v=new DataView(ihdr.buffer);v.setUint32(0,width);v.setUint32(4,height);ihdr[8]=8;ihdr[9]=2;
  save(new Blob([new Uint8Array([137,80,78,71,13,10,26,10]),chunk('IHDR',ihdr),...parts,chunk('IEND',new Uint8Array())],{type:'image/png'}),name+'.png');return;
 }
 // Older browsers: use a single ordinary canvas if its dimensions are safe.
 const list=[];let height=0;
 for(const c of bands){height+=c.height;if(height>8192||width*height>14000000)throw Error('当前浏览器不支持超长图片，请使用新版浏览器或PDF');list.push(c)}
 const full=surface(width,height),ctx=full.getContext('2d');let y=0;
 for(const c of list){ctx.drawImage(c,0,y);y+=c.height;c.width=c.height=1}
 save(await blob(full,'image/png'),name+'.png');full.width=full.height=1;
}
function* singleMonthBands(d,m){const {canvas:c,extras}=monthPage(d,m);yield c;yield* notePages(d,m,extras)}
async function png(d,months,name,single=false){return single?singlePng(singleMonthBands(d,months[0]),W,name):singlePng(overviewBands(d,months),OW,name)}
async function run(data,kind){if(document.fonts&&document.fonts.ready)await document.fonts.ready;const d=makeContext(data),months=[];for(let m=first(d.cycle.start);m<=first(d.end);m=next(m)){months.push(m);if(months.length>121)throw Error('周期超过十年，请缩短导出范围')};const base=safe(d.cycle.name)+'_'+d.cycle.start+'_'+(d.cycle.end||'进行中');
 if(kind==='month'){if(!months.includes(data.month))throw Error('当前月份不在此周期内，请切换月份');return png(d,[data.month],base+'_'+data.month.slice(0,7),true)}
 if(kind==='pdf'){const b=await pdf(d,months);save(b,base+'_月历.pdf');return}
 return png(d,months,base+'_月历总览');
}
window.CalendarExport={run};
})();
