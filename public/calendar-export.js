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
// Report layout: one month per row, calendar + training detail, cycle summary on right.
const OW=2000,OH=2828,HEAD=158,MARGIN=32,GAP=18,CAL=858,DETAIL=632,SIDE=410,DX=MARGIN+CAL+GAP,SX=DX+DETAIL+GAP,BG='#f5f5f7';
const A={ink:'#1d1d1f',muted:'#6e6e73',blue:'#176ac7',line:'#e3e5e8',blueFill:'#eaf3ff',red:'#b64045',redFill:'#fce9e9',white:'#fff',off:'#f0f1f3'};
function surface(w,h,fill=BG){const c=document.createElement('canvas');c.width=w;c.height=h;const ctx=c.getContext('2d',{alpha:false});if(!ctx)throw Error('浏览器不支持图片生成');rect(ctx,0,0,w,h,fill);return c}
function actualRows(d,m){const e=step(next(m),-1);return Object.entries(d.entries).filter(([s,r])=>s>=m&&s<=e&&s>=d.cycle.start&&s<=d.end&&s<=d.today&&(r.minutes>0||r.note?.trim())).sort(([a],[b])=>a.localeCompare(b))}
const isCancel=r=>!r.minutes&&/取消|停训/.test(r.note||'');

// Restrained sports illustrations, drawn as vector paths; no external images.
function shuttle(ctx,x,y,scale=1,angle=-0.5,color='#81a9cb',alpha=1){
 ctx.save();ctx.translate(x,y);ctx.rotate(angle);ctx.scale(scale,scale);ctx.globalAlpha=alpha;
 ctx.lineJoin='round';ctx.lineCap='round';ctx.strokeStyle=color;ctx.lineWidth=2.2;ctx.fillStyle='#ffffff';
 ctx.beginPath();ctx.moveTo(-9,14);ctx.lineTo(-27,-35);ctx.quadraticCurveTo(0,-48,27,-35);ctx.lineTo(9,14);ctx.closePath();ctx.fill();ctx.stroke();
 for(let i=-2;i<=2;i++){ctx.beginPath();ctx.moveTo(i*10,-38+(Math.abs(i)*1.2));ctx.lineTo(i*3.1,14);ctx.stroke()}
 ctx.beginPath();ctx.moveTo(-21,-21);ctx.quadraticCurveTo(0,-29,21,-21);ctx.moveTo(-15,-4);ctx.quadraticCurveTo(0,-10,15,-4);ctx.stroke();
 ctx.fillStyle=color;ctx.beginPath();ctx.roundRect(-10,12,20,18,7);ctx.fill();ctx.restore();
}
function court(ctx,x,y,w,h,alpha=.65){
 ctx.save();ctx.translate(x,y);ctx.globalAlpha=alpha;ctx.strokeStyle='#c3d9ed';ctx.lineWidth=2;
 ctx.beginPath();ctx.moveTo(0,h);ctx.lineTo(w*.32,0);ctx.lineTo(w*.82,0);ctx.lineTo(w,h);ctx.closePath();
 ctx.moveTo(w*.14,h*.58);ctx.lineTo(w*.92,h*.58);ctx.moveTo(w*.57,0);ctx.lineTo(w*.5,h);ctx.moveTo(w*.25,h*.25);ctx.lineTo(w*.86,h*.25);ctx.stroke();ctx.restore()
}
function racket(ctx,x,y,scale=1,angle=.45){
 ctx.save();ctx.translate(x,y);ctx.rotate(angle);ctx.scale(scale,scale);
 ctx.strokeStyle='#9bbad5';ctx.lineWidth=2.3;ctx.fillStyle='#edf5fc';
 ctx.beginPath();ctx.ellipse(0,-24,23,30,0,0,Math.PI*2);ctx.fill();ctx.stroke();
 ctx.save();ctx.beginPath();ctx.ellipse(0,-24,21,28,0,0,Math.PI*2);ctx.clip();ctx.lineWidth=.8;ctx.strokeStyle='#bacfe2';
 for(let i=-20;i<=20;i+=7){ctx.beginPath();ctx.moveTo(i,-55);ctx.lineTo(i,6);ctx.stroke()}
 for(let i=-49;i<=4;i+=7){ctx.beginPath();ctx.moveTo(-23,i);ctx.lineTo(23,i);ctx.stroke()}ctx.restore();
 ctx.beginPath();ctx.moveTo(0,6);ctx.lineTo(0,45);ctx.stroke();ctx.fillStyle='#8daec9';ctx.beginPath();ctx.roundRect(-4,35,8,22,3);ctx.fill();ctx.restore()
}
function monthTrend(ctx,d,y,h,months){
 const rows=months.map(m=>({m,total:summary(d.entries,d.cycle.start>m?d.cycle.start:m,d.end<step(next(m),-1)?d.end:step(next(m),-1),d.today).minutes}));
 const show=rows.slice(0,Math.max(0,Math.floor((h-100)/48)));if(!show.length)return;
 const height=82+show.length*48;tile(ctx,SX,y,SIDE,height,A.white,A.line,16);
 text(ctx,'月度训练',SX+22,y+19,27,A.ink,true);
 const max=Math.max(1,...rows.map(r=>r.total));
 for(let i=0;i<show.length;i++){const r=show[i],yy=y+67+i*48; text(ctx,r.m.slice(2,4)+'.'+r.m.slice(5,7),SX+22,yy,19,A.muted);right(ctx,compactDuration(r.total),SX+SIDE-22,yy,19,A.ink,true);
  tile(ctx,SX+102,yy+4,SIDE-202,14,'#edf1f5',null,5);if(r.total)tile(ctx,SX+102,yy+4,Math.max(4,(SIDE-202)*r.total/max),14,'#70a6df',null,5);
 }
}

function overviewHeader(ctx,d,range='',page=''){
 tile(ctx,MARGIN,24,65,65,'#e3eef9',null,16);
 shuttle(ctx,MARGIN+33,53,.74,-.52,'#397cac');
 text(ctx,'羽毛球训练日历',MARGIN+84,23,52,A.ink,true);
 court(ctx,980,18,335,112,.42);racket(ctx,1190,62,.83,.78);shuttle(ctx,1285,65,.72,-.7,'#9bbad5',.8);
 right(ctx,page||range,OW-MARGIN,30,23,A.muted);
 const meta=d.cycle.name+'  ·  '+d.cycle.start+' — '+(d.cycle.end||'进行中');
 const lines=wrap(ctx,meta,OW-2*MARGIN,25);
 text(ctx,lines[0]+(lines.length>1?'…':''),MARGIN,88,25,A.muted);
 right(ctx,compactDuration(d.total.minutes)+'  ·  '+d.total.days+' 个训练日',OW-MARGIN,88,30,A.blue,true);
 rect(ctx,MARGIN,140,OW-2*MARGIN,2,A.line);
}
function sidebar(ctx,d,y,h,legendOnly=false){
 if(legendOnly)return;
 const cancels=Object.entries(d.entries).filter(([s,r])=>s>=d.cycle.start&&s<=d.end&&s<=d.today&&isCancel(r)).length;
 tile(ctx,SX,y,SIDE,Math.min(h-8,362),A.white,A.line,16);
 text(ctx,'周期汇总',SX+22,y+19,30,A.ink,true);
 const vals=[['累计训练',compactDuration(d.total.minutes)],['训练天数',d.total.days+' 天'],['取消训练',cancels+' 次'],['开始日期',d.cycle.start],['结束日期',d.cycle.end||'进行中']];
 vals.forEach(([label,value],i)=>{const yy=y+77+i*53;if(i)rect(ctx,SX+22,yy-10,SIDE-44,1,A.line);text(ctx,label,SX+22,yy,23,A.muted);right(ctx,value,SX+SIDE-22,yy-2,i<3?29:23,i===2?A.red:i<2?A.blue:A.ink,true)});
 const yy=y+376;
 tile(ctx,SX,yy,SIDE,192,A.white,A.line,16);
 text(ctx,'图例',SX+22,yy+17,27,A.ink,true);
 [['训练',A.blueFill,A.blue],['取消 / 备注',A.redFill,A.red],['周期外',A.off,A.muted]].forEach(([label,fill,color],i)=>{tile(ctx,SX+22,yy+61+i*38,25,25,fill,null,6);text(ctx,label,SX+61,yy+60+i*38,22,color)});
}
function sidebarArt(ctx,y,h){
 if(h<168)return;
 // Single understated illustration on the open report background, without a repeated card.
 const mid=y+Math.min(h-88,h*.49);
 ctx.save();ctx.fillStyle='#edf3fa';ctx.beginPath();ctx.moveTo(SX,y+h*.32);
 ctx.bezierCurveTo(SX+SIDE*.38,y+h*.48,SX+SIDE*.64,y+h*.08,SX+SIDE,y+h*.18);
 ctx.lineTo(SX+SIDE,y+h);ctx.lineTo(SX,y+h);ctx.closePath();ctx.fill();ctx.restore();
 court(ctx,SX+29,mid-44,SIDE-58,Math.min(125,h-60),.78);
 racket(ctx,SX+155,mid-4,1.35,-.65);
 shuttle(ctx,SX+273,mid-22,1.05,.52,'#699bc6',.9);
}
function rowHeight(d,m){return Math.max(608,85+actualRows(d,m).length*42+18)}
function drawMonth(ctx,d,m,y,h,extras){
 const limit=step(next(m),-1),offset=(parse(m).getUTCDay()+6)%7,n=Number(limit.slice(8)),weeks=Math.ceil((offset+n)/7);
 const total=summary(d.entries,d.cycle.start>m?d.cycle.start:m,d.end<limit?d.end:limit,d.today);
 const rows=actualRows(d,m);
 // Calendar, same dimensions as detail card. No repeated weekdays or empty-day labels.
 tile(ctx,MARGIN,y,CAL,h-10,A.white,A.line,16);
 text(ctx,monthName(m),MARGIN+22,y+19,34,A.ink,true);
 right(ctx,compactDuration(total.minutes)+'  /  '+total.days+'天',MARGIN+CAL-22,y+25,25,A.blue,true);
 const x=MARGIN+18,gy=y+112,cw=(CAL-36-6*4)/7,ch=76;
 rect(ctx,x,y+74,CAL-36,30,'#f5f5f7');
 for(let j=0;j<7;j++){font(ctx,21,true);ctx.textAlign='center';ctx.fillStyle=A.muted;ctx.fillText(weekdays[(j+1)%7].slice(1),x+j*(cw+4)+cw/2,y+79);ctx.textAlign='left'}
 for(let i=0;i<weeks*7;i++){
  const s=step(m,i-offset);if(s<m||s>limit)continue;
  const bx=x+(i%7)*(cw+4),by=gy+Math.floor(i/7)*(ch+4),inside=s>=d.cycle.start&&s<=d.end&&s<=d.today;
  const r=inside?d.entries[s]:null,train=r&&r.minutes>0,note=r&&r.note?.trim(),cancel=r&&isCancel(r);
  const fill=!inside?A.off:train?A.blueFill:note?A.redFill:'#fafafa';
  tile(ctx,bx,by,cw,ch,fill,train?'#d0e2fb':note?'#f3d4d6':A.line,6);
  text(ctx,Number(s.slice(8)),bx+8,by+7,23,inside?A.ink:'#a6a6ab',true);
  if(train||cancel){const label=train?compactDuration(r.minutes):'取消';let fs=24;font(ctx,fs,true);while(ctx.measureText(label).width>cw-15&&fs>14)font(ctx,--fs,true);right(ctx,label,bx+cw-8,by+40,fs,train?A.blue:A.red,true)}
  else if(note)text(ctx,'备注',bx+8,by+40,19,A.red);
 }
 // All training dates and times, with note text in detail column; long notes retained below.
 tile(ctx,DX,y,DETAIL,h-10,A.white,A.line,16);
 text(ctx,Number(m.slice(5,7))+'月训练明细',DX+20,y+22,29,A.ink,true);
 right(ctx,rows.length+' 条',DX+DETAIL-20,y+26,22,A.muted);
 rect(ctx,DX+20,y+65,DETAIL-40,1,A.line);
 if(!rows.length)text(ctx,'暂无记录',DX+20,y+87,24,A.muted);
 for(let i=0;i<rows.length;i++){
  const [s,r]=rows[i],yy=y+82+i*42,cancel=isCancel(r),train=r.minutes>0,color=cancel?A.red:train?A.blue:A.muted;
  tile(ctx,DX+19,yy+4,9,24,color,null,4);
  text(ctx,Number(s.slice(5,7))+'/'+Number(s.slice(8)),DX+39,yy,24,A.ink,true);
  text(ctx,wd(s),DX+112,yy+4,19,A.muted);
  const label=train?compactDuration(r.minutes):cancel?'取消':'备注';
  right(ctx,label,DX+DETAIL-20,yy,24,color,true);
  if(r.note?.trim()){
   font(ctx,20);const left=DX+180,avail=DETAIL-180-135;
   const lines=wrap(ctx,r.note,avail,20);
   text(ctx,lines[0]+(lines.length>1?'…':''),left,yy+3,20,color);
   if(lines.length>1)extras.push({date:s,note:r.note});
  }
  if(i<rows.length-1)rect(ctx,DX+39,yy+35,DETAIL-59,1,'#eff0f2');
 }
}
function* overviewNotes(extras){
 for(const row of extras){
  let idx=0,lines;
  do{
   const c=surface(OW,Math.min(1200,OH-HEAD)),ctx=c.getContext('2d');
   if(!lines)lines=wrap(ctx,row.note,OW-2*MARGIN-44,25);
   text(ctx,row.date+(idx?'（续）':'')+'  完整备注',MARGIN+22,22,28,A.ink,true);
   let y=72;while(idx<lines.length&&y+35<=c.height-24){text(ctx,lines[idx++],MARGIN+22,y,25,A.ink);y+=35}
   const trimmed=surface(OW,y+24);trimmed.getContext('2d').drawImage(c,0,0);c.width=c.height=1;yield trimmed;
  }while(idx<lines.length)
 }
}
function* overviewBands(d,months){
 const extras=[],head=surface(OW,HEAD);overviewHeader(head.getContext('2d'),d,monthName(months[0])+' — '+monthName(months.at(-1)));yield head;
 for(let i=0;i<months.length;i++){
  const h=rowHeight(d,months[i]),c=surface(OW,h),ctx=c.getContext('2d');
  drawMonth(ctx,d,months[i],0,h,extras);if(i===0)sidebar(ctx,d,0,h);else if(i===1){monthTrend(ctx,d,0,h-12,months);const th=82+Math.min(months.length,Math.max(0,Math.floor((h-112)/48)))*48;if(months.length===2)sidebarArt(ctx,th+18,h-th-18)}else if(i===2)sidebarArt(ctx,0,Math.min(330,h));yield c;
 }
 yield* overviewNotes(extras);yield surface(OW,18);
}
function* pages(d,months){
 let i=0,page=0;
 while(i<months.length){
  const group=[];let used=HEAD;
  while(i<months.length){const h=rowHeight(d,months[i]);if(group.length&&used+h>OH-25)break;group.push([months[i++],h]);used+=h}
  const extras=[],c=surface(OW,OH),ctx=c.getContext('2d');
  overviewHeader(ctx,d,monthName(group[0][0])+' — '+monthName(group.at(-1)[0]),'第 '+(++page)+' 页');
  let y=HEAD;for(let j=0;j<group.length;j++){const [m,h]=group[j];drawMonth(ctx,d,m,y,h,extras);if(!j)sidebar(ctx,d,y,h);else if(j===1){monthTrend(ctx,d,y,h-12,months);const th=82+Math.min(months.length,Math.max(0,Math.floor((h-112)/48)))*48;if(group.length===2)sidebarArt(ctx,y+th+18,h-th-18)}else if(j===2&&page===1)sidebarArt(ctx,y,Math.min(330,h));y+=h}
  yield c;
  for(const band of overviewNotes(extras)){const p=surface(OW,OH);overviewHeader(p.getContext('2d'),d,'完整备注','备注续页');p.getContext('2d').drawImage(band,0,HEAD);band.width=band.height=1;yield p}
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
  object(page,'<< /Type /Page /Parent 2 0 R /MediaBox [0 0 595.28 841.89] /Resources << /XObject << /Im0 '+img+' 0 R >> >> /Contents '+content+' 0 R >>');
  begin(img);append('<< /Type /XObject /Subtype /Image /Width '+c.width+' /Height '+c.height+' /ColorSpace /DeviceRGB /BitsPerComponent 8 /Filter /DCTDecode /Length '+bytes.byteLength+' >>\nstream\n');append(bytes);append('\nendstream');end();
  const commands='q\n595.28 0 0 841.89 0 0 cm\n/Im0 Do\nQ\n';object(content,'<< /Length '+encoder.encode(commands).byteLength+' >>\nstream\n'+commands+'endstream');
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
 if(kind==='month'){if(!months.includes(data.month))throw Error('当前月份不在此周期内，请切换月份');return png(d,[data.month],base+'_'+data.month.slice(0,7))}
 if(kind==='pdf'){const b=await pdf(d,months);save(b,base+'_月历.pdf');return}
 return png(d,months,base+'_月历总览');
}
window.CalendarExport={run};
})();
