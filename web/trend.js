"use strict";
const trendFiles=[];
const units={"元":1,"千元":1000,"万元":10000,"百万元":1e6,"亿元":1e8};
const metrics=["货币资金","期末现金及现金等价物余额","应收账款","存货"];
let metric=metrics[0], activeYear=null, uploading=false;
const fmt=n=>n.toLocaleString("zh-CN",{maximumFractionDigits:5});
function flagAt(a,i){
  if(i<3)return false;
  const w=a.slice(i-3,i+1);
  if(w.some((x,j)=>j&&x.year!==w[j-1].year+1)||w.some(x=>x.v<=0))return false;
  const pre=w.slice(0,3).map(x=>x.v);
  return Math.max(...pre)/Math.min(...pre)<=1.1000000001 && w[3].v/w[2].v>=1.30-1e-10;
}
let trendTab=0, trendReturn="", timelineData=null, versionIndex=1, trendAnchor=0;
let trendErrors=[],trendMessage="";
el("trendBack").onclick=()=>{
  const back=trendReturn;trendReturn="";
  if(back==="revision"){switchView("revision");return;}
  if(back==="home"){home();return;}
  if(canGuide())goStep();else openDesk();
};
el("trendAdd").onclick=()=>{el("trendFiles").value="";el("trendFiles").click();};
el("trendFiles").onchange=e=>loadTrendFiles(e.target.files);
async function loadTrendFiles(files){
  if(uploading||!files.length)return;
  uploading=true;trendTab=0;activeYear=null;trendAnchor=0;trendErrors=[];trendMessage="";
  el("trendAdd").disabled=true;renderTrend();
  for(const [index,f] of Array.from(files).entries()){
    try{
      const r=await readReport(f,el("trendProgress"),"第 "+(index+1)+" / "+files.length+" 份 · "+f.name);
      if(trendFiles.some(x=>x.fingerprint===r.fingerprint)){
        trendErrors.push(f.name+"　已添加同一份 PDF，跳过重复文件。");continue;
      }
      trendFiles.push({...makeReport(f,r),confirmed:false});
    }catch(err){trendErrors.push(f.name+"　"+err.message);}
  }
  uploading=false;el("trendAdd").disabled=false;el("trendProgress").replaceChildren();renderTrend();
}
function addReport(r){
  if(!trendFiles.some(x=>x.fingerprint===r.fingerprint)){
    trendFiles.push({...r,url:r.sourceFile.publicSF?"./reports/sf":URL.createObjectURL(r.sourceFile),confirmed:false});
  }
  trendTab=0;trendAnchor=0;activeYear=null;
  if(view==="trend")renderTrend();
}
function reportSetup(body,choose){
  const intro=node("div",undefined,"trend-setup");
  const desc=node("p","逐份确认公司和年份。请用人民币列报的合并报表。","viewnote");
  const count=trendFiles.filter(r=>r.confirmed).length;
  if(trendFiles.length){
    const draw=button("下一步 · 看 "+count+" 年趋势 →","textbtn",()=>choose(1));
    draw.disabled=!count;
    intro.append(desc,draw);
  }else{
    intro.append(node("h2","读同一家公司的连续年报"),desc);
    intro.classList.add("empty-setup");
  }
  body.append(intro);
  const alerts=node("div",undefined,"trend-alerts");
  if(trendErrors.length)alerts.append(button(trendErrors.length+" 份未添加，查看原因 ↗","textbtn",()=>records("未添加的文件",trendErrors.map(t=>node("p",compactText(t,146),"paragraph")))));
  const msg=node("p",trendMessage,"error");msg.setAttribute("role","status");alerts.append(msg);body.append(alerts);
  const entries=[];
  for(const r of reports.filter(r=>r?.sourceFile&&!trendFiles.some(x=>x.fingerprint===r.fingerprint))){
    const buttonRow=button("添加已打开的 "+compactText(r.name,34)+" →","textbtn adopt-report",()=>addReport(r));
    buttonRow.title=r.name;entries.push(buttonRow);
  }
  for(const r of trendFiles){
    const row=node("div",undefined,"trend-source");
    const original=button(compactText(r.name,38)+" ↗","textbtn",()=>filePage(r,1));original.title=r.name;
    row.append(original);
    const issuer=node("input");issuer.placeholder="公司全称";issuer.value=r.issuer||"";issuer.setAttribute("aria-label","公司全称");issuer.disabled=r.confirmed;issuer.maxLength=100;
    const year=node("input");year.type="number";year.placeholder="年度";year.setAttribute("aria-label","报告年度");year.value=r.year||"";year.disabled=r.confirmed;
    issuer.oninput=()=>r.issuer=issuer.value.trim();year.oninput=()=>r.year=year.value;
    const ok=button(r.confirmed?"修改":"确认公司和年份","textbtn",()=>{
      if(!r.confirmed&&(!r.issuer?.trim()||!/^(?:20|19)\d{2}$/.test(r.year))){
        msg.textContent="请先填写公司全称和四位报告年度。";return;
      }
      r.confirmed=!r.confirmed;activeYear=null;trendMessage="";renderTrend();
    });
    row.append(issuer,year,ok,button("移除","textbtn",()=>{
      trendFiles.splice(trendFiles.indexOf(r),1);URL.revokeObjectURL(r.url);activeYear=null;renderTrend();
    }));
    entries.push(row);
  }
  const pager=pages(body,entries,{label:"年度年报",empty:"可批量选取文件。缺失年度在图中断开，四个连续年度可检查突增。",index:trendAnchor,remember:i=>trendAnchor=i});
  if(!entries.length){
    pager.book.classList.add("no-years");
    const publicYears=button("查看观典防务 2021—2025 年 →","textbtn",()=>choose(2));
    pager.items.append(publicYears);
  }
}
function picker(action){
  const select=node("select");select.setAttribute("aria-label","趋势指标");
  for(const m of metrics)select.add(new Option(m,m));
  select.value=metric;select.onchange=()=>{metric=select.value;activeYear=null;action();};
  return select;
}
function reportPlot(body,choose){
  const bar=node("div",undefined,"trend-toolbar");
  const ready=trendFiles.filter(r=>r.confirmed);
  const title=node("h2",ready.length?compactText(ready[0].issuer,22):"请确认公司和年份");
  title.title=ready[0]?.issuer||"";
  bar.append(title,picker(()=>{body.replaceChildren();reportPlot(body,choose);}));body.append(bar);
  function stop(text){
    body.append(node("p",text,"trend-explain"),button("核对公司和年份 →","textbtn",()=>choose(0)));
  }
  if(!ready.length){stop("请先添加同一家公司的年报，再确认合并口径和年度。");return;}
  if(new Set(ready.map(r=>r.issuer)).size>1||new Set(ready.map(r=>Number(r.year))).size!==ready.length){
    stop("存在不同公司或同年多个版本。每个年度只保留一家公司的一个版本。");return;
  }
  const points=[],missing=[];
  for(const r of ready){
    const x=uniqueGroupItem(r,metric);
    if(!x){missing.push(r.year);continue;}
    points.push({year:Number(r.year),v:Number(x.value)*units[x.unit]/1e8,r,x});
  }
  points.sort((a,b)=>a.year-b.year);
  if(missing.length)body.append(button(missing.length+" 个年度缺少可比金额 ↗","textbtn gap-years",()=>notePaper("未参与比较的年度",missing.join("、")+" 年无法确认合并报表中的“"+metric+"”。请查看报表名称和单位。")));
  if(!points.length){stop("没有可画的年份。可更换指标或回到原件核实。");return;}
  plot(body,points);
}
function renderTrend(){
  const host=el("trendContent");host.replaceChildren();
  updateFolioLinks();
  if(uploading)return;
  let mounted=false;
  const tabs=chapters(host,["年报管理","历年变化","观典防务 · 历年披露"],{initial:trendTab,name:"多年趋势",onChange:i=>{if(mounted)build(i);}});
  const {panes,choose}=tabs;
  function build(index){
    if(index!==trendTab)activeYear=null;
    trendTab=index;updateFolioLinks();
    const body=panes[index];
    if(body.children.length)return;
    if(index===0)reportSetup(body,choose);
    else if(index===1)reportPlot(body,choose);
    else if(index===2)showVersions(body);
  }
  mounted=true;build(trendTab);
}

async function showVersions(body){
  if(!timelineData){
    const task=taskProgress(body,"核对五年的合并报表",["核对文件版本","读取历年金额","对照上年金额"]);
    try{
      task.update(1,"正在复核四份年报的本期与比较期金额。");
      timelineData=await api("timeline");
      if(!body.isConnected)return;
      task.finish("已核对两份年报都列出的年份。");
    }catch(err){task.fail(err.message);body.append(button("重试","textbtn",()=>showVersions(body)));return;}
  }
  function paint(){
    body.replaceChildren();
    const info=timelineData[metric],changed=Number(info.adjustment)!==0;
    const bar=node("div",undefined,"trend-toolbar");
    const title=node("h2",changed?"观典防务 · 版本对比":"观典防务 · 两版相同");
    bar.append(title,picker(()=>{activeYear=2022;paint();}));
    const dial=node("div",undefined,"revision-rail"),pair=node("div",undefined,"flow-switch");
    const summary=node("div",undefined,"revision-summary");
    const area=node("section",undefined,"time-plot");
    const percentages=[info.original,info.rows[1]].map(x=>(Number(x.growth)>0?"+":"")+x.growth+"%");
    const headline=node("strong");
    const note=button("数据从哪来 ↗","textbtn",()=>records("五年金额从哪一列来？",
      [info.basis,info.rows[0],info.original,info.rows[1],info.rows[2],info.rows[3],info.overlap,info.rows[4]].map(row=>{
        const div=node("div",undefined,"flow-test");
        div.append(node("b",row.year+" 年 · "+cash(row.value)+" 元"),node("p",documents[row.doc].join(" · ")+" · "+(row.field==="value"?"本期列":"上年列")),
          button("第 "+row.page+" 页 ↗","textbtn",()=>viewPoint(row,metric)));
        return div;
      }),"各年都用集团合并金额。两版的 2021 年基数相同。2023 年取自 2024 年报的上年列，2024 年与次年上年列相同。"));
    summary.append(headline,note);
    dial.append(pair,summary);
    body.append(bar,dial,area);
    function draw(v){
      versionIndex=v;
      [...pair.children].forEach((b,i)=>b.setAttribute("aria-pressed",String(i===v)));
      headline.textContent="2022 年同比 "+percentages[v];
      headline.classList.toggle("fall",Number([info.original,info.rows[1]][v].growth)<0);
      const chosen=(v?info.rows:[info.basis,info.original]).map(x=>({...x,v:Number(x.value)/1e8}));
      area.replaceChildren();
      activeYear=2022;
      plot(area,chosen,{version:true,reference:info});
    }
    ["2022 原版","更正版"].forEach((label,i)=>pair.append(button(label,"",()=>draw(i))));
    draw(versionIndex);
  }
  paint();
}

/* Both versions of a balance stay visible, with the selected cell marked in context. */
function viewPoint(row,key){
  const group=timelineData[key];
  const proof=paper(row.year+" 年 · "+key,"trace-paper",true);
  const points=[group.basis,group.original,...group.rows,group.overlap].filter(x=>x.year===row.year);
  const tag={original:"2022 原版",corrected:"2022 更正版",fy24:"2024 年报",fy25:"2025 年报"};
  const caption=points.length===1?(row.field==="comparison"?"取自下一年年报的上年列。":"取自当年年报的本期列。"):
    (row.year===2024?"两份年报中，同一年的金额相同。":
      points[0].value===points[1].value?"两版数额相同。":"两版相差 "+cash(Math.abs(Number(group.adjustment)))+" 元。");
  const title=node("p",caption,"trace-caption");
  proof.append(title);
  const strip=node("section",undefined,"trace-strip");
  proof.append(strip);
  for(const point of points){
    const figure=node("figure");
    const focus=point.doc===row.doc,side=point.field==="value"?"本期列":"上年列";
    const header=node("figcaption");
    const name=tag[point.doc];
    const img=node("img");
    figure.dataset.focus=String(focus);
    figure.dataset.doc=point.doc;
    const label=node("strong",name+" · "+side);
    const amount=node("span",cash(point.value)+" 元");
    const full=button("整页 "+point.page+" ↗","textbtn",()=>page(point,name+" · 第 "+point.page+" 页",true));
    header.append(label,amount,full);
    img.alt=name+" 第 "+point.page+" 页，"+key+"，"+side+" "+cash(point.value)+" 元";
    const source="./series/"+point.doc+"/"+point.year+"/"+encodeURIComponent(key);
    img.onerror=()=>img.replaceWith(node("p","无法准确标记位置，请打开整页核对。","viewnote"));
    img.src=source;
    figure.append(header,img);
    strip.append(figure);
  }
}

/* Use the same axes for both versions. Never join the old 2022 balance to the later comparative column. */
function plot(body,a,{version=false,reference=null}={}){
  const graph=node("div",undefined,"trend-graph");
  const detail=node("div",undefined,"trend-detail");detail.setAttribute("role","status");
  const foot=node("div",undefined,"trend-caption");
  const standards=button("怎样算突增 ↗","textbtn",()=>notePaper("突增标记的条件",
    "本页仅在以下条件均满足时标记突增。四个连续年度都须为正数，前三年最高值相对最低值的波动不超过 10%，且第四年同比增长至少 30%。\n缺年时折线断开。出现标记后应核对受限资金披露和资金来源，标记本身不能证明存在错报。"));
  foot.append(node("span",version?(versionIndex?"观典防务 · 实线为更正后金额，2023 年金额来自次年年报。":"原版止于 2022 年，后续年份需切至更正版。"):"缺少数据的年份会断开，点右侧查看突增条件"));
  if(!version)foot.append(standards);
  body.append(graph,detail,foot);
  const baseline=version?[...reference.rows,reference.original].map(x=>({...x,v:Number(x.value)/1e8})):a;
  const years=baseline.map(x=>x.year),first=Math.min(...years),last=Math.max(...years);
  const max=Math.max(...baseline.map(x=>x.v),0),min=Math.min(...baseline.map(x=>x.v),0);
  const raw=(max-min||1)/4, factor=10**Math.floor(Math.log10(raw));
  const step=[1,1.5,2,2.5,3,4,5,6,8,10].find(n=>n*factor>=raw)*factor;
  const high=Math.ceil(max/step)*step||step,low=Math.floor(min/step)*step;
  const ns="http://www.w3.org/2000/svg";
  const svg=document.createElementNS(ns,"svg");
  svg.setAttribute("aria-label","历年合并金额折线图，单位为亿元");graph.append(svg);
  let picked=a.find(x=>x.year===activeYear)||a.at(-1);
  function shape(tag,attrs,label){
    const el=document.createElementNS(ns,tag);
    for(const [k,v] of Object.entries(attrs))el.setAttribute(k,v);
    if(label!==undefined)el.textContent=label;svg.append(el);return el;
  }
  const valueLabel=n=>Math.abs(n)>1e6||(n&&Math.abs(n)<.0001)?n.toExponential(1):fmt(Number(n.toPrecision(4)));
  let previousSpace="",pickPoint=()=>{};
  function paint(){
    const W=graph.clientWidth,H=graph.clientHeight;
    const key=W+"/"+H;
    if(!W||!H||key===previousSpace)return;
    previousSpace=key;
    const L=Math.min(W*.26,Math.max(35,...[high,low,step].map(n=>valueLabel(n).length*8+15)));
    const R=25,T=H<160?22:32,B=27;
    const xx=y=>last===first?(W+L-R)*.5:L+(W-L-R)*(y-first)/(last-first);
    const yy=v=>T+(H-T-B)*(high-v)/(high-low);
    svg.setAttribute("viewBox","0 0 "+W+" "+H);
    svg.replaceChildren();
    shape("text",{x:L-6,y:13,"text-anchor":"end",fill:"#666e60"},"亿元");
    const ticks=Math.round((high-low)/step),skip=H<160?2:1;
    for(let i=0;i<=ticks;i++){
      const val=low+step*i,y=yy(val);
      if(i%skip!==0&&H<160)continue;
      shape("line",{x1:L,y1:y,x2:W-R,y2:y,stroke:Math.abs(val)<1e-10?"#9f9b8f":"#dad9cf","stroke-dasharray":i===0?"none":"3 4"});
      shape("text",{x:L-8,y:y+4,"text-anchor":"end",fill:"#5c6058"},valueLabel(val));
    }
    const guide=shape("line",{x1:0,x2:0,y1:T,y2:H-B,class:"trend-guide"});
    const ring=shape("circle",{cx:0,cy:0,r:11,class:"trend-ring"});
    if(version&&Number(reference.adjustment)!==0){
      const ghost=versionIndex?reference.original:reference.rows[1];
      const gx=xx(2022),gy=yy(Number(ghost.value)/1e8);
      shape("line",{x1:xx(2021),y1:yy(a[0].v),x2:gx,y2:gy,stroke:"#ad785e","stroke-width":1.5,"stroke-dasharray":"5 4"});
      const dot=shape("circle",{cx:gx,cy:gy,r:4,fill:"#fffaf1",stroke:"#aa6046","stroke-width":1.5});
      dot.setAttribute("aria-hidden","true");
      if(H>158&&Math.abs(gy-yy(a[1].v))>22)shape("text",{x:gx+10,y:Math.max(15,gy-4),fill:"#95513b",class:"revision-ghost"},versionIndex?"原版":"更正版");
    }
    let displayed=null;
    function inspect(x,i,force=false){
      if(displayed===x&&!force)return;
      displayed=picked=x;activeYear=x.year;
      guide.style.transform="translateX("+xx(x.year)+"px)";
      ring.style.transform="translate("+xx(x.year)+"px,"+yy(x.v)+"px)";
      ring.style.stroke=flagAt(a,i)?"#a63725":"#38604a";
      for(const dot of svg.querySelectorAll("[data-year]"))dot.setAttribute("stroke-width",Number(dot.dataset.year)===x.year?4:1.6);
      for(const hit of svg.querySelectorAll("[data-index]"))hit.setAttribute("aria-pressed",String(Number(hit.dataset.index)===i));
      const prev=a[i-1],annual=prev&&prev.year===x.year-1&&prev.v>0;
      const yoy=annual?((x.v/prev.v-1)*100).toFixed(1):null;
      const text=version?cash(x.value)+" 元":fmt(x.v)+" 亿元";
      const title=node("div",undefined,"year-result");
      title.append(node("strong",x.year+" 年　"+text));
      if(annual)title.append(node("span","同比 "+(Number(yoy)>0?"+":"")+(x.growth||yoy)+"%"));
      else title.append(node("span","无法与上年比较"));
      if(x.r)title.append(button("第 "+x.x.page+" 页 ↗","textbtn",()=>filePage(x.r,x.x.page,x.x)));
      if(version){
        const pv=({original:"原版",corrected:"更正版",fy24:"2024 年报",fy25:"2025 年报"})[x.doc];
        title.append(button(pv+" · 第 "+x.page+" 页 ↗","textbtn",()=>viewPoint(x,metric)));
      }
      detail.replaceChildren(title);
      if(!version&&flagAt(a,i)){
        detail.append(node("p","前三年波动不超过 10%，本年增长至少 30%。请核对经营和融资现金流、受限资金披露。","alertnote"));
      }
      if(version&&x.year===2022){
        const gap=Number(reference.adjustment);
        detail.append(node("p",gap?"更正后比原版"+(gap<0?"减少":"增加")+cash(Math.abs(gap))+" 元。两版的上年基数相同。":"两版金额与同比完全相同。","version-insight"));
      }
      if(!force)reveal(detail,0,3);
    }
    pickPoint=inspect;
    const stride=Math.max(1,Math.ceil((last-first)*44/(W-L-R)));
    const yearLabels=version?[...new Set(years)]:a.map(x=>x.year);
    for(const yr of yearLabels)if((yr-first)%stride===0&&last-yr>=stride||yr===last){
      shape("text",{x:xx(yr),y:H-7,"text-anchor":"middle",fill:yr>a.at(-1).year?"#9c9a90":"#454941"},yr);
    }
    for(const [i,x] of a.entries()){
      const px=xx(x.year),py=yy(x.v),flag=flagAt(a,i),color=flag?"#a63725":"#2c5544";
      const delay=510/Math.max(1,a.length-1);
      if(i&&a[i-1].year===x.year-1){
        const line=shape("line",{x1:xx(a[i-1].year),y1:yy(a[i-1].v),x2:px,y2:py,stroke:"#2c5544","stroke-width":2.6,pathLength:1,class:"trend-segment"});
        line.style.animationDuration=delay+"ms";line.style.animationDelay=(i-1)*delay+"ms";
      }
      if(flag){
        const pulse=shape("circle",{cx:px,cy:py,r:12,class:"trend-pulse"});
        pulse.style.animationDelay=i*delay+"ms";
        const label=shape("text",{x:px-4,y:Math.max(15,py-17),"text-anchor":"end",fill:color,class:"trend-flag"},"突增 +"+((x.v/a[i-1].v-1)*100).toFixed(1)+"%");
        label.style.animationDelay=i*delay+"ms";
      }
      const dot=shape("circle",{cx:px,cy:py,r:5,fill:"#fffcf3",stroke:color,"data-year":x.year});
      dot.style.animationDelay=i*delay+"ms";
    }
    for(const [i,x] of a.entries()){
      const hit=shape("circle",{cx:xx(x.year),cy:yy(x.v),r:18,fill:"transparent",tabindex:0,role:"button","data-index":i,"aria-label":x.year+"年 "+fmt(x.v)+"亿元"});
      hit.onclick=()=>inspect(x,i);hit.onfocus=()=>inspect(x,i);
      hit.onkeydown=e=>{
        if(e.key==="Enter"||e.key===" "){e.preventDefault();inspect(x,i);}
        if(e.key==="ArrowRight"||e.key==="ArrowLeft"){
          e.preventDefault();
          const k=(i+(e.key==="ArrowRight"?1:-1)+a.length)%a.length;
          svg.querySelector('[data-index="'+k+'"]').focus({preventScroll:true});
        }
      };
    }
    svg.onpointermove=event=>{
      if(event.pointerType!=="mouse")return;
      const matrix=svg.getScreenCTM();if(!matrix)return;
      const cursor=new DOMPoint(event.clientX,event.clientY).matrixTransform(matrix.inverse());
      if(cursor.x<L-16||cursor.x>W-R+16||cursor.y<T-16||cursor.y>H-B+16)return;
      const nearest=a.reduce((best,x)=>Math.abs(xx(x.year)-cursor.x)<Math.abs(xx(best.year)-cursor.x)?x:best);
      if(Math.abs(xx(nearest.year)-cursor.x)<Math.max(21,(W-L-R)/Math.max(1,last-first)*.55))inspect(nearest,a.indexOf(nearest));
    };
    inspect(picked,a.indexOf(picked),true);
  }
  const watcher=new ResizeObserver(()=>{if(!graph.isConnected)watcher.disconnect();else paint();});
  watcher.observe(graph);paint();
}
