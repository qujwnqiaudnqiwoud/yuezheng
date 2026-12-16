"use strict";
const el = id => document.getElementById(id);
const providers = {
  deepseek:["DeepSeek","api.deepseek.com","例如 deepseek-flash"],
  openai:["OpenAI","api.openai.com","填入账户可用的模型 ID"],
  "qwen-cn":["通义千问 · 北京","dashscope.aliyuncs.com","qwen-plus"],
  "qwen-intl":["通义千问 · 新加坡","dashscope-intl.aliyuncs.com","qwen-plus"],
  openrouter:["OpenRouter","openrouter.ai","发布方/模型名称"]
};
el("dialogBack").onclick=popPaper;
el("close").onclick=()=>el("modal").close();el("modal").addEventListener("click",e=>{if(e.target===el("modal") && (e.clientX<el("modal").getBoundingClientRect().left || e.clientX>el("modal").getBoundingClientRect().right || e.clientY<el("modal").getBoundingClientRect().top || e.clientY>el("modal").getBoundingClientRect().bottom))el("modal").close();});
el("modal").addEventListener("cancel",e=>{if(dialogHistory.length){e.preventDefault();popPaper();}});
el("modal").addEventListener("close",async()=>{
  const modal=el("modal");
  await Promise.allSettled(modal.getAnimations().map(animation=>animation.finished));
  if(!modal.open){dialogHistory.length=0;el("modalBody").replaceChildren();}
});
function settings(){
  openModal('<h2>连接你的模型</h2><p>基础分析无需密钥。使用外部模型时，服务商可能收费。</p><form id="settingsForm"><label class="field">服务商<select id="provider">'+Object.entries(providers).map(([id,item])=>'<option value="'+id+'">'+item[0]+'</option>').join("")+'</select></label><label class="field">模型 ID<input id="model" required maxlength="180" spellcheck="false" autocomplete="off"></label><label class="field">API Key<input id="key" type="password" required minlength="4" maxlength="2048" autocomplete="off" spellcheck="false"></label><p class="modalnote" id="privacy"></p><p class="modalnote">刷新后需重填密钥。点击启用不会发送数据，点“生成建议”后才会调用模型。</p><div class="formactions"><button class="primary" type="submit">本次启用模型</button><button type="button" class="textbtn" id="clear">清除密钥，继续基础分析</button></div></form>');
  const select=el("provider"), model=el("model"), key=el("key");
  function showProvider(){const p=providers[select.value];model.placeholder=p[2];el("privacy").textContent="密钥经本应用服务端转发至 "+p[1]+"。仅在主动发送时调用，建议使用限额密钥。";}
  if(connection){select.value=connection.provider;model.value=connection.model;key.value=connection.key;}
  showProvider();select.onchange=()=>{model.value="";key.value="";showProvider();};
  el("settingsForm").onsubmit=e=>{e.preventDefault();const name=model.value.trim(), token=key.value.trim();if(!/^[A-Za-z0-9_./:@-]{1,180}$/.test(name)){model.setCustomValidity("请输入有效模型 ID");model.reportValidity();return;}connection={provider:select.value,model:name,key:token};key.value="";el("modal").close();render();};
  model.oninput=()=>model.setCustomValidity("");el("clear").onclick=()=>{key.value="";connection=null;el("modal").close();render();};
}
el("api").onclick=settings;

const views = {study:"资金解读",funds:"资金复核",reliability:"报表可靠性",safety:"资金安全性",risk:"风险线索",trend:"多年趋势"};
const documents = {
  original:["2022 年年度报告","原版 · 2023.04.26"],
  corrected:["2022 年年度报告","更正版 · 2024.07.03"],
  notice:["前期会计差错更正公告","公告 · 2024.07.03"],
  fy24:["观典防务 2024 年报","7 月版 · 2025.07.15"],
  fy25:["观典防务 2025 年报","年报 · 2026.04.29"],
  sample25:["贵州茅台 2025 年报","年报 · 2026.04.17"],
  sample:["贵州茅台 2024 年报","年报 · 2025.04.03"]
};
const mobile = matchMedia("(max-width:1000px), (max-height:540px)");
let userMode=false;
let connection=null, view="funds", cover=true, drawer=false;
let pendingView="funds";
const blankDraft=()=>({message:"",contact:"",request_id:crypto.randomUUID?.() || Array.from(crypto.getRandomValues(new Uint8Array(16)),b=>b.toString(16).padStart(2,"0")).join("")});
let draft=null, sending=false;
function node(tag, text, cls){
  const item=document.createElement(tag);
  if(text!==undefined)item.textContent=text;
  if(cls)item.className=cls;
  return item;
}
function button(text,cls,action){
  const item=node("button",text,cls);
  item.type="button";
  item.onclick=action;
  return item;
}
const reduceMotion=matchMedia("(prefers-reduced-motion: reduce)");
const easeOut="cubic-bezier(.2,.75,.22,1)";
function reveal(element,delay=0,offset=10){
  if(reduceMotion.matches||!element)return;
  element.animate([
    {opacity:0,translate:"0 "+offset+"px"},
    {opacity:1,translate:"0 0"}
  ],{duration:360,delay,easing:easeOut,fill:"backwards"});
}
function enterView(){
  const target=document.querySelector("#main > section:not([hidden])");
  if(!target||reduceMotion.matches)return;
  const parts=target.querySelectorAll(":scope > :is(.deskbar,.eyeline,h1), :scope > .casehero > *, :scope > .workgrid > *, :scope > :is(#fileBody,#details,#trendContent,.actions)");
  parts.forEach((part,i)=>reveal(part,Math.min(i,3)*44));
}
function taskProgress(host,title,labels){
  const box=node("section",undefined,"task-progress");
  const heading=node("strong",title),caption=node("span",undefined,"task-caption");
  const header=node("div",undefined,"task-heading");
  header.append(heading,caption);
  const steps=node("ol"),detail=node("p"),track=node("div",undefined,"task-track");
  const fill=node("i");
  track.append(fill);
  track.setAttribute("aria-hidden","true");
  const rows=labels.map((label,i)=>{
    const row=node("li");
    const mark=node("span",undefined,"step-mark");
    mark.setAttribute("aria-hidden","true");
    row.style.setProperty("--order",i);
    row.append(mark,node("span",label));
    return row;
  });
  steps.append(...rows);
  detail.setAttribute("role","status");
  box.append(header,track,steps,detail);
  host.replaceChildren(box);
  reveal(box,0,6);
  const states={done:"完成",pending:"待处理",active:"进行中",error:"遇到问题",warn:"待核查"};
  let current=-1;
  function update(index,message,status="active"){
    if(index!==current||status!==box.dataset.status){
      current=index;
      box.dataset.status=status;
      caption.textContent=status==="active"?(index+1)+" / "+labels.length:states[status];
      rows.forEach((row,i)=>{
        const phase=i<index?"done":i>index?"pending":status;
        if(row.dataset.status===phase)return;
        row.dataset.status=phase;
        row.setAttribute("aria-label",labels[i]+"，"+states[phase]);
        row.firstChild.textContent=phase==="done"?"✓":phase==="warn"||phase==="error"?"!":String(i+1);
      });
      const completed=status==="done"||status==="warn"?labels.length:index;
      fill.style.transform="scaleX("+completed/labels.length+")";
      reveal(detail,0,4);
    }
    detail.textContent=message;
  }
  update(0,labels[0]+"…");
  return {
    update,
    pages(done,total){
      caption.textContent=done+" / "+total+" 页";
      fill.style.transform="scaleX("+((current+done/total)/labels.length)+")";
    },
    fail(message){update(current,message,"error");},
    finish(message,warn=false){update(labels.length-1,message,warn?"warn":"done");}
  };
}
// A byte-identical public annual report can be read without sending 34 MB again.
async function knownReport(file) {
  if(file.publicSF)return true;
  if(file.size!==34155294 || !globalThis.crypto?.subtle)return false;
  try {
    const digest=await crypto.subtle.digest("SHA-256",await file.arrayBuffer());
    const hex=Array.from(new Uint8Array(digest),b=>b.toString(16).padStart(2,"0")).join("");
    return hex==="e17ec642bafcdade70524523a6fdda031d75accf57c034d96a3595933645025d";
  } catch {return false;}
}
async function readReport(file,host,title,pace=false){
  const task=taskProgress(host,title,["接收文件","打开 PDF","逐页识别","汇总金额","整理复核依据"]);
  // 只安排真实进度事件的展示时间，读取流和报错不排队。批量上传不逐份等待。
  const start=performance.now(), timers=[];
  const remaining=ms=>pace?Math.max(0,start+ms-performance.now()):0;
  let stage=0;
  function show(ms,index,message,event){
    stage=index;
    const paint=()=>{
      task.update(index,message);
      if(event)task.pages(event.pages,event.total);
    };
    const delay=remaining(ms);
    if(delay)timers.push(setTimeout(paint,delay));
    else paint();
  }
  try{
    const data=new FormData();
    const known=await knownReport(file);
    if(known){
      data.append("publicId","sf");
      task.update(0,file.publicSF?"正在读取公开年报全文。":"已核实与公开年报完全一致，无需重复上传。");
    } else data.append("file",file);
    const response=await fetch("./api/upload",{method:"POST",headers:{Accept:"application/x-ndjson"},body:data});
    if(!response.ok)throw Error((await response.json().catch(()=>({}))).error||"上传失败，请重试。");
    const reader=response.body.pipeThrough(new TextDecoderStream()).getReader();
    let buffer="";
    try{
      while(true){
        const {done,value}=await reader.read();if(done)break;
        buffer+=value;
        let end;
        while((end=buffer.indexOf("\n"))>=0){
          const event=JSON.parse(buffer.slice(0,end));buffer=buffer.slice(end+1);
          if(event.error)throw Error(event.error);
          if(event.stage==="open")show(360,1,"文件已接收，正在读取 PDF 结构。");
          if(event.stage==="scan"){
            show(780+700*event.pages/event.total,2,"已检查 "+event.pages+" / "+event.total+" 页，正在定位报表与金额。",event);
          }
          if(event.stage==="index")show(1540,3,"正在汇总金额、单位和原文页码。");
          if(event.stage==="peers")show(1930,4,"正在检查报表范围、现金流和可用的对比资料。");
          if(event.result){
            const r=event.result;
            if(!Array.isArray(r.items)||!Number.isInteger(r.pages))throw Error("解析结果不完整，请重新上传。");
            const wait=remaining(2320);
            if(wait)await new Promise(resolve=>setTimeout(resolve,wait));
            task.finish("已检查 "+r.pages+" 页。"+(r.items.length?"已识别 "+r.items.length+" 项报表数据。":r.limitations.at(-1)),!r.items.length);
            if(pace)await new Promise(resolve=>setTimeout(resolve,350));
            return r;
          }
        }
      }
    }finally{await reader.cancel().catch(()=>{});}
    throw Error("连接提前结束，请重新上传。");
  }catch(error){
    task.update(stage,error.message,"error");
    throw error;
  }finally{timers.forEach(clearTimeout);}
}

async function api(path, payload){
  const options={cache:"no-store",credentials:"same-origin"};
  if(payload!==undefined){
    options.method="POST";
    options.headers={"Content-Type":"application/json"};
    options.body=JSON.stringify(payload);
  }
  const r=await fetch("./api/"+path,options);
  const data=await r.json().catch(()=>({}));
  if(!r.ok)throw Object.assign(Error(data.error || "服务暂时不可用，请重试。"),{stopped:data.stopped});
  return data;
}
function report(error){
  el("error").hidden=!error;
  el("error").onclick=()=>report(null);
  el("error").textContent=error?.message || "";
}
function cash(value){
  const [integer, cents="00"]=String(value).replaceAll(",","").split(".");
  return integer.replace(/\B(?=(\d{3})+(?!\d))/g,",").replace("-","−")+"."+cents.padEnd(2,"0");
}
function openDesk(){
  if(!reports[0]&&!parsing){home();return;}
  userMode=true;cover=false;switchView("funds");
}
function home(){previousReport="";revPane=0;userMode=false;cover=true;pendingView="funds";switchView("funds");}
function openSection(id){
  if(id==="trend"){
    trendReturn=cover?"home":"";
    if(userMode&&reports[activeReport])addReport(reports[activeReport]);
    switchView(id);return;
  }
  if(!reports[0]&&!parsing){
    if(mobile.matches&&drawer)setDrawer(false);
    if(id==="funds")pick(0);else directory(id);
    return;
  }
  userMode=true;cover=false;switchView(id);
}
function switchView(next){
  if(parsing && next!=="funds")return;
  el("notice").hidden=true;
  if(next!=="summary"&&reports[0] && !cover)userMode=true;
  const previous=document.querySelector(".sidelink[aria-current]");
  const before=previous?.getBoundingClientRect();
  view=next;
  if(drawer)setDrawer(false);
  report(null);
  render();
  const selected=document.querySelector(".sidelink[aria-current]");
  if(!mobile.matches&&drawer&&before&&selected&&previous!==selected&&!reduceMotion.matches){
    const marker=node("i",undefined,"nav-marker");
    selected.append(marker);
    const dy=before.top-selected.getBoundingClientRect().top;
    const travel=marker.animate([{translate:"0 "+dy+"px"},{translate:"0 0"}],{duration:330,easing:easeOut});
    travel.onfinish=()=>marker.remove();
  }
  enterView();

}
function setDrawer(open){
  drawer=open;
  el("sidebar").inert=!open;
  el("sidebar").setAttribute("aria-hidden",String(!open));
  el("sidebar").hidden=false;
  document.querySelector(".layout").classList.toggle("drawer-closed",!open);
  el("shade").hidden=false;
  el("shade").inert=!(mobile.matches&&open);
  el("menu").setAttribute("aria-expanded",String(open));
  const overlay=mobile.matches&&open;
  el("main").inert=overlay;
  document.querySelector("header").inert=overlay;
  if(overlay)el("sideClose").focus({preventScroll:true});
  else if(mobile.matches&&el("sidebar").contains(document.activeElement))el("menu").focus({preventScroll:true});
}
el("menu").onclick=()=>setDrawer(!drawer);
el("sideClose").onclick=()=>{setDrawer(false);el("menu").focus();};
el("shade").onclick=()=>setDrawer(false);
mobile.addEventListener("change",()=>setDrawer(false));
document.addEventListener("keydown",e=>{
  if(drawer&&mobile.matches&&e.key==="Escape")setDrawer(false);
});
for(const [id,label] of Object.entries(views)){
  const link=button(label,"sidelink",()=>openSection(id));
  link.dataset.view=id;
  el("views").append(link);
}
el("sources").onclick=()=>{if(drawer)setDrawer(false);directory("funds");};
el("home").onclick=home;
el("openTasks").onclick=()=>taskList(reports[activeReport]||reports[0]);
el("revBack").onclick=home;
function openCase(sample=false){
  const original=el("folio");
  if(!reduceMotion.matches){
    // Keep the moving cover independent of the newly interactive desk.
    const rect=original.getBoundingClientRect();
    const copy=original.cloneNode(true);
    copy.removeAttribute("id");
    copy.inert=true;
    copy.setAttribute("aria-hidden","true");
    copy.classList.add("opening-case");
    Object.assign(copy.style,{
      left:rect.left+"px",top:rect.top+"px",width:rect.width+"px",height:rect.height+"px"
    });
    document.body.append(copy);
    for(const [i,layer] of Array.from(original.children).entries()){
      const paper=copy.children[i];
      const start=getComputedStyle(layer).transform;
      const end=layer.classList.contains("folder")
        ?"translate(-6%,0) rotate(-11deg) rotateY(-68deg)"
        :layer.classList.contains("mid")?"translate(-10%,-7%) rotate(-2deg)":"translate(10%,-11%) rotate(5deg)";
      paper.animate([{transform:start},{transform:end}],{duration:445,easing:easeOut,fill:"forwards"});
    }
    const fade=copy.animate([{opacity:1},{opacity:.94,offset:.2},{opacity:0}],{duration:440,easing:"ease-out"});
    fade.onfinish=()=>copy.remove();
  }
  if(sample===true){openReport("sf","funds",el("start"));return;}
  userMode=false;cover=false;switchView("revision");
}
el("start").onclick=el("folio").onclick=()=>openCase(true);
function page(ref,title,wholeOnly=false){

  const body=paper(title,"proof-paper",true);
  const addr="./evidence/"+ref.doc+"/"+ref.page;
  const hasClip=!wholeOnly&&(!(["fy24","fy25","sample","sample25"].includes(ref.doc))||({fy24:99,fy25:104,sample:69})[ref.doc]===ref.page);
  const {panes,nav}=chapters(body,hasClip?["相关内容","整页"]:["整页"],{name:"原文位置"});
  const pdf=node("a","PDF 原件 ↗","paperlink");
  pdf.href="./documents/"+ref.doc+"#page="+ref.page+"&view=Fit";pdf.target="_blank";pdf.rel="noopener";
  body.insertBefore(pdf,nav);
  for(const [i,pane] of panes.entries()){
    const img=node("img",undefined,i||!hasClip?"fullpage":"proofthumb");
    img.alt=i||!hasClip?"完整原文第 "+ref.page+" 页":"本页相关内容";
    img.src=addr+(i||!hasClip?"":"/detail");
    img.onerror=()=>pane.replaceChildren(node("p","原页暂未能显示，请打开 PDF 原件核对。"));
    pane.append(img);
  }
}

function render(){
  const current=view==="journey"?"journey":view==="summary"?"memorial":view==="trend"?"trendPanel":view==="revision"?"revision":userMode?"uploaded":"cover";
  for(const panel of document.querySelectorAll("#main > section"))panel.hidden=panel.id!==current;
  for(const link of document.querySelectorAll("#sidebar [data-view]")){
    if(link.dataset.view===view)link.setAttribute("aria-current","page");
    else link.removeAttribute("aria-current");
  }
  el("api").classList.toggle("config",!!connection);
  el("api").querySelector("span").textContent=connection?"模型已连接":"模型设置";
  el("feedback").hidden=false;
  el("sideUpload").textContent=reports[0]?"我的年报":"上传年报 PDF";
  el("openTasks").hidden=parsing||!!uploadError||!reports[0];
  updateFolioLinks();
  syncJourney(current);
  if(current==="memorial")renderFolio();
  if(current==="trendPanel")renderTrend();
  if(current==="revision")renderRevision();
  if(current==="uploaded")renderUpload();
}
function suggestions(){
  const box=paper("给阅证提建议","note-paper");
  box.append(node("p","建议会在 GitHub 项目讨论区公开。请勿填写密钥、联系方式、未公开的财务数据或上传内部资料。"));
  const a=node("a","前往 GitHub 提交建议 ↗","primary");
  a.href="https://github.com/qujwnqiaudnqiwoud/yuezheng/issues/new";
  a.target="_blank";a.rel="noopener noreferrer";box.append(a);
}
el("feedback").onclick=suggestions;
window.addEventListener("pagehide",()=>{connection=null;const key=el("key");if(key)key.value="";});
window.addEventListener("pageshow",e=>{if(e.persisted)location.reload();});
setDrawer(drawer);
const reports=[null,null];
let activeReport=0;
let slot=0,parsing=false,uploadError="",confirmed=false;
const fileInput=el("fileInput");
function pick(index){
  if(parsing)return;
  slot=index;fileInput.multiple=index===0;fileInput.value="";fileInput.click();
}
el("upload").onclick=()=>{pendingView="funds";pick(0);};
el("samples").onclick=()=>directory("funds");
fileInput.addEventListener("cancel",()=>pendingView="funds");
function keepNotes(index,proceed){
  const drafts=reports.slice(index).filter(r=>r?.penDirty);
  if(drafts.length){
    const area=paper("手动填写的金额还没保存","note-paper");
    const msg=node("p","如需保留当前填写的金额，请先下载。");
    area.append(msg);
    for(const r of drafts){
      const b=button("下载草稿 · "+compactText(r.name,22)+" ↓","textbtn save-first",()=>{
        try{handSheet.save(r);b.disabled=true;msg.textContent="已发起下载，换回同一份 PDF 可恢复。";}
        catch(err){msg.textContent=err.message+"可保留年报，修正后再试。"}
      });
      area.append(b);
    }
    const bar=node("div",undefined,"formactions");
    bar.append(button("继续切换","primary",()=>{el("modal").close();keepMarks(index,proceed);}),button("保留当前年报","textbtn",()=>el("modal").close()));
    area.append(bar);return;
  }
  keepMarks(index,proceed);
}
function keepMarks(index,proceed){
  const unsaved=reports.slice(index).filter(r=>r?.dirty);
  if(!unsaved.length){proceed();return;}
  const body=paper("还有批注没有保存","note-paper");
  body.append(node("p","切换成功后，当前这一份报告的临时批注会被替换。可以先下载，之后再导入。"));
  for(const r of unsaved){
    const row=button("保存 "+compactText(r.name,26)+" 的批注 ↓","textbtn save-first",()=>{
      saveReview(r);row.disabled=true;row.textContent="已发起下载 · "+compactText(r.name,24);
    });
    body.append(row);
  }
  const actions=node("div",undefined,"formactions");
  actions.append(button("继续切换","primary",()=>{el("modal").close();proceed();}),button("保留当前年报","textbtn",()=>el("modal").close()));
  body.append(actions);
}
el("sideUpload").onclick=()=>{
  if(canGuide()){goStep();return;}
  if(reports[0]||parsing){userMode=true;cover=false;switchView("funds");}
  else {setDrawer(false);pick(0);}
};
el("fileBack").onclick=()=>canGuide()?goStep():home();
function selectReports(selection){
  const files=Array.from(selection);
  if(!files.length)return;
  if(files.length===1){keepNotes(slot,()=>loadFile(files[0]));return;}
  if(files.length>2){trendReturn="home";trendTab=0;switchView("trend");loadTrendFiles(files);return;}
  openModal("<h2>怎样比较这两份年报？</h2>");
  const body=el("modalBody");body.append(node("p",files.map(f=>compactText(f.name,42)).join("、")));
  body.append(button("不同年份 · 看趋势","primary",()=>{el("modal").close();trendTab=0;trendReturn="home";switchView("trend");loadTrendFiles(files);}),
    button("同一年 · 比较两个版本","textbtn",async()=>{
      el("modal").close();slot=0;
      keepNotes(0,async()=>{if(await loadFile(files[0])){slot=1;await loadFile(files[1],true);}});
    }));
}
fileInput.onchange=()=>selectReports(fileInput.files);
const zone=el("uploadzone");
for(const event of ["dragenter","dragover"])zone.addEventListener(event,e=>{e.preventDefault();zone.classList.add("over");});
zone.ondragleave=()=>zone.classList.remove("over");
zone.ondrop=e=>{e.preventDefault();zone.classList.remove("over");slot=0;selectReports(e.dataTransfer.files);};
async function loadFile(file,append=false){
  if(!file||parsing)return;
  const destination=slot;
  userMode=true;cover=false;parsing=true;uploadError="";
  switchView("funds");
  try{
    const timeline=node("div");
    el("fileProgress").replaceChildren();
    el("fileProgress").append(timeline);
    const payload=await readReport(file,timeline,(slot?"对比版本":"读取年报")+" · "+file.name,true);
    if(reports[slot])URL.revokeObjectURL(reports[slot].url);
    reports[slot]=makeReport(file,payload);
    if(slot===0&&reports[1]){URL.revokeObjectURL(reports[1].url);reports[1]=null;}
    confirmed=false;activeReport=destination;
    if(destination===1)reports[destination].sheet="两版对照";
    return true;
  }catch(err){uploadError=err.message;}
  finally{
    parsing=false;
    if(!uploadError && !destination && view==="funds" && userMode && pendingView!=="funds"){
      const dest=pendingView;pendingView="funds";switchView(dest);
    }else if(!uploadError&&!destination&&!append&&view==="funds"&&userMode&&reports[0]?.items.length){
      goStep(0);
    }else render();
    if(!uploadError&&view!=="journey")reveal(el("fileBody"),85);
    pendingView="funds";
  }
};
function itemCard(report,item){
  const block=node("article",undefined,"docitem");
  block.append(node("strong",item.label),node("p",[item.scope,item.section].filter(Boolean).join(" · ")),node("em",item.value+" "+(item.unit||"单位待核")),node("p",item.excerpt));
  if(Number.isInteger(item.page)&&item.page>0)block.append(button("第 "+item.page+" 页 ↗","textbtn",()=>filePage(report,item.page)));
  return block;
}
function csv(){
  const rows=[["文件","识别项目","金额","单位","报表范围","报表名称","PDF页码","原文摘录","人工复核状态","复核备注"]];
  for(const report of reports.filter(Boolean))for(const x of report.items)rows.push([report.name,x.label,x.value,x.unit,x.scope,x.section,x.page,x.excerpt,report.marks.get(x)||"待核对",report.notes?.get(x)||""]);
  const encoded=rows.map(row=>row.map(v=>{
    let str=String(v??"");
    if(/^\s*[=+@\-\t\r]/.test(str)&&!/^[-+]?\d[\d,]*(\.\d+)?$/.test(str))str="'"+str;
    return '"'+str.replaceAll('"','""')+'"';
  }).join(",")).join("\r\n");
  const url=URL.createObjectURL(new Blob(["\uFEFF",encoded],{type:"text/csv;charset=utf-8"}));
  const a=node("a");a.href=url;a.download="年报资金识别项目.csv";a.click();setTimeout(()=>URL.revokeObjectURL(url),10000);
}
function comparableKey(x){return JSON.stringify([x.label,x.scope,x.unit,x.section]);}
function signedDifference(a,b){
  const nums=[a,b].map(v=>String(v).replaceAll(",","").replace("−","-"));
  if(!nums.every(n=>/^-?\d+(\.\d+)?$/.test(n)))return null;
  const scale=Math.max(...nums.map(n=>(n.split(".")[1]||"").length));
  const [left,right]=nums.map(n=>{const [whole,frac=""]=n.split(".");return BigInt(whole+frac.padEnd(scale,"0"));});
  const delta=right-left;
  const digits=(delta<0n?-delta:delta).toString().padStart(scale+1,"0");
  return (delta<0n?"−":"")+(scale?digits.slice(0,-scale)+"."+digits.slice(-scale):digits);
}
function versionPairs(one,two){
  if(!one||!two||one.fingerprint===two.fingerprint)return [];
  if((one.year&&two.year&&one.year!==two.year)||(one.issuer&&two.issuer&&one.issuer!==two.issuer))return [];
  const pairs=[];
  for(const x of one.items){
    const k=comparableKey(x);
    if(!x.scope||!x.unit||/待确认|未标明|[待未不](?:核|知|明|详|定)/.test(x.scope+x.unit))continue;
    const matches=two.items.filter(y=>comparableKey(y)===k);
    if(matches.length!==1||one.items.filter(y=>comparableKey(y)===k).length!==1)continue;
    const y=matches[0],delta=signedDifference(x.value,y.value);
    if(delta===null)continue;
    pairs.push({x,y,delta});
  }
  return pairs;
}
function comparisons(body){
  const [one,two]=reports;
  if((one.year&&two.year&&one.year!==two.year)||(one.issuer&&two.issuer&&one.issuer!==two.issuer)){
    body.append(node("p","两份年报的公司或年份不同。请核对封面，比较不同年份请选“多年趋势”。","error"));
    return;
  }
  if(one.fingerprint===two.fingerprint){body.append(node("p","两份 PDF 内容完全相同，请更换其中一份再比较。","error"));return;}
  const pair=node("div",undefined,"version-files");
  [one,two].forEach((r,i)=>{
    const link=button((i?"第二份 · ":"第一份 · ")+r.name+" ↗","textbtn",()=>filePage(r,1));
    link.title=r.name;pair.append(link);
  });
  body.append(pair);
  const check=node("label",undefined,"confirm"),input=node("input");input.type="checkbox";input.checked=confirmed;
  input.onchange=()=>{confirmed=input.checked;render();};
  check.append(input,document.createTextNode(" 我已确认公司、年份、合并或母公司范围、金额列和单位都相同。"));
  body.append(check);
  if(!confirmed)return;
  const matchesFound=[];
  for(const {x,y,delta} of versionPairs(one,two)){
    const line=node("div",undefined,"version-row");
    const desc=node("div"),difference=node("strong",(Number(delta.replace("−","-"))>0?"+":"")+cash(delta)+" "+x.unit);
    desc.append(node("b",x.label),node("small",x.section));
    line.dataset.changed=Number(delta.replace("−","-"))!==0?"yes":"no";
    line.append(desc,button(cash(x.value)+" · P"+x.page,"textbtn",()=>filePage(one,x.page,x)),
                button(cash(y.value)+" · P"+y.page,"textbtn",()=>filePage(two,y.page,y)),difference);
    matchesFound.push(line);
  }
  const changed=matchesFound.filter(row=>row.dataset.changed==="yes");
  const title=node("div",undefined,"compare-title");
  const only=node("input");only.type="checkbox";only.checked=changed.length>0;
  const label=node("label");label.append(only,document.createTextNode(" 只看变动"));
  title.append(node("span",matchesFound.length+" 对同名项目，"+changed.length+" 对金额不同。差额为第二份减第一份。"),label);
  body.append(title);
  const pager=pages(body,[],{label:"版本差异",empty:"找不到能一一对应的项目。请核对科目名、报表名称和单位。"});
  only.onchange=()=>pager.set(only.checked?changed:matchesFound);only.onchange();
}
function downloadBrief(){
  const text=["# 年报资金复核摘要",""];
  for(const report of reports.filter(Boolean)){
    text.push("## "+report.name,"");
    for(const x of [...(report.insights?.reliability||[]),...(report.insights?.safety||[])])
      text.push("- "+x.title+"。"+x.detail+"（PDF 第 "+x.page+" 页）");
    if(report.followUp)for(const item of reviewTopics(report))text.push("- "+item.title+" · "+(report.followUp[item.id]||"待复核")+"。"+item.reason);
    const s=report.scopeReview;
    if(s?.total){
      text.push("- 合并表与母公司表共 "+s.total+" 对同名项目，"+s.same+" 对本期金额相同，"+s.sameBoth+" 对两期金额都相同。");
      for(const x of s.pairs.filter(r=>r.current)){
        const a=report.items[x.group],b=report.items[x.parent];
        text.push("- "+x.label+"　"+(x.prior?"两期金额都相同":"只有本期金额相同")+"。合并表名和金额分别在第 "+a.headerPage+"、"+a.page+" 页，母公司在第 "+b.headerPage+"、"+b.page+" 页。");
      }
    }
    text.push("PDF 文件校验码 "+report.fingerprint,"");
    for(const row of report.skipped||[])text.push("- 未用于计算 · "+row.title+"　"+row.reason+"　原页 "+row.page);
    for(const t of report.flow?.tests||[])text.push("- "+t.code+" "+t.title+"　"+(t.ok===null?t.reason:"差额 "+t.gap+" "+t.unit)+"　原页 "+t.pages.join("、"));
    for(const t of report.flow?.tests||[])if(t.precision)text.push("- "+t.code+"　按逐项列示的四舍五入精度，差额绝对值上界 "+t.precision.limit+" "+t.unit+"。"+t.precision.label+"。保留原差额。"+(t.disclosure?"尾数说明见第 "+t.disclosure.page+" 页。":""));
    if(report.modelPicks?.length){
      text.push("","建议次序由 "+report.recommendationModel+" 选择，核查步骤来自网站内置清单。");
      for(const pick of report.modelPicks){
        const item=report.items[pick.id];
        text.push("- "+item.label+"（"+item.scope+"，第 "+item.page+" 页）　"+pick.title+"。"+pick.next);
      }
    }
    const reviewed=[...report.marks.entries()];
    text.push("","人工核对 "+reviewed.length+" / "+report.items.length+" 项。","");
    for(const [x,status] of reviewed)
      text.push("- "+status+" · "+x.section+" · "+x.label+" "+x.value+" "+x.unit+"（PDF 第 "+x.page+" 页）"+(report.notes?.get(x)?"。"+report.notes.get(x):""));
    text.push("");
  }
  const url=URL.createObjectURL(new Blob([text.join("\n")],{type:"text/markdown;charset=utf-8"}));
  const a=node("a");a.href=url;a.download="年报资金复核摘要.md";a.click();setTimeout(()=>URL.revokeObjectURL(url),10000);
}
function syncReviewCounts(r){
  const e=evidenceState(r);
  if(r===(reports[activeReport]||reports[0]))
    el("openTasks").textContent="复核清单 "+(r.actions.length+e.marked)+" ↗";
  for(const link of document.querySelectorAll(".inspect-risk"))if(link.report===r)
    link.textContent=e.count?"查看 "+e.count+" 项风险线索 →":"查看风险线索 →";
}
function flowEvidence(r){
  const e=evidenceState(r);
  const box=node("article",undefined,"docitem evidence-flow");
  const title=e.three?e.three:!r.items.length?"请按年报填写金额":e.gap.length?"计算结果与年报有差额":e.paused.length?"部分金额未确认，暂时无法核对":"现金流量表的 5 项计算都能对上";
  box.append(node("strong",title));
  if(!r.items.length){
    box.append(node("p","无法确定哪一列属于集团。请按年报的表名和年份填写。"),
      button("手动填数核对 ↗","textbtn manual-enter",()=>handSheet.start(r)));
    return box;
  }
  const guide=e.three?"点“现金来源核对”，看经营、投资和筹资分别带来或用掉了多少钱。汇率栏还需确认。":e.gap.length?"点开有差额的项目，比较年报金额和计算结果。":e.paused.length?"点“缺数据”查看哪一行还没确认。空白不按零计算。":"计算能对上，还要看清表名是不是“合并”、年份对不对。";
  box.append(node("p",guide));
  const track=node("div",undefined,"proof-strip");
  const titles=cashCheckNames;
  r.flow.tests.forEach((t,i)=>{
    const state=t.ok===true?"相符":t.ok===false?"有差额":"暂停";
    const b=button("","proof-test",()=>reviewFlow(r.flow,r,t.code));
    const action=t.three?"现金来源核对":t.ok===null?"缺数据":state;
    b.setAttribute("aria-label",titles[i]+"，"+action+"，查看计算过程");
    b.dataset.code=t.code;b.dataset.state=state;
    b.append(node("span",titles[i]),node("b",action));
    track.append(b);
  });
  box.append(track);
  return box;
}
function questionPaper(report,item,description){
  const body=paper("复核备注","note-paper");
  body.append(node("p",item.section+" · "+item.label+"　"+cash(item.value)+" "+item.unit));
  const note=node("textarea",undefined,"question-note");
  note.placeholder="记录疑问，或下一步需要取得的证据";
  note.setAttribute("aria-label",item.label+"复核备注");
  note.value=report.notes.get(item)||"";
  note.rows=4;note.maxLength=1200;
  note.oninput=()=>{report.notes.set(item,note.value);report.dirty=true;if(description)description.textContent=compactText(note.value||"待补充复核说明",70);};
  const bar=node("div",undefined,"formactions");
  bar.append(button("完成","primary",()=>el("modal").close()),button("核对第 "+item.page+" 页 ↗","textbtn",()=>filePage(report,item.page,item)));
  body.append(note,bar);
  note.focus({preventScroll:true});
}
function ledger(report,host){
  const controls=node("div",undefined,"ledgercontrols");
  const search=node("input");search.type="search";search.placeholder="查找科目";search.setAttribute("aria-label","查找科目");search.value=report.filter;
  const select=node("select");select.setAttribute("aria-label","报表范围");
  for(const scope of ["全部范围",...new Set(report.items.map(x=>x.scope))])select.add(new Option(scope,scope));
  select.value=report.scope;
  const byMark=node("select");byMark.setAttribute("aria-label","筛选复核状态");
  for(const mark of ["全部状态","待核对","已核对","有疑问"])byMark.add(new Option(mark,mark));
  byMark.value=report.byMark||"全部状态";
  const count=node("p",undefined,"viewnote");count.setAttribute("role","status");
  controls.append(search,select,byMark);host.append(controls,count);
  const pager=pages(host,[],{label:"年报科目",empty:"没有符合筛选条件的科目，可改用其他关键词或清除筛选。",remember:i=>report.position=i});
  function draw(reset=false){
    const status=x=>report.marks.get(x)||"待核对";
    const items=report.items.filter(x=>(report.scope==="全部范围"||x.scope===report.scope)&&x.label.includes(report.filter.trim())&&(byMark.value==="全部状态"||status(x)===byMark.value));
    function updateCount(){
      syncReviewCounts(report);
      const issues=[...report.marks.values()].filter(m=>m==="有疑问").length;
      count.textContent="已核对 "+(report.marks.size-issues)+" 项　有疑问 "+issues+" 项　待核对 "+(report.items.length-report.marks.size)+" 项";
    }
    updateCount();
    const rows=items.map(x=>{
      const row=node("div",undefined,"ledgerrow"),name=node("div");
      name.append(node("strong",x.label),node("small",x.section));
      const number=node("span",cash(x.value)+" "+x.unit,"ledgeramount");
      const mark=node("select");mark.setAttribute("aria-label",x.section+x.label+"复核意见");
      for(const m of ["待核对","已核对","有疑问"])mark.add(new Option(m,m));
      mark.value=status(x);
      const refs=node("div",undefined,"ledger-links");
      const note=button("备注","textbtn edit-question",()=>questionPaper(report,x));
      refs.append(button("原页 "+x.page+" ↗","textbtn",()=>filePage(report,x.page,x)),note);
      row.append(name,number,refs,mark);
      row.dataset.mark=mark.value;note.hidden=mark.value!=="有疑问";
      mark.onchange=()=>{
        report.dirty=true;
        if(mark.value==="待核对")report.marks.delete(x);
        else report.marks.set(x,mark.value);
        if(mark.value!=="有疑问")report.notes.delete(x);
        row.dataset.mark=mark.value;note.hidden=mark.value!=="有疑问";
        if(mark.value==="有疑问")questionPaper(report,x);
        if(byMark.value!=="全部状态")draw();
        else{updateCount();pager.layout();}
      };
      return row;
    });
    pager.set(rows,reset?0:(report.position||0));
  }
  search.oninput=()=>{report.filter=search.value;draw(true);};
  select.onchange=()=>{report.scope=select.value;draw(true);};
  byMark.onchange=()=>{report.byMark=byMark.value;draw(true);};
  reviewTransfer(report,host,draw);
  draw();
}
function movementBrief(report,host){
  const labels=["货币资金","期末现金及现金等价物余额","应收账款","存货","营业收入","经营活动现金净额"];
  const rows=[];
  for(const label of labels){
    const hits=report.items.filter(x=>x.scope==="合并"&&x.label===label);
    if(hits.length!==1)continue;
    const x=hits[0],previous=Number(x.comparison);
    if(!Number.isFinite(previous)||previous<=0||!Number.isFinite(Number(x.value))||!Object.hasOwn(units,x.unit))continue;
    rows.push({x,change:(Number(x.value)-previous)/previous});
  }
  rows.sort((a,b)=>Math.abs(b.change)-Math.abs(a.change));
  if(!rows.length){
    host.append(node("p","计算增减幅度需要上年金额大于零。请检查两年的金额和单位。"));
    return;
  }
  const section=node("section",undefined,"movement");
  section.append(node("h3","哪些项目变化最大？"),node("p","按比上年变化的百分比排序。点科目可查看两年的原始金额。","viewnote"));
  const max=Math.max(...rows.map(r=>Math.abs(r.change)),0.01);
  const entries=[];
  for(const [i,{x,change}] of rows.entries()){
    const btn=button("","movement-row",()=>filePage(report,x.page,x));
    const axis=node("span",undefined,"movement-axis"),bar=node("i",undefined,change<0?"negative":"positive");
    bar.style.setProperty("--order",i);
    bar.style.width=Math.abs(change)/max*48+"%";axis.append(bar);
    btn.append(node("span",x.label),axis,node("strong",(change>0?"+":"")+(change*100).toFixed(1)+"%"),node("small","P."+x.page));entries.push(btn);
  }
  pages(section,entries,{label:"变动幅度"});
  const focus=rows[0].x;
  const guides={"货币资金":"对照现金流量表和受限资金附注，追查余额变化的来源。","期末现金及现金等价物余额":"核对经营、投资和筹资活动各自的净流量，找出变化主要来自哪一类。","应收账款":"对照收入增速、账龄结构与坏账准备，判断增长是否伴随回款压力。","存货":"对照营业成本、存货类别与跌价准备，核查库存积累的原因。","营业收入":"先核实收入确认口径与主要业务构成，再与经营现金流对照。","经营活动现金净额":"翻查现金流量表补充资料，观察存货、应收和应付项目的影响。"};
  section.append(node("p","优先查看"+focus.label+"：从 "+cash(focus.comparison)+" 变为 "+cash(focus.value)+" "+focus.unit+"。"+guides[focus.label],"movement-note"));
  host.append(section);
}

function modelSheet(report,host){
  host.classList.add("model-sheet");
  host.append(node("h3","哪些科目值得先看？"),node("p","让模型建议先查哪些科目、怎么查。点击发送后，服务商会收到最多 32 项的科目名、金额、单位、报表范围、表名和页码。","viewnote"));
  const rows=report.items.slice(0,32);
  const progress=node("div");
  const msg=node("p",undefined,"viewnote");msg.setAttribute("role","status");
  const run=button(connection?"发送报表项目并生成建议":"连接我的模型","primary",async()=>{
    if(!connection){settings();return;}
    report.requesting=true;run.disabled=true;msg.textContent="";
    const task=taskProgress(progress,"模型建议先查什么",["选取报表项目","等待模型回答","核对建议与科目"]);
    task.update(1,"已选择 "+rows.length+" 项，正在等待模型响应。");
    try{
      const provider=connection.provider,model=connection.model;
      const data=await api("prioritize",{...connection,rows:rows.map(({label,value,unit,scope,section,page})=>({label,value,unit,scope,section,page}))});
      task.update(2,"正在核对科目和年报页码。");
      report.modelPicks=data.picks;report.recommendationModel=providers[provider][0]+" · "+model;
      task.finish("已生成 "+data.picks.length+" 条核查建议。");
      display();
    }catch(e){task.fail(e.message);report.modelError=e.message;run.disabled=false;}
    finally{report.requesting=false;if(!host.isConnected&&userMode&&view==="funds"&&reports[activeReport]===report)render();}
  });
  host.append(run,progress,msg);
  function display(){
    run.hidden=true;progress.replaceChildren();
    msg.textContent=compactText(report.recommendationModel+"　·　仅供人工复核",60);
    const entries=report.modelPicks.map(x=>{
      const item=rows[x.id],row=node("div",undefined,"docitem");
      row.append(node("strong",item.label+" · "+x.title),node("p",compactText(x.next,100)),button("核对第 "+item.page+" 页 ↗","textbtn",()=>filePage(report,item.page,item)));
      if(x.next.length>100)row.append(button("完整建议","textbtn",()=>notePaper(item.label,x.next)));
      return row;
    });
    pages(host,entries,{label:"模型建议"});
  }
  if(report.requesting){run.disabled=true;msg.textContent="模型请求已发出，请稍候。";}
  else if(report.modelPicks)display();
  else if(report.modelError)msg.textContent=report.modelError;
}

function insightRow(report,x){
  const card=node("article",undefined,"docitem");
  card.append(node("strong",x.title),node("p",compactText(x.detail,165)));
  const refs=node("div",undefined,"ref-strip");
  if(x.scopeTab!==undefined && report.cashScope){
    refs.append(button(["查看现金包括哪些钱 →","查看哪些存款不能随时用 →"][x.scopeTab],"textbtn cash-scope-link",()=>cashScopeView(report,x.scopeTab)));
  }
  const all=new Set(x.sources?x.sources.map(v=>v.page):[x.page,...Array.from(x.detail.matchAll(/第\s*(\d+)\s*页/g),m=>Number(m[1]))]);
  for(const page of all){
    if(!Number.isInteger(page)||page<=0||page>report.pages)continue;
    const targets=x.sources?.filter(v=>v.page===page);
    if(targets?.length>1){
      for(const target of targets){
        const item=report.items.find(v=>v.page===page&&v.scope==="合并"&&v.label===target.label);
        refs.append(button(target.label.replace("及现金等价物余额","")+" ↗","textbtn",()=>filePage(report,page,item)));
      }
      continue;
    }
    const row=report.items.find(item=>item.page===page&&(targets?.length?item.label===targets[0].label:x.detail.includes(item.label))&&item.scope==="合并");
    refs.append(button("第 "+page+" 页 ↗","textbtn",()=>filePage(report,page,row)));
  }
  if(x.detail.length>165)refs.append(button("读完整说明","textbtn",()=>notePaper(x.title,x.detail)));
  card.append(refs);
  return card;
}
function overview(report,host,compare=false){
  const sections=[
    ["现金流",pane=>flowFigure(pane,report)],
    ["变动",pane=>movementBrief(report,pane)],
    ["线索",pane=>{
      const insights=[...report.insights.reliability,...report.insights.safety];
      const rows=insights.map(x=>insightRow(report,x));
      const count=evidenceState(report).count;
      const tail=node("div",undefined,"ref-strip");
      const riskLink=button(count?"查看 "+count+" 项风险线索 →":"查看风险线索 →","textbtn inspect-risk",()=>{
        if(view==="summary")openChapter("risk");else switchView("risk");
      });riskLink.report=report;
      tail.append(riskLink,button("多年趋势 →","textbtn",()=>{addReport(report);switchView("trend");}));
      pane.append(tail);
      pages(pane,rows,{label:"复核线索",empty:"还不能比较。请核对合并报表的金额和单位。"});
    }],
    ["逐项核对",pane=>ledger(report,pane)],
    ["模型",pane=>modelSheet(report,pane)]
  ];
  if(compare)sections.splice(4,0,["两版对照",comparisons]);
  const labels=sections.map(x=>x[0]);
  const at=labels.indexOf(report.sheet);
  const names={"变动":"同比变化","线索":"待查事项","模型":"模型建议"};
  const {panes}=chapters(host,labels.map(k=>names[k]||k),{initial:at,name:"年报资金复核",onChange:i=>report.sheet=labels[i]});
  sections.forEach(([key,build],i)=>{panes[i].dataset.sheet=key;build(panes[i]);});
}

function fileTools(report){
  const body=paper("文件与导出","record-paper file-tools-paper",true);
  const actions=[
    ["Excel 底稿 ↓",confirmed?"含两版差额和疑问":"含页码、计算过程和疑问",exportPaper],
    ["一页复核单 ↗","打印或保存到本机",()=>memoPreview(report)],
    ["PDF 原件 ↗",report.pages+" 页 · "+report.items.length+" 项金额",()=>filePage(report,1)],
    ["复核摘要 ↓","页码与已标记的疑问",downloadBrief],
    ["导出 CSV ↓","全部报告和批注",csv],
    ["多年趋势 →","同一公司跨年对照",()=>{el("modal").close();addReport(report);switchView("trend");}],
    ["更换当前年报",reports[1]?"需重选第二份":"重新开始复核",()=>{el("modal").close();pick(0);}],
    [reports[1]?"更换第二份年报":"添加第二份年报","同一年度的两版",()=>{el("modal").close();pick(1);}],
    ["文件信息与识别说明","哪些数据未能读取",()=>reportSource(report)],
    ["手动填数核对 ↗","按年报填写现金流量表",()=>handSheet.start(report)]
  ];
  const entries=actions.map(([title,desc,fn])=>{
    const entry=button("","file-action",fn);entry.append(node("strong",title),node("span",desc));
    return entry;
  });
  pages(body,entries,{label:"文件操作"});
}
function skippedEntries(report){
  return (report.skipped||[]).map(x=>{
    const item=node("div",undefined,"docitem skipped");
    item.append(node("strong",x.title),node("p",x.reason),button("查看第 "+x.page+" 页 ↗","textbtn",()=>filePage(report,x.page)));
    return item;
  });
}
function reportSource(r){
  const entries=[r.name, "文件校验码 SHA-256　"+r.fingerprint,...r.limitations].map(t=>node("p",t,"paragraph"));
  entries.push(...skippedEntries(r));
  if(r.sourceURL){
    const a=node("a","披露原件 ↗　"+r.disclosed,"textbtn");a.href=r.sourceURL;a.target="_blank";a.rel="noopener";entries.push(a);
  }
  entries.push(button("查看原文 ↗","textbtn",()=>filePage(r,1)));
  records("文件信息与识别说明",entries);
}
function renderUpload(){
  const body=el("fileBody"),progress=el("fileProgress");
  body.replaceChildren();body.className="";
  el("fileTitle").textContent=view==="funds"?"年报资金复核":views[view]||"原件目录";
  progress.hidden=!parsing&&!uploadError;
  if(parsing)return;
  if(uploadError){
    const retry=node("div",undefined,"actions");
    retry.append(button("重新选择 PDF","primary",()=>pick(slot)));
    if(reports[0])retry.append(button("返回上一次的年报","textbtn",()=>{uploadError="";render();}));
    body.append(retry);return;
  }
  if(!reports[0])return;
  const r=reports[activeReport]||reports[0];
  syncReviewCounts(r);
  if(view==="study" && r.study?.year)el("fileTitle").textContent="资金解读 · "+r.study.year;
  const menu=node("div",undefined,"report-toolbar");
  if(reports[1]){
    const select=node("select");select.setAttribute("aria-label","切换当前年报");
    reports.forEach((entry,i)=>select.add(new Option((i?"第二份 · ":"第一份 · ")+entry.name,i)));
    select.selectedIndex=activeReport;
    select.onchange=()=>{const comparing=r.sheet==="两版对照";activeReport=select.selectedIndex;if(comparing)reports[activeReport].sheet="两版对照";render();};
    menu.append(select);
  }else{
    const name=button(r.name,"textbtn file-name",()=>reportSource(r));name.title=r.name;menu.append(name);
  }
  const meta=scopeEntry(r);
  menu.append(meta,button(reports[1]?"更换版本":"添加对比","textbtn add-compare",()=>pick(1)),button("文件与导出","textbtn file-actions",()=>fileTools(r)),folioLink("upload"));
  body.append(menu);
  if(view==="study"){studyView(r,body);return;}
  if(view==="sources"){
    const rows=[node("p",r.name,"paragraph"),node("p","文件校验码 SHA-256　"+r.fingerprint,"paragraph"),...r.limitations.map(x=>node("p",x,"paragraph"))];
    rows.unshift(button("打开 PDF · "+r.pages+" 页 ↗","textbtn",()=>filePage(r,1)));
    pages(body,rows,{label:"原件资料"});return;
  }
  if(view==="funds"){
    if(r.items.length)overview(r,body,!!reports[1]);
    else{
      emptyReading(body,r);
    }
  }else renderReportInsights(body,r,view);
}
function renderReportInsights(body,r,sectionId){
  const list=r.insights?.[sectionId]||[];
  let items=r.items;
  if(sectionId==="safety")items=items.filter(x=>/现金|货币资金|保证金|存单|受限/.test(x.label));
  if(sectionId==="risk")items=items.filter(x=>/受限|担保|保证金|质押|冻结/.test(x.label));
  const notes={
    funds:"识别项目请核对金额列、期间与单位。",
    reliability:"核对现金增减和年末余额，再看是否选对报表和年份。",
    safety:"年末账上的钱不一定都能用。还要查冻结、质押和到期日。",
    risk:"这些变化值得追问。请结合年报附注和相关凭证核实原因。"
  };
  const tools=node("div",undefined,"insight-tools");
  tools.append(node("p",notes[sectionId],"viewnote"),button("年报原数 "+items.length+" 项 ↗","textbtn",()=>records("年报原数",items.map(x=>itemCard(r,x)))),button("哪些没读到 ↗","textbtn",()=>reportSource(r)));
  body.append(tools);
  const cards=[];
  if(sectionId==="reliability")cards.push(flowEvidence(r));
  if(r.edition&&sectionId!=="safety"){
    const card=node("article",undefined,"docitem");
    card.append(node("strong","对比原版年报和更正公告"),node("p","当前文件为观典防务 2022 年"+(r.edition==="original"?"原版":"更正版")+"。可查两版年报的现金变动及口径。"),
      button("查看更正对照 →","textbtn revision-link",()=>fromReport(r)));
    cards.push(card);
  }
  if(sectionId==="risk"&&r.study?.flags.length){
    const card=node("article",undefined,"docitem");
    const first=r.study.flags[0];
    card.append(node("strong","经营与现金 · "+first.title),node("p",first.desc+first.action),
      button("查 "+r.study.flags.length+" 条复核建议 →","textbtn st-risk",()=>{r.studyTab=3;openSection("study")}));
    cards.push(card);
  }
  if(sectionId==="risk")for(const [item,status] of r.marks){
    if(status!=="有疑问")continue;
    const card=node("article",undefined,"docitem"),memo=r.notes.get(item)||"待补充复核说明";
    const description=node("p",compactText(memo,70));
    card.append(node("strong",item.label+" · 人工疑问"),description,
      button("原页 "+item.page+" ↗","textbtn",()=>filePage(r,item.page,item)),button("查看或修改备注","textbtn",()=>questionPaper(r,item,description)));
    cards.push(card);
  }
  if(sectionId==="reliability"||sectionId==="risk"){
    const t=r.flow.tests,miss=t.filter(x=>x.ok===null),error=t.filter(x=>x.ok===false);
    if((sectionId==="risk"&&evidenceState(r).check)||(sectionId==="reliability"&&(r.original||r.supplement))){
      const card=node("article",undefined,"docitem");
      const checkFX=!error.length&&miss.length&&miss.every(x=>x.three);
      const title=error.length?"先看哪些金额对不上":checkFX?"汇率影响还需要确认":miss.length?"缺哪些数，影响哪一步？":"区分集团和公司自己的金额";
      const first=error[0]||miss[0];
      const issue=error.length?cashCheckName(first)+(first.code==="U05"?"　本年初比上年末":"　计算结果比年报金额")+(String(first.gap).startsWith("-")?"少 ":"多 ")+sourceDigits(first.gap.replace(/^-/,""))+" "+first.unit+"。"+(first.precision?.label||"请复核原始符号。"):
        checkFX?"请查看现金流量表的汇率栏。空白不按零计算，可以先核对经营、投资和筹资的现金净额。":
        miss.length?miss.map(cashCheckName).join("、")+" 暂时无法核对。"+compactText(first.reason,54):
        "合并和公司两组数据各有五项相符。请核对第 133、134 页的列头，再查合并附注。";
      card.append(node("strong",title),node("p",issue),button(checkFX?"现金来源核对 ↗":"查看计算过程 ↗","textbtn",()=>reviewFlow(r.flow,r)));
      if(r.supplement)card.append(button("查年报附注 →","textbtn read-supplement",()=>supplementProof(r)));
      cards.push(card);
    }
  }
  if(sectionId==="safety"&&!list.length){
    const card=node("article",undefined,"docitem");
    card.append(node("strong","还无法判断可动用资金"),node("p",r.original?"主表节选只有现金流量表。请从全文核对货币资金、受限明细和使用期限。":"计算流动比率需要同一张表的流动资产和流动负债，且负债大于零。请回查合并资产负债表。"));
    if(r.original){const url=node("a","查看年报全文 ↗","textbtn");url.href=r.original.url;url.target="_blank";url.rel="noopener";card.append(url);}
    else card.append(button("查看原件 ↗","textbtn",()=>filePage(r,1)));
    cards.push(card);
  }
  cards.push(...list.map(x=>insightRow(r,x)));
  if(sectionId==="reliability"){
    const s=r.scopeReview;
    if(s?.total){
      const card=node("article",undefined,"docitem scope-card");
      card.append(node("strong","合并与母公司同名项目"),
        node("p",s.total+" 对同名项目中，"+s.same+" 对本期金额相同，"+s.sameBoth+" 对两期金额都相同。请按表头核对。"),
        button("对照原表 ↗","textbtn scope-upload",()=>sameNames(r)));
      cards.push(card);
    }
    cards.push(...skippedEntries(r));
  }
  pages(body,cards,{label:views[sectionId],empty:"没有找到能核对的项目，请打开年报原文。"});
}

