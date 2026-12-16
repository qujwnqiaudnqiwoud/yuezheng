"use strict";

/* 所有精选年报均取自带有指纹的公开资料。与用户上传共用读取、定位和复核路径。 */
const publicFilesList=[
  ["sample","贵州茅台","2024 年报","白酒同行、利润与受限存款","贵州茅台2024年报.pdf"],
  ["sf","顺丰控股","2024 年报 · 全文","三张主表、资金附注、物流同行","顺丰控股2024年报.pdf"],
  ["corrected","观典防务","2022 年报 · 更正后","合并现金流量表与更正公告","观典防务2022年报更正后.pdf"],
  ["fy25","观典防务","2025 年报","现金收支与年初余额","观典防务2025年报.pdf"],
  ["fy24","观典防务","2024 年报 · 7 月版","资金总额与占比、筹资变动","观典防务2024年报7月版.pdf"],
  ["sample25","贵州茅台","2025 年报","利润与经营净现金流","贵州茅台2025年报.pdf"],
  ["catl","宁德时代","2024 年报","电池同行与四舍五入差额","宁德时代2024年报.pdf"],
  ["original","观典防务","2022 年报 · 原版","2023 年 4 月 26 日披露","观典防务2022年报原版.pdf"]
];
function directory(dest="funds"){
  const work=dest!=="funds";
  const body=paper(work?views[dest]:"公开年报","record-paper public-list",true);
  const bar=node("div",undefined,"select-rpt");
  bar.append(node("span",work?"选择要核对的年报":"按披露版本打开原件"),
    button("上传我的年报 ↗","textbtn choose-own",()=>{el("modal").close();pendingView=dest;pick(0);}));
  if(!work)bar.append(button("年报更正对照 →","textbtn open-revision",()=>{el("modal").close();openCase();}));
  body.append(bar);
  const items=publicFilesList.map(([id,issuer,year,text])=>{
    const b=button("","report-choice",()=>openReport(id,dest,b));
    b.dataset.report=id;b.append(node("strong",issuer),node("span",year),node("small",text),node("i","↗"));
    return b;
  });
  pages(body,items,{label:"公开年报"});
}
let readingPublic=false;
async function openReport(id,dest,trigger,trace=false){
  if(parsing||readingPublic)return;
  const config=publicFilesList.find(q=>q[0]===id);if(!config)return;
  readingPublic=true;

  const args=[...trigger.childNodes];
  trigger.disabled=true;trigger.replaceChildren(node("span","正在打开年报…"));
  const dialog=trigger.closest("dialog");
  try{
    let file;
    if(id==="sf"){
      file={publicSF:true,name:config[4],type:"application/pdf"};
    }else{
    const response=await fetch((["sf","catl"].includes(id)?"./reports/":"./documents/")+id);
    if(!response.ok)throw Error("原件暂时不可用，请稍后重试。");
    file=new File([await response.blob()],config[4],{type:"application/pdf"});
    }
    if(!trigger.isConnected||(dialog&&!dialog.open))return;
    if(dialog)el("modal").close();
    slot=0;keepNotes(0,()=>{pendingView=dest;loadFile(file).then(ok=>{if(ok&&trace&&userMode&&reports[0]?.sourceFile===file&&!el("modal").open)scopeFilm(reports[0])});});
  }catch(e){
    if(dialog&&dialog.open)notePaper(config[1],e.message);
    else report(e);
  }finally{readingPublic=false;trigger.disabled=false;trigger.replaceChildren(...args);}
}

function taskList(r){
  if(!r)return;
  const actions={
    manual:()=>handSheet.start(r),formula:t=>reviewFlow(r.flow,r,t.code),
    revision:()=>fromReport(r),matrix:()=>columnView(r),note:()=>supplementProof(r),basis:()=>cashScopeView(r,1),
    scope:()=>sameNames(r),bridge:()=>crossTable(r)
  };
  const entries=r.actions.map(t=>{
    const row=button("","review-action",()=>actions[t.action]?.(t));
    row.dataset.task=t.action;row.dataset.type=t.kind;
    const label=node("span",t.kind),focus=node("div");
    focus.append(node("strong",t.title),node("p",t.reason));
    row.append(label,focus,node("small",t.where+" ↗"));return row;
  });
  const concerns=r.items.filter(x=>r.marks.get(x)==="有疑问");
  for(const x of concerns.reverse()){
    const a=button("","review-action",()=>questionPaper(r,x));a.dataset.type="有疑问";
    const focus=node("div");focus.append(node("strong",x.label),node("p",compactText(r.notes.get(x)||"请核对年报中的金额。",70)));
    a.append(node("span","有疑问"),focus,node("small",x.page+" 页 ↗"));entries.unshift(a);
  }
  const p=records("复核清单",entries,compactText(r.name,40)+" · "+r.items.length+" 项金额");
  p.classList.add("queue-paper");
}
function crossTable(r){
  const rows=["货币资金","期末现金及现金等价物余额"].map(label=>uniqueGroupItem(r,label));
  if(rows.some(x=>!x)||rows[0].unit!==rows[1].unit){reportSource(r);return;}
  const [m,c]=rows;
  if(r.cashBridge){
    const {restricted,interest,extraCash}=r.study.rows;
    const parts=[["货币资金",rows[0]],["− 受限货币资金",restricted],["− 应计利息",interest],["＋ 可随时支付的其他款项",extraCash],["＝ 期末现金及现金等价物",rows[1]]];
    const lines=parts.map(([label,x])=>{
      const b=button("","record-line",()=>filePage(r,x.page,x));
      b.append(node("span",label),node("b",sourceDigits(x.value)+" 千元"),node("small",x.page+" 页 ↗"));return b;
    });
    records("货币资金和期末现金差在哪里？",lines,"按本年披露金额复算，两期都能对上。点任一行查看原文，资金用途仍需核查合同。");
    // 把差额的来源按算式顺序点亮，整行仍可随时打开原文。
    lines.at(-1).classList.add("jr-bridge-total");
    if(!reduceMotion.matches)lines.forEach((line,i)=>{
      const last=i===lines.length-1;
      line.animate([{opacity:.46,translate:"0 5px"},{opacity:1,translate:"0 0"}],
        {duration:450,delay:120+i*315,easing:easeOut,fill:"backwards"});
      line.animate([{backgroundColor:last?"#2f745925":"#ac502618"},{backgroundColor:"transparent"}],
        {duration:last?1200:720,delay:160+i*315,easing:easeOut});
    });
    return;
  }
  const items=rows.map(x=>{
    const b=button("","record-line",()=>filePage(r,x.page,x));
    b.append(node("span",x.label),node("b",sourceDigits(x.value)+" "+x.unit),node("small",x.page+" 页 ↗"));
    return b;
  });
  const result=signedDifference(c.value,m.value);
  if(result!=null)items.push(node("p","货币资金减期末现金及现金等价物为 "+sourceDigits(result)+" "+m.unit+"。请分别查受限存款、现金等价物和其他调节项。","paragraph"));
  const limit=r.study?.rows?.restricted;
  if(limit)items.push(button("附注披露受限货币资金 "+sourceDigits(limit.value)+" "+limit.unit+" · 第 "+limit.page+" 页 ↗","textbtn",()=>studySource(r,"restricted")));
  records("货币资金和期末现金差多少？",items,"合并报表 · 本期期末");
}
function sameNames(r){
  const pairs=r.scopeReview.pairs.slice().sort((a,b)=>Number(b.current)-Number(a.current)||Number(b.prior)-Number(a.prior));
  const rows=pairs.map(x=>{
    const block=node("section",undefined,"scope-reading");
    block.append(node("strong",x.label+" · "+(x.current?(x.prior?"两年都相同":"本年相同"):"本年不同")));
    for(const i of [x.group,x.parent]){
      const it=r.items[i],row=node("div",undefined,"scope-choice");
      row.append(button(it.scope+"表头 "+it.headerPage+" ↗","textbtn",()=>filePage(r,it.headerPage,{heading:it.section,matrix:it.matrix})));
      for(const key of ["value","comparison"]){
        const amount=it[key],prior=key==="comparison";
        const b=button(amount==null?"未读到":sourceDigits(amount)+" ↗","textbtn",()=>filePage(r,it.page,{...it,value:amount,compareColumn:prior,periodLabel:true}));
        b.setAttribute("aria-label",it.scope+" "+(prior?"比较期":"本期")+" "+b.textContent+" "+it.unit);
        b.disabled=amount==null;row.append(b);
      }
      block.append(row);
    }
    return block;
  });
  records("集团和母公司的同名科目",rows,"点表名看集团或母公司，点金额看原文。金额依次为本年、上年。");
}

let revisionData=null,revPane=0,previousReport="";
function fromReport(r){
  if(el("modal").open)el("modal").close();
  previousReport=view;revPane=0;switchView("revision");
}
function originLink(doc,p,label){
  const ref={doc,page:p};
  return button(label||({original:"原版",corrected:"更正版",notice:"公告"}[doc]+" "+p+" ↗"),"textbtn origin-link",()=>page(ref,documents[doc][1]+" · 第 "+p+" 页",true));
}
function viewCheck(x){
  const amount=node("div",undefined,"match-amount");
  amount.append(node("p",x.source),node("b",cash(x.actual)+" 元"),node("span",x.ok?"与对照金额相符":"对照金额 "+cash(x.expected)+" 元"));
  const rows=x.pages.map(([doc,p])=>originLink(doc,p,documents[doc][0]+" · "+documents[doc][1].split(" · ")[0]+"　"+p+" 页 ↗"));
  records(x.name,[amount,...rows]);
}
function compareRevisions(d,root,source){
  const head=node("div",undefined,"rev-grid rev-head");
  for(const n of ["项目 · 元","更正前","更正后","增减额"])head.append(node("span",n));
  root.append(head);
  const table=node("div",undefined,"rev-table");
  function line(title,row,i){
    const tr=node("div",undefined,"rev-grid rev-line");
    const change=(Number(row.change)>0?"+":"")+cash(row.change);
    const left=node("strong",title);
    const old=originLink("original",row.oldPage||row.page,cash(row.old));
    const updated=originLink("corrected",row.newPage||row.page,cash(row.new));
    const delta=row.notice?originLink("notice",row.notice,change):node("span",change);
    tr.dataset.index=i;
    tr.append(left,old,updated,delta);
    old.setAttribute("aria-label",title+" 更正前 "+old.textContent+"，第 "+(row.oldPage||row.page)+" 页");
    updated.setAttribute("aria-label",title+" 更正后 "+updated.textContent+"，第 "+(row.newPage||row.page)+" 页");
    for(const [item,caption] of [[old,"更正前"],[updated,"更正后"],[delta,"增减额"]])item.dataset.head=caption;
    table.append(tr);
  }
  if(!source){
    d.compare.forEach((r,i)=>line(r.label,r,i));
  }else{
    [d.compare[0],d.restriction,d.compare[1],d.changes[3]].forEach((r,i)=>line(["货币资金","受限货币资金","期末现金","筹资现金净额"][i],r,i));
  }
  root.append(table);
  const foot=node("div",undefined,"rev-foot");
  const explain=node("div");
  if(source){
    explain.append(node("strong","受限货币资金增加 "+cash(d.restriction.change)+" 元"),
      node("p","这次更正既减少了货币资金，又增加了不能动用的金额。筹资现金流也反映了这次变化，不能重复计算。"));
    foot.append(explain,button("查看受限明细 ↗","textbtn rev-breakdown",()=>{
      const list=d.parts.map(part=>originLink("corrected",156,part.label+"　"+cash(part.value)+" 元 ↗"));
      list.push(originLink("corrected",32,"管理层讨论与分析 · 第 32 页 ↗"),originLink("notice",21),originLink("notice",22));
      records("哪些钱暂时不能用？",list,"请对照第 156 页附注、管理层说明和更正公告。公告第 41 页属于母公司。");
    }));
  }else{
    explain.append(node("strong","调整额相同，合并期末余额仍比母公司多 "+cash(d.difference)+" 元"),
      node("p","期末现金指现金及现金等价物。点两版金额查年报，点增减额查公告。"));
    foot.append(explain,button("核对两张表头 ↗","textbtn rev-headers",()=>{
      records("更正后年报 · 现金流量表",[
        originLink("corrected",86,"合并现金流量表 · 第 86 页表头 ↗"),
        originLink("corrected",87,"合并期末余额、母公司表头 · 第 87 页 ↗"),
        originLink("corrected",88,"母公司期末余额 · 第 88 页 ↗"),
        originLink("notice",2),originLink("notice",3)
      ],"公告第 3 页上方承接合并表，下方另列母公司。");
    }));
  }
  root.append(foot);
}
function allChecks(d,pane){
  const bar=node("div",undefined,"checks-head");
  const fil=node("select");fil.setAttribute("aria-label","按范围筛选");
  for(const n of ["全部核对","单份年报","对照公告","受限明细","有差额"])fil.add(new Option(n,n));
  const count=d.checks.filter(c=>c.ok).length;
  bar.append(node("span",count+" / "+d.checks.length+" 项披露金额相符 · 元"),fil);
  pane.append(bar);
  const pager=pages(pane,[],{label:"披露核对",empty:"当前范围内未发现金额差异。"});
  function fill(){
    const sel=fil.selectedIndex;
    const subset=d.checks.filter((x,i)=>[true,i<8,i>=8&&i<21,i>=21,!x.ok][sel]);
    pager.set(subset.map(x=>{
      const row=button("","check-entry",()=>viewCheck(x));
      row.append(node("small",x.id),node("strong",x.name),node("span",cash(x.actual)),node("i",x.ok?"相符 ↗":"有差额 ↗"));
      return row;
    }));
  }
  fil.onchange=fill;fill();
}
async function renderRevision(){
  const here=el("revPanel");here.replaceChildren();
  const back=el("revBack");
  back.textContent=previousReport?"← 返回年报":"← 返回首页";
  back.onclick=()=>{const prev=previousReport;previousReport="";revPane=0;if(prev)switchView(prev);else home();};
  if(!revisionData){
    const progress=node("div");here.append(progress);
    const task=taskProgress(progress,"读取观典防务 2022 年报",["读取两个版本","对照更正公告","查找原文"]);
    try{
      task.update(1,"从年报和公告核对合并与母公司金额。");
      const data=await api("reconciliation");
      if(!progress.isConnected)return;
      task.update(2,"核对报告期、表头与金额原页。");
      revisionData=data;
    }catch(e){
      task.fail(e.message);here.append(button("重新读取","textbtn",renderRevision));return;
    }
    here.replaceChildren();
  }
  const d=revisionData;
  const h=node("div",undefined,"revision-title");
  h.append(node("h1","观典防务 · 年报更正","deskTitle"),
    button("历年趋势 ↗","textbtn rev-series",()=>{
      trendTab=2;trendReturn="revision";versionIndex=1;metric=metrics[0];activeYear=2022;switchView("trend");
    }));
  const when=node("div",undefined,"rev-when");
  when.append(node("span",d.versions.original.date.replaceAll("-",".")+" 更正前　/　"+d.versions.corrected.date.replaceAll("-",".")+" 更正"),
    button("打开更正后年报 →","textbtn open-corrected",e=>openReport("corrected","funds",e.currentTarget)));
  here.append(h,when);
  const {panes}=chapters(here,["更正对照","现金为何变少","逐项核对"],{name:"年报更正",initial:revPane,onChange:i=>revPane=i});
  compareRevisions(d,panes[0],false);compareRevisions(d,panes[1],true);allChecks(d,panes[2]);
  reveal(h);reveal(when,70);
}

