"use strict";

/* A chapter has one visible spread. All panes keep their DOM, selections and input state. */
let paneId=0;
function chapters(host, labels, {initial=0, name="切换章节", onChange}={}){
  const nav=node("div",undefined,"page-tabs");
  nav.setAttribute("role","tablist");
  nav.setAttribute("aria-label",name);
  const panes=[],tabs=[];
  function choose(index,focus=false,animate=true){
    if(!tabs[index])return;
    tabs.forEach((tab,i)=>{
      tab.setAttribute("aria-selected",String(i===index));
      tab.tabIndex=i===index?0:-1;
      panes[i].hidden=i!==index;
    });
    if(focus)tabs[index].focus({preventScroll:true});
    if(animate)turnPaper(panes[index]);
    onChange?.(index);
  }
  for(const [i,label] of labels.entries()){
    const pane=node("section",undefined,"leaf-pane");
    const tab=button(label,"page-tab",()=>choose(i));
    pane.id="leaf-"+(++paneId);tab.id="tab-"+paneId;
    pane.setAttribute("role","tabpanel");pane.setAttribute("aria-labelledby",tab.id);
    tab.setAttribute("role","tab");tab.setAttribute("aria-controls",pane.id);
    tab.onkeydown=e=>{
      const target={ArrowLeft:(i+tabs.length-1)%tabs.length,ArrowRight:(i+1)%tabs.length,Home:0,End:tabs.length-1}[e.key];
      if(target!==undefined){e.preventDefault();choose(target,true);}
    };
    tabs.push(tab);panes.push(pane);nav.append(tab);
  }
  host.classList.add("with-tabs");
  host.append(nav,...panes);
  choose(initial>=0&&initial<tabs.length?initial:0,false,false);
  return {panes,nav,choose,tabs};
}
function turnPaper(element,direction=1){
  if(reduceMotion.matches)return;
  element.animate([{opacity:.35,transform:"translateX("+direction*9+"px)"},{opacity:1,transform:"none"}],
    {duration:235,easing:easeOut});
}

/* Measure real row heights, including wrapped labels, at the actual column width.
   Reflow on a viewport, font or sidebar change without losing the reader's place. */
const pageLayouts=new WeakMap();
const layoutObserver=new ResizeObserver(entries=>{
  for(const {target} of entries){
    if(!target.isConnected){layoutObserver.unobserve(target);continue;}
    pageLayouts.get(target)?.();
  }
});
function pages(host,nodes,{empty="暂无记录",label="明细",index=0,remember}={}){
  const book=node("section",undefined,"page-book");
  const items=node("div",undefined,"page-items");
  const foot=node("div",undefined,"page-nav");
  const back=button("← 上页","paper-prev",()=>show(current-1));
  const forward=button("下页 →","paper-next",()=>show(current+1));
  const count=node("span");
  const jump=node("select");jump.setAttribute("aria-label",label+"页码");
  jump.onchange=()=>show(Number(jump.value));
  count.setAttribute("role","status");
  foot.append(count,back,jump,forward);book.append(items,foot);
  host.append(book);
  let rows=[],groups=[],current=0,anchor=index;
  function show(n,animate=true){
    if(!groups[n])return;
    const was=current;current=n;
    const [lo,hi]=groups[n];
    if(animate)anchor=lo;
    rows.forEach((row,i)=>row.hidden=i<lo||i>=hi);
    back.disabled=n===0;forward.disabled=n===groups.length-1;
    jump.value=String(n);count.textContent=(lo+1)+(lo+1===hi?"":"–"+hi)+" / "+rows.length+" 项";
    foot.hidden=groups.length<=1;
    remember?.(anchor);
    if(animate)turnPaper(items,n>was?1:-1);
  }
  function layout(){
    if(!book.isConnected||!book.clientHeight||!book.clientWidth||!rows.length)return;
    foot.hidden=false;
    const room=items.clientHeight;
    rows.forEach(r=>r.hidden=false);
    // 动画会缩放可视矩形。按排版后的实际高度分组，避免弹窗展开后末行压住翻页栏。
    const heights=rows.map(r=>Math.ceil(Math.max(r.offsetHeight,parseFloat(getComputedStyle(r).height)||0)));
    groups=[];
    let lo=0,used=0;
    for(let i=0;i<heights.length;i++){
      if(i>lo&&used+heights[i]>room-1){
        groups.push([lo,i]);lo=i;used=0;
      }
      used+=heights[i];
    }
    groups.push([lo,rows.length]);
    if(heights.reduce((a,b)=>a+b,0)<=book.clientHeight-1)groups=[[0,rows.length]];
    if(jump.options.length!==groups.length){
      jump.replaceChildren(...groups.map((_,i)=>new Option((i+1)+" / "+groups.length,i)));
    }
    anchor=Math.max(0,Math.min(anchor,rows.length-1));
    show(groups.findIndex(([start,end])=>start<=anchor&&end>anchor),false);
  }
  function set(next,position=0){
    rows=next;anchor=position;items.replaceChildren(...rows);
    foot.hidden=true;
    if(!rows.length)items.append(node("p",empty,"empty-text"));
    else layout();
  }
  // 图片原文加载完再测一次实际高度，避免小屏末行碰到翻页控件。
  items.addEventListener("load",e=>{if(e.target.tagName==="IMG")layout()},true);
  set(nodes,index);
  pageLayouts.set(book,layout);
  layoutObserver.observe(book);
  return {book,items,set,layout};
}
document.fonts.ready.then(()=>document.querySelectorAll(".page-book").forEach(b=>pageLayouts.get(b)?.()));

/* Keep a single modal, including a return path for evidence opened from a comparison. */
const dialogHistory=[];
function popPaper(){
  const frame=dialogHistory.pop();
  if(!frame){el("modal").close();return;}
  el("modalBody").replaceChildren(...frame.children);
  el("modalBody").className=frame.kind;paperRoute(frame.kind);
  el("modal").className=frame.width;
  el("dialogBack").hidden=!dialogHistory.length;
  el("modalBody").querySelectorAll(".page-book").forEach(b=>{
    layoutObserver.observe(b);
    pageLayouts.get(b)?.();
  });
  frame.focus?.focus({preventScroll:true});
}
function paper(title,kind="note-paper",wide=false){
  const dialog=el("modal"), body=el("modalBody");
  if(dialog.open){
    dialogHistory.push({children:[...body.childNodes],kind:body.className,width:dialog.className,focus:document.activeElement});
  }else dialogHistory.length=0;
  el("dialogBack").hidden=!dialogHistory.length;
  const h=node("h2",title);h.id="modalTitle";
  body.className=kind;body.replaceChildren(h);paperRoute(kind);
  dialog.className=wide?"wide":"";
  if(!dialog.open)dialog.showModal();
  else el("dialogBack").focus({preventScroll:true});
  return body;
}
function records(title,rows,description=""){
  const body=paper(title,"record-paper",true);
  if(description)body.append(node("p",description,"viewnote"));
  pages(body,rows,{label:title});
  return body;
}
function notePaper(title,text){
  const body=paper(title,"record-paper",true);
  const segments=[];
  for(const line of String(text).split("\n")){
    let part="";
    for(const c of line){
      part+=c;
      if(part.length>=72){segments.push(node("div",part,"paragraph"));part="";}
    }
    if(part)segments.push(node("div",part,"paragraph"));
  }
  pages(body,segments,{label:title});
}
function openModal(html,wide=false){
  const body=paper("", "form-paper",wide);
  body.innerHTML=html;
  body.querySelector("h2").id="modalTitle";
}
function compactText(text,limit=60){
  return text.length<=limit?text:text.slice(0,limit-1)+"…";
}
function toast(message){
  const area=el("notice");
  area.textContent=message;area.hidden=false;
  clearTimeout(toast.timer);
  toast.timer=setTimeout(()=>area.hidden=true,3500);
}

/* Match a unique original row and the requested column before highlighting an amount.
   Resizing or switching the reading scale never sends the PDF again. */
// 同一浏览器最多同时渲染两张原页。已发出的请求需等服务释放名额，失效结果丢弃。
function pageForm(r,page){
  const data=new FormData();
  if(r.publicFull)data.append("publicDigest",r.fingerprint);
  else data.append("file",r.sourceFile);
  data.append("page",page);
  return data;
}
const originalSlots=[Promise.resolve(),Promise.resolve()];
let originalCursor=0;
// Coordinates travel with the image so proxy header filtering cannot hide the highlight.
async function unpackPage(resp){
  if(!resp.ok||!resp.headers.get("Content-Type")?.startsWith("application/octet-stream"))return resp;
  const packet=new Uint8Array(await resp.arrayBuffer());
  const n=packet.indexOf(10);
  if(n<1||n>256||packet.length<n+13)throw Error("原页数据不完整，请重试。");
  const mark=JSON.parse(new TextDecoder().decode(packet.subarray(0,n)));
  const valid=Array.isArray(mark)&&mark.length===4&&mark.every(v=>Number.isFinite(v)&&v>=0&&v<=1)
    &&mark[0]<mark[2]&&mark[1]<mark[3];
  return new Response(packet.subarray(n+1),{headers:{"Content-Type":"image/webp",
    "X-Amount-Box":JSON.stringify(valid?mark:null)}});
}
function loadOriginal(form,signal){
  form.set("previewFormat","box-webp-v1");
  const n=originalCursor++%originalSlots.length;
  const run=originalSlots[n].then(async()=>{
    for(let attempt=0;attempt<4;attempt++){
      signal.throwIfAborted();
      const resp=await fetch("./api/page",{method:"POST",body:form});
      if(resp.status!==429||attempt===3)return unpackPage(resp);
      await new Promise(done=>setTimeout(done,250*(attempt+1)));
    }
  });
  originalSlots[n]=run.catch(()=>{});
  return run;
}
function filePage(report,number,item=null){
  const body=paper("年报原文","file-paper",true);
  const strip=node("div",undefined,"source-strip"), name=node("span",report.name);
  name.title=report.name;
  const open=node("a","PDF 原件 ↗","paperlink");open.target="_blank";open.rel="noopener";
  const area=node("div",undefined,"reading-window");
  const holder=node("div",undefined,"reading-page");
  const mark=node("i",undefined,"reading-mark"),pic=node("img");
  const status=node("div",undefined,"reading-status");status.setAttribute("role","status");
  const hint=node("div",undefined,"reading-hint");
  const controls=node("div",undefined,"read-nav"),input=node("input");
  const previous=button("← 上页","textbtn",()=>loadPage(current-1));
  const next=button("下页 →","textbtn",()=>loadPage(current+1));
  input.type="number";input.min="1";input.max=report.pages;input.setAttribute("aria-label","跳到 PDF 页码");
  const jump=node("form");jump.append(input,node("span"," / "+report.pages));
  jump.onsubmit=e=>{e.preventDefault();if(input.reportValidity())loadPage(Number(input.value));};
  input.onchange=()=>{if(input.checkValidity()&&input.value)loadPage(Number(input.value));};
  const scope=button("放大","textbtn",()=>{scale=scale==="whole"?"section":"whole";layout();});
  const segment=button("换一段","textbtn",()=>{part=(part+1)%nParts;scale="section";layout();});
  const nav=node("div",undefined,"zoom-controls");nav.append(scope,segment);
  controls.append(previous,jump,next,nav);
  strip.append(name,open);holder.append(pic,mark);area.append(holder,status);
  body.append(strip,hint,area,controls);
  let current=0,serial=0,imageURL="",scale="whole",box=null,part=0,nParts=1;
  let controller=null;
  function layout(){
    if(!pic.naturalWidth||!area.clientWidth||!area.clientHeight||holder.hidden)return;
    const w=area.clientWidth,h=area.clientHeight;
    const ratio=pic.naturalHeight/pic.naturalWidth;
    const fitWidth=Math.min(h/ratio,w);
    const detail=scale==="detail"&&box;
    const width=scale==="whole"?fitWidth:detail?Math.max(w*1.18,Math.min(1550,w*2.35,.86*w/(box[2]-box[0]))):Math.max(fitWidth,w*1.09);
    const horizontal=detail?Math.min(0,Math.max(w-width,w/2-(box[0]+box[2])*.5*width)):(w-width)/2;
    const height=width*ratio;
    nParts=Math.max(1,Math.ceil(height/h*1.08));
    part=Math.min(part,nParts-1);
    const center=(scale==="match"||detail)&&box?(box[1]+box[3])*0.5:0;
    const shift=scale==="match"||detail?Math.max(0,Math.min(height-h,center*height-h/2)):nParts===1?0:part*(height-h)/(nParts-1);
    holder.style.width=width+"px";holder.style.height=height+"px";
    holder.style.transform="translate("+horizontal+"px,"+(height<=h?(h-height)/2:-shift)+"px)";
    segment.hidden=scale!=="section"||nParts<=1;
    segment.textContent="下一段 "+(part+1)+"/"+nParts;
    scope.textContent=scale==="whole"?"分段放大":"整页";
    mark.hidden=!box;
    const spot=hint.querySelector(".reading-target");
    if(spot){
      spot.dataset.zoom=detail?"detail":"row";
      spot.setAttribute("aria-pressed",String(!!detail));
    }
    if(box)Object.assign(mark.style,{left:box[0]*100+"%",width:(box[2]-box[0])*100+"%",top:box[1]*100+"%",height:(box[3]-box[1])*100+"%"});
  }
  async function loadPage(n){
    if(!Number.isInteger(n)||n<1||n>report.pages||(current===n&&pic.naturalWidth&&!holder.hidden))return;
    const turn=++serial;
    current=n;part=0;box=null;scale="whole";
    input.value=n;previous.disabled=n===1;next.disabled=n===report.pages;
    scope.disabled=true;segment.hidden=true;holder.hidden=true;hint.hidden=true;
    const focus=n===number&&item;
    status.hidden=false;status.textContent="正在读取第 "+n+" 页…";status.classList.add("busy");
    open.href=report.url+"#page="+n+"&view=Fit";
    pic.alt="原件第 "+n+" 页";
    const data=pageForm(report,n);
    if(focus?.heading)data.append("heading",focus.heading);
    else if(focus&&/^-?\d{1,24}(?:\.\d{1,8})?$/.test(focus.value)){
      data.append("value",focus.value);
      if(focus.excerpt&&!focus.amountOnly)data.append("excerpt",focus.excerpt);
      if(focus.compareColumn && focus.excerpt && !focus.matrix)data.append("side","comparison");
    }
    controller?.abort();controller=new AbortController();
    try{
      const res=await loadOriginal(data,controller.signal);
      if(!res.ok)throw Error((await res.json().catch(()=>({}))).error||"请打开 PDF 原件查看。");
      const blob=await res.blob();
      if(turn!==serial||!body.contains(pic))return;
      box=JSON.parse(res.headers.get("X-Amount-Box")||"null");
      if(focus?.matrix){
        // 表题及列坐标来自解析进程。只用同一张原页上计算出的框，不接收草稿中的坐标。
        const m=focus.matrix;
        const mark=focus.heading?m.titleBox:focus.compareColumn?m.priorBox:m.nowBox;
        box=Array.isArray(mark)&&mark.length===4&&mark.every(x=>Number.isFinite(x)&&x>=0&&x<=1)&&mark[0]<mark[2]&&mark[1]<mark[3]?mark:null;
      }
      if(imageURL)URL.revokeObjectURL(imageURL);
      pic.src=imageURL=URL.createObjectURL(blob);
      await pic.decode();
      if(turn!==serial)return;
      hint.hidden=!focus;
      if(focus){
        const textLabel=(focus.heading&&focus.matrix?focus.matrix.title:focus.heading)||
          (focus.matrix||focus.periodLabel?focus.scope+(focus.compareColumn?"比较期":"本期")+" · ":"")+focus.label+"　"+(focus.matrix?sourceDigits(focus.value):cash(focus.value))+" "+focus.unit;
        const label=box?button(textLabel+" ⌖","reading-target",()=>{
          scale=scale==="detail"?"match":"detail";layout();mark.animate?.([{opacity:.15},{opacity:1}],{duration:reduceMotion.matches?0:430});
        }):node("strong",textLabel);
        if(box){
          label.title=focus.heading?"切换表头放大与整行":"切换金额放大与整行";
          label.setAttribute("aria-label",label.title+"，"+textLabel);
        }
        const note=node("span",focus.amountOnly?(box?"本页只有一处金额相同，请核对科目和表名。":"金额重复或位置不明，请查看表名。"):box?(focus.heading?"已定位表头，请核对期间和单位。":focus.compareColumn?"已标出上年金额，点击可放大。":"已标出本年金额，点击可放大。"):"请核对原页，位置未能唯一确认。");
        const text=button("原文摘录 ↗","textbtn",()=>notePaper(focus.section+" · 第 "+n+" 页",focus.excerpt));
        if(focus.heading||focus.amountOnly)hint.replaceChildren(label,note);
        else if(focus.headerPage&&/^(合并|母公司|公司)/.test(focus.section)){
          const title=button("表头 "+focus.headerPage+" 页 ↗","textbtn read-heading",()=>filePage(report,focus.headerPage,{heading:focus.section,matrix:focus.matrix}));
          hint.replaceChildren(label,title,text);
        }else hint.replaceChildren(label,note,text);
      }
      holder.hidden=false;status.hidden=true;scope.disabled=false;
      scale=box?(focus?.heading?"detail":"match"):"whole";layout();reveal(holder,0,3);
    }catch(e){
      if(turn!==serial||e.name==="AbortError")return;
      status.classList.remove("busy");
      status.replaceChildren(node("span",e.message+"　"),button("重新读取","textbtn",()=>loadPage(n)));
    }
  }
  const observer=new ResizeObserver(layout);
  observer.observe(area);
  el("modal").addEventListener("close",()=>{
    serial++;controller?.abort();observer.disconnect();if(imageURL)URL.revokeObjectURL(imageURL);
  },{once:true});
  loadPage(Number(number));
}
