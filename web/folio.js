"use strict";

let folioOrigin="upload", folioIndex=0, folioChapter="";
const chapterTitles={finance:"财务概况",funds:"资金复核",reliability:"报表可靠性",safety:"资金安全性",risk:"风险线索"};

function makeReport(file,data){
  return {...data,sourceFile:file,name:data.name||file.name,url:file.publicSF?"./reports/sf":URL.createObjectURL(file),
    marks:new Map(),notes:new Map(),filter:"",scope:"全部范围"};
}

function folioLink(origin){
  const link=button("","folio-entry",()=>openFolio(origin));
  link.append(node("i",undefined,"fold-icon"),node("strong","年报分析总览"),node("span","展开  →"));
  return link;
}


function updateFolioLinks(){
  const preview=view==="trend"&&trendTab<2&&!uploading&&trendFiles.length;
  const ready=userMode&&reports[0]&&!parsing&&!uploadError&&view!=="revision";
  const origin=view==="summary"?folioOrigin:view==="trend"?(preview?"trend":null):ready?"upload":null;
  const side=el("sideFolio");side.hidden=!origin;side.onclick=()=>openFolio(origin);
  const host=el("trendFolio");host.replaceChildren();if(preview)host.append(folioLink("trend"));
}
function openFolio(origin){
  if(origin==="upload"&&canGuide()){folioChapter="";goStep(3);return}
  if(!origin)return;
  if(view!=="summary"||origin!==folioOrigin)folioIndex=origin==="upload"?activeReport:0;
  folioOrigin=origin;
  folioChapter="";
  switchView("summary");
  el("memorial").focus({preventScroll:true});
}

function returnToWork(){
  if(folioOrigin==="trend"){switchView("trend");return;}
  userMode=true;
  cover=false;
  switchView("funds");
}

function displayMoney(amount){
  const magnitude=Math.abs(amount);
  const scale=magnitude>=1e8?1e8:magnitude>=1e4?1e4:1;
  const suffix=scale===1e8?"亿元":scale===1e4?"万元":"元";
  return (amount/scale).toLocaleString("zh-CN",{maximumFractionDigits:2})+suffix;
}

function uniqueGroupItem(report,label){
  const found=report.items.filter(x=>x.scope==="合并"&&x.label===label);
  if(found.length!==1||!Object.hasOwn(units,found[0].unit))return;
  return found[0];
}

// 折页、侧栏与线索页按同一规则计数。缺项是一条待查线索，不按受影响的等式重复计数。
function evidenceState(r){
  const pass=[],gap=[],paused=[];
  for(const t of r.flow.tests)(t.ok===true?pass:t.ok===false?gap:paused).push(t);
  const marked=Array.from(r.marks.values()).filter(x=>x==="有疑问").length;
  const check=!!r.items.length&&!!(gap.length||paused.length||r.original||r.supplement);
  const lines=r.insights.risk.length+Number(!!r.edition)+Number(check)+Number(!!r.study?.flags.length);
  const count=lines+marked;
  const flow=!r.items.length?"待填金额":gap.length?gap.length+" 项差额":paused.length?paused.length+" 项暂停":pass.length+" / "+r.flow.tests.length;
  const three=!gap.length&&paused.length&&paused.every(t=>t.three)?
    (paused.every(t=>t.three.matches)?"经营、投资和筹资合计与年报一致":"经营、投资和筹资合计与年报有差额"):"";
  const hint=three||(!r.items.length?"需对照原件录入":gap.length?"核对现金流量差额":paused.length?"现金流量表有金额未确认":"现金流计算与年报一致");
  return {pass,gap,paused,check,marked,lines,count,flow:three?"待查汇率":flow,hint,three};
}
function reportHeading(r){
  const e=evidenceState(r);
  if(!r.items.length)return "请按年报手动填写金额";
  if(e.gap.length)return "金额对不上，先看原文";
  if(e.three)return e.three;
  if(e.paused.length)return "有金额未确认，请核对原文";
  if(e.marked)return "有 "+e.marked+" 项标记了疑问";
  return "金额能对上，还要核对表名和年份";
}
function reportChapters(r){
  const item=label=>uniqueGroupItem(r,label);
  const money=item("货币资金"), cashEnd=item("期末现金及现金等价物余额");
  const main=item("营业收入")||item("营业总收入")||item("资产总计");
  const value=x=>displayMoney(Number(x.value)*units[x.unit]);
  const e=evidenceState(r);
  const assets=item("流动资产合计"),liabilities=item("流动负债合计");
  const hasRatio=assets&&liabilities&&assets.unit===liabilities.unit&&Number(liabilities.value)>0;
  const ratio=hasRatio?(Number(assets.value)/Number(liabilities.value)).toFixed(2)+" 倍":"待核对";
  const riskNote=e.marked?e.lines+" 条线索，"+e.marked+" 项疑问":e.count?"点击查看原因":"暂未发现需核查的项目";
  return [
    ["finance",main?value(main):cashEnd?value(cashEnd):"查看原表",main?"合并"+main.label:cashEnd?"期末现金及现金等价物":"主要金额待核实"],
    ["funds",money?value(money):r.original?"集团与公司":cashEnd?"查看年报":"待填金额",money?"期末货币资金":r.original?"核对两列金额":"查看现金流量表"],
    ["reliability",e.flow,e.hint],
    ["safety",r.cashScope?displayMoney(Number(r.cashScope.reserve)):ratio,r.cashScope?"受限货币资金":hasRatio?"流动资产 ÷ 流动负债":"核对流动资产及负债"],
    ["risk",e.count?e.count+" 项":"查看年报",riskNote]
  ];
}


function openChapter(id){
  folioChapter=id;
  if(view==="journey")switchView("summary");else renderFolio();

  el("chapterTitle").focus({preventScroll:true});
}

function renderFolio(){
  const host=el("memorial");
  host.replaceChildren();

  const options=folioOrigin==="trend"?trendFiles:reports.filter(Boolean);
  const report=options[folioIndex];
  const bar=node("div",undefined,"deskbar memorial-bar");
  const back=folioChapter?()=>openFolio(folioOrigin):returnToWork;
  const label=folioChapter?"年报分析总览":folioOrigin==="trend"?"多年趋势":"资金复核";
  bar.append(button("← "+label,"textbtn",back));
  if(options.length>1){
    const select=node("select");
    select.setAttribute("aria-label","选择总览年报");
    options.forEach((r,i)=>select.add(new Option((i+1)+" · "+r.name,i)));
    select.selectedIndex=folioIndex;
    select.onchange=()=>{folioIndex=select.selectedIndex;if(folioOrigin==="upload")activeReport=folioIndex;renderFolio();};
    bar.append(select);
  }else if(report)bar.append(node("span",report.name));

  if(!folioChapter)bar.append(button("一页复核单 ↗","textbtn memo-entry",()=>memoPreview(report)));
  const company=report.issuer||report.name;
  const year=report.year;
  const period=year?year+" 年度":"年度待确认";
  host.append(bar);
  if(folioChapter){
    const detail=node("div",undefined,"chapter-body");
    const title=node("h1",chapterTitles[folioChapter],"deskTitle");
    title.id="chapterTitle";title.tabIndex=-1;
    host.append(title,detail);
    if(report)bar.append(folioOrigin==="upload"&&canGuide()?button("下一步 · 导出复核单 →","textbtn jr-folio-print",()=>memoPreview(report)):button("打开原件 ↗","textbtn",()=>filePage(report,1)));
    if(folioChapter==="finance")reportFinance(report,detail);
    else if(folioChapter==="funds")report.items.length?overview(report,detail):emptyReading(detail,report);
    else{

      renderReportInsights(detail,report,folioChapter);
    }

    reveal(detail);
    return;
  }
  const heading=node("div",undefined,"memorial-heading");
  heading.title=company;
  heading.append(node("p",period+" · "+reportHeading(report),"chapter-company"),node("h1",company));
  host.append(heading);
  appendBook(host,report);
  const foot=node("div",undefined,"memorial-foot");
    const note=report.items.length?"已记录 "+report.marks.size+" / "+report.items.length+" 项复核意见。金额、期间及单位请对照原页。":report.limitations.at(-1);
    foot.append(node("p",note));
    if(folioOrigin==="upload"&&report.study?.rows?.cash)foot.append(button("资金解读 →","textbtn",()=>openSection("study")));
    foot.append(button("查看多年趋势 →","textbtn",()=>{
      trendTab=0;
      if(folioOrigin==="upload")addReport(report);
      switchView("trend");
    }));
  host.append(foot);
  reveal(heading);
  reveal(foot,180);
}

function financeTable(labels){
  const table=node("table",undefined,"finance-table");
  const row=table.createTHead().insertRow();
  for(const label of labels)row.append(node("th",label));
  return table;
}

function addAmount(row,content){
  const cell=row.insertCell();
  cell.dataset.label=row.closest("table").tHead.rows[0].cells[cell.cellIndex].textContent;
  cell.append(content);
}

function reportFinance(report,host){
  if(!report.items.length){
    host.append(node("p",report.limitations.at(-1)));
    return;
  }
  const filter=node("select");filter.setAttribute("aria-label","选择报表");
  const opts=["全部报表",...new Set(report.items.map(x=>x.section))];
  for(const option of opts)filter.add(new Option(option,option));
  const band=node("div",undefined,"finance-filter");
  band.append(filter,node("span","金额由网站自动识别，点科目可核对年报原文。","viewnote"));
  const title=node("div",undefined,"statement-row statement-head");
  title.append(node("span","科目及出处"),node("span","本年金额"),node("span","上年金额"));
  host.append(band,title);
  const pager=pages(host,[],{label:"报表金额"});
  function draw(){
    pager.set(report.items.filter(x=>filter.selectedIndex===0||x.section===filter.value).map(x=>{
      const row=button("","statement-row",()=>filePage(report,x.page,x));
      const heading=node("span",x.label+" ↗");
      heading.append(node("small",x.section+" · "+x.page+" 页 · "+x.unit));
      row.append(heading,node("span",cash(x.value)),node("span",x.comparison==null?"—":cash(x.comparison)));
      return row;
    }));
  }
  filter.onchange=draw;draw();
}


function appendBook(host,report){
  const book=node("div",undefined,"concertina");
  const cover=node("div",undefined,"memorial-cover");
  cover.append(node("strong","年报分析总览"),node("i","阅证"));
  book.append(cover);
  const chapters=reportChapters(report);
  for(const [i,[id,figure,note]] of chapters.entries()){
    const leaf=button("","fold-leaf",()=>openChapter(id));
    leaf.style.setProperty("--leaf",i);
    leaf.dataset.chapter=id;
    leaf.setAttribute("aria-label",chapterTitles[id]+"，"+note+"，"+figure);
    const arrow=node("span","↗","leaf-arrow");arrow.setAttribute("aria-hidden","true");
    leaf.append(node("span",chapterTitles[id],"leaf-title"),node("strong",figure),node("small",note),arrow);
    book.append(leaf);
  }
  host.append(book);
}
