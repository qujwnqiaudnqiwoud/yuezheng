"use strict";

/* 复核单在本页组成。网页、离线文件与打印件共用同一份数据，不读取 API 配置。 */
function fileMemo(report,includeNote=false){
  const get=k=>uniqueGroupItem(report,k);
  const a=get("货币资金"),b=get("期末现金及现金等价物余额");
  const tests=report.flow?.tests||[], same=tests.filter(t=>t.ok===true), blocked=tests.filter(t=>t.ok===null), diff=tests.filter(t=>t.ok===false);
  const queries=[...report.marks].filter(([,s])=>s==="有疑问").map(([x])=>x);
  const viewed=[...report.marks.values()].filter(s=>s==="已核对").length;
  const complete=report.items.length>0&&viewed===report.items.length;
  const hit=diff[0]||blocked[0],issue=queries[0];
  const codes=list=>list.map(cashCheckName).join("、");
  const status=diff.length?"有金额对不上":issue?"有已标记的疑问":blocked.length||!tests.length?"有数据待确认":complete?"计算与年报一致":"待核对原文";
  const summary=tests.length?same.length+" 项相符，"+diff.length+" 项有差额，"+blocked.length+" 项待确认。":"尚无可用的合并现金流量表复算结果。";
  const line=tests.length&&blocked.length===tests.length?"缺少核对所需的金额。请先核对合并表的范围、金额列和单位。":hit?cashCheckName(hit)+"　"+(hit.ok===null?compactText(hit.reason,45):"差额 "+cash(hit.gap)+" "+hit.unit+(hit.precision?"。"+hit.precision.label+"。"+(hit.disclosure?"说明见第 "+hit.disclosure.page+" 页。":""):"，请核对金额与正负号。")):
    issue?"已记录 "+queries.length+" 项疑问，先查第 "+issue.page+" 页的"+issue.label+"。":
    !tests.length?"没找到可核对的现金流量表。":"合并现金流量表 "+tests.length+" 项复算均相符。"+(complete?"请独立核实资金的使用限制。":"仍须核实金额列及范围。");
  const rows=["货币资金","经营活动现金净额","投资活动现金净额","筹资活动现金净额","汇率影响","期末现金及现金等价物余额"].map(label=>{
    const x=get(label);
    return x?[label,sourceDigits(x.value)+" "+x.unit,report.original?.pages?.[x.headerPage-1]||x.headerPage||"待核",report.original?.pages?.[x.page-1]||x.page]:[label,"未确认","—","—"];
  });
  const check=[same.length?codes(same)+" 相符":"",diff.length?codes(diff)+" 有差额":"",blocked.length?codes(blocked)+" 待确认":""].filter(Boolean).join("，");
  let why="货币资金与期末现金及现金等价物的金额不全或单位不同，暂时无法比较。";
  if(a&&b&&a.unit===b.unit){
    const gap=signedDifference(b.value,a.value);
    if(gap!==null)why="货币资金减期末现金及现金等价物为 "+cash(gap)+" "+a.unit+"。"+(gap.startsWith("−")?"请查现金构成及存放同业等项目。":"请查附注中现金的构成和使用限制，差额不一定全是受限资金。");
  }
  const whom=issue?"第 "+issue.page+" 页，"+issue.section+"的"+issue.label+"。":"";
  let next=hit?(!diff.length?"回查合并现金流量表的缺项、表头与单位。空白不自动补零。":"按原行重算有差额的项目，复核正负号和单位。"):"按表头和原行核对金额出处，结合银行回函和合同确认使用限制。";
  if(issue)next=whom+(includeNote&&report.notes.get(issue)?compactText(report.notes.get(issue).replace(/\s+/g," ").trim(),60):"请打开底稿核实人工疑问。");
  const todo=report.items.length-viewed-queries.length;
  const points=report.items.length?reviewTopics(report):[];
  const flagged=points.find(x=>["交由负责人复核","需补充证据"].includes(report.followUp?.[x.id]));
  const lead=flagged||points.find(x=>report.followUp?.[x.id])||points[0];
  const decision=lead?report.followUp?.[lead.id]||"待复核":"";
  if(lead&&!issue)next=lead.advice;
  if(lead&&report.supplement)why=lead.reason;
  const follow=lead?compactText(lead.title,24)+" · "+decision+"。"+(points.length>1?"其余见底稿。":""):"";
  return {
    issuer:compactText(report.issuer||"报告主体待确认",38),year:report.year||"年度待核",tag:report.original?"年报节选 · 页码按全文":"上传年报 · 合并报表",
    status:flagged?decision:status,line,subject:"合并报表金额",rows,summary,check:check?check+"。":"尚无可复算项目。",
    why,next,
    source:follow+report.items.length+" 项金额中，"+viewed+" 项已核，"+queries.length+" 项有疑问，"+todo+" 项待核。"+(issue?"仅列首项疑问，详见底稿。":""),
    id:"SHA-256　"+report.fingerprint,allowNote:!!(issue&&report.notes.get(issue)),
    disclaimer:"金额由网站读取，缺行、重复或范围不清时请查年报。本单仅供复核，不构成审计意见。"
  };
}
function memoDocument(d){
  const sheet=node("article",undefined,"yz-sheet");
  const top=node("div",undefined,"yz-top");
  top.append(node("b","阅证"),node("span","资金复核单"),node("small",d.year+"　/　"+d.tag));
  const name=node("h1",d.issuer);
  const decision=node("div",undefined,"yz-decision");
  decision.append(node("b",d.status),node("span",d.line));
  sheet.append(top,name,decision,node("h3",d.subject));
  const table=node("table");
  const tr=table.createTHead().insertRow();
  for(const text of ["项目","金额及单位","表头页","金额页"])tr.append(node("th",text));
  const tbody=table.createTBody();
  for(const row of d.rows){
    const tr=tbody.insertRow();
    for(const x of row)tr.insertCell().textContent=x;
  }
  sheet.append(table,node("p",d.summary,"yz-result"),node("p",d.check,"yz-check"));
  const list=node("dl");
  for(const [k,v] of [["复核依据",d.why],["下一步",d.next],["记录范围",d.source]]){
    list.append(node("dt",k),node("dd",v));
  }
  const foot=node("div",undefined,"yz-end");
  foot.append(node("p",d.disclaimer),node("small",d.id));
  const sign=node("div",undefined,"yz-sign");
  for(const text of ["经办","复核","日期"])sign.append(node("span",text+"　________________"));
  sheet.append(list,sign,foot);
  return sheet;
}

const memoCSS=`
@page{size:A4 portrait;margin:15mm 17mm}
.yz-sheet,.yz-sheet *{box-sizing:border-box;text-shadow:none;color:#111;letter-spacing:normal}
.yz-sheet{width:176mm;background:#fff;display:block;text-align:left;font:11pt/1.55 "Songti SC","SimSun","STSong",serif;font-variant-numeric:tabular-nums}
.yz-sheet .yz-top,.yz-sheet .yz-sign{display:flex;align-items:center}
.yz-sheet .yz-top{gap:16px;padding-bottom:2.5mm;border-bottom:2px solid #111}
.yz-sheet .yz-top b{font:900 20pt/1.1 "Songti SC","SimSun",serif;letter-spacing:.08em}
.yz-sheet .yz-top span{font-size:12pt;border-left:1px solid #333;padding-left:14px;letter-spacing:.16em}
.yz-sheet .yz-top small{margin-left:auto;font-size:10.5pt}
.yz-sheet h1{margin:6mm 0 3mm;font:700 19pt/1.3 "SimHei","Heiti SC","Songti SC",serif;overflow-wrap:anywhere}
.yz-sheet .yz-decision{display:flex;align-items:center;gap:15px;padding:2.5mm 0 4mm;border-bottom:1px solid #111}
.yz-sheet .yz-decision b{font:600 12pt "SimHei","Heiti SC",sans-serif;white-space:nowrap;padding:6px 9px;border:1.3px solid #111}
.yz-sheet .yz-decision span{font-size:11.5pt}
.yz-sheet h3{font:500 12pt/1.5 "SimHei","Heiti SC",sans-serif;margin:5.5mm 0 2mm}
.yz-sheet table{border-collapse:collapse;table-layout:fixed;width:100%;line-height:1.4}
.yz-sheet td,.yz-sheet th{border:1px solid #232323;text-align:center;padding:2mm 2.6mm;background:#fff;overflow-wrap:anywhere;font-size:10.5pt;vertical-align:middle}
.yz-sheet th{font-family:"SimHei","Heiti SC","SimSun",serif;font-weight:500}
.yz-sheet tr>:first-child{text-align:left;width:35%}
.yz-sheet tr>:nth-child(2){width:37%;text-align:right}
.yz-sheet td:nth-child(2){font-family:"Times New Roman","SimSun","Songti SC",serif;font-size:11pt}
.yz-sheet p{margin:0;font:11pt/1.5 "Songti SC","SimSun",serif}
.yz-sheet .yz-result{margin:4mm 0 1mm;font-weight:bold}
.yz-sheet .yz-check{font-size:10.5pt}
.yz-sheet dl{margin:5mm 0 0;display:grid;grid-template-columns:22mm 1fr;align-items:start;gap:3mm 1mm;padding-top:4mm;border-top:1px solid #111}
.yz-sheet dt{font:500 11pt/1.52 "SimHei","Heiti SC",sans-serif}
.yz-sheet dd{margin:0;font:11pt/1.52 "Songti SC","SimSun",serif;overflow-wrap:anywhere}
.yz-sheet .yz-sign{justify-content:space-between;gap:5mm;margin:10mm 0 6mm;font-size:10pt}
.yz-sheet .yz-end{padding-top:3.5mm;border-top:1px solid #333;font-size:9.5pt}
.yz-sheet .yz-end p{font-size:10pt}
.yz-sheet .yz-end small{display:block;font:9pt/1.55 Menlo,Consolas,monospace;margin-top:2mm;overflow-wrap:anywhere}
`;
function memoHTML(sheet){
  return '<!doctype html><html lang="zh-CN"><meta charset="UTF-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta http-equiv="Content-Security-Policy" content="default-src \'none\';style-src \'unsafe-inline\'">'+
    '<title>阅证 · 资金复核单</title><style>'+memoCSS+
    'body{margin:0}@media screen{body{background:#edeae2;margin:3vw}.yz-sheet{margin:0 auto;box-sizing:content-box;padding:14mm 16mm;box-shadow:0 4px 24px #56422624}}'+
    '@media screen and (max-width:860px){.yz-sheet{font-size:14px;width:auto;padding:6vw}.yz-sheet .yz-top,.yz-sheet .yz-sign,.yz-sheet .yz-decision{flex-wrap:wrap;gap:8px}.yz-sheet .yz-top small{margin-left:0}.yz-sheet td,.yz-sheet th{padding:4px 2px;font-size:12px}.yz-sheet td:nth-child(2){font-size:12px}.yz-sheet dl{grid-template-columns:1fr;gap:6px}.yz-sheet dt{margin-top:8px}.yz-sheet h1{font-size:20px}}'+
    '</style><body>'+sheet.outerHTML+'</body></html>';
}

function memoPreview(report){
  const body=paper("一页复核单","memo-paper",true);
  const layout=node("div",undefined,"memo-layout");
  const preview=node("div",undefined,"memo-preview");
  preview.setAttribute("aria-hidden","true");
  const panel=node("div",undefined,"memo-details");
  const head=node("strong"),summary=node("p"),purpose=node("p");
  const tick=node("input");tick.type="checkbox";tick.id="includeMemoNote";
  const option=node("label",undefined,"memo-permission");
  option.append(tick,document.createTextNode("附上首条人工疑问的备注（限 60 字）"));
  const foot=node("div",undefined,"memo-controls");
  const save=button("保存离线版 ↓","textbtn memo-save",()=>{
    const blob=new Blob([memoHTML(sheet)],{type:"text/html;charset=UTF-8"});
    const url=URL.createObjectURL(blob),a=node("a");a.href=url;
    a.download="阅证_资金复核单_"+data.year+"_"+report.fingerprint.slice(0,8)+".html";
    a.click();setTimeout(()=>URL.revokeObjectURL(url),10000);
    save.textContent="再次保存 ↓";
  });
  const print=button("打印 / 存 PDF","primary memo-print",()=>window.print());
  const zoom=button("逐项阅读 ↗","textbtn memo-text",()=>{
    const rows=data.rows.map(([label,value,ht,pg])=>{
      const line=node("div",undefined,"flow-test");
      line.append(node("b",label),node("p",value+(pg==="—"?"":(ht==="附注"?"　附注第 "+pg+" 页":"　表头 "+ht+" 页 · 金额 "+pg+" 页"))));
      return line;
    });
    for(const s of [data.summary+" "+data.check,data.why,data.next,data.source,data.id,data.disclaimer]){
      rows.push(node("div",s,"paragraph"));
    }
    records(data.issuer,rows,data.status+" · "+data.year+" 年报");
  });
  const printer=node("div",undefined,"memo-print-host");
  printer.setAttribute("aria-hidden","true");
  const style=node("style");style.textContent=memoCSS;
  printer.append(style);document.body.append(printer);
  head.className="memo-status";
  panel.append(head,summary,purpose,option,zoom);
  preview.append(node("div",undefined,"memo-facsimile"));
  layout.append(preview,panel);
  foot.append(save,print);
  body.append(layout,foot);
  let data,sheet,copy;
  function fit(){
    if(!preview.isConnected||!preview.clientWidth||!copy?.offsetHeight)return;
    const pad=preview.clientWidth*.08;
    const scale=Math.min((preview.clientWidth-pad)/(copy.offsetWidth+104),(preview.clientHeight-16)/(copy.offsetHeight+110));
    const page=preview.firstChild;
    page.style.transform="translate(-50%,-50%) scale("+Math.max(.04,scale)+")";
    page.style.visibility="visible";
  }
  function show(){
    data=fileMemo(report,tick.checked);
    sheet=memoDocument(data);
    copy=sheet.cloneNode(true);preview.firstChild.replaceChildren(copy);
    head.textContent=data.status;
    summary.textContent=data.line;
    purpose.textContent=data.why;
    option.hidden=!data.allowNote;
    printer.replaceChildren(style,sheet);
    save.textContent="保存离线版 ↓";
    fit();
  }
  tick.onchange=show;
  show();
  const observer=new ResizeObserver(fit);observer.observe(preview);observer.observe(preview.firstChild);
  const clean=()=>{observer.disconnect();printer.remove();};
  const watch=new MutationObserver(()=>{
    if(!layout.isConnected&&!dialogHistory.some(f=>f.children.includes(layout))){clean();watch.disconnect();}
  });
  watch.observe(body,{childList:true});
  el("modal").addEventListener("close",()=>{clean();watch.disconnect();},{once:true});
  requestAnimationFrame(fit);
}
