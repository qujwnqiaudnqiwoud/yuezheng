"use strict";

/* 将服务器用于复算的行、列及检查结果直接显示给复核人。网页只格式化金额。 */
const cashCheckNames=["本年现金变化","本年末余额","上年现金变化","上年末余额","年初对上年末"];
function cashCheckName(t){
  return cashCheckNames[Number(t.code.slice(1))-1]||t.title;
}
function reviewFlow(source,report,initial){
  const tbody=paper("现金流核对","trace-sheet",true);
  const heading=tbody.firstChild;
  const places=cashCheckNames;
  const short=["本年增减","本年末","上年增减","上年末","年初核对"];
  const rownames=["期初余额","经营现金流","投资现金流","筹资现金流","汇率影响","净增加额","期末余额"];
  const status=t=>t.ok===false?"有差额":t.ok===true?"相符":"缺数据";
  const selected=source.tests.find(t=>t.code===initial)||source.tests.find(t=>t.ok===false)||source.tests.find(t=>t.ok===null)||source.tests[0];
  const tabs=node("div",undefined,"rv-tabs");
  const meta=node("div",undefined,"rv-meta");
  const ledger=node("div",undefined,"rv-ledger");
  const ending=node("div",undefined,"rv-end");
  const memo=node("div",undefined,"rv-memo");
  const verdict=node("strong"), extra=node("span");
  const note=node("div",undefined,"rv-note");
  ending.setAttribute("role","status");
  ending.append(extra,verdict);memo.append(note);
  const reportName=(report.issuer||report.name)+(report.year?"　"+report.year+" 年":"");
  const open=(r,prior,amount)=>{
    filePage(report,r.page,{...r,value:amount,compareColumn:prior,periodLabel:true});
  };
  const buttons=source.tests.map((t,i)=>{
    const b=button("","rv-pick",()=>show(i,true));
    b.dataset.code=t.code;
    b.dataset.state=t.ok===false?"gap":t.ok===null?"pause":"equal";
    b.append(node("span",short[i]),node("strong",places[i]),node("small",status(t)));
    b.setAttribute("aria-label",places[i]+"，"+status(t));
    tabs.append(b);return b;
  });
  tbody.append(tabs,meta,ledger,ending,memo);
  function show(i,animate=false,full=false){
    const t=source.tests[i];
    buttons.forEach((b,k)=>{
      b.setAttribute("aria-pressed",i===k);
      if(!source.tests[k].three)return;
      const showThree=k!==i||!full;
      b.dataset.state=showThree?"three":"pause";
      b.querySelector("small").textContent=showThree?(source.tests[k].three.matches?"合计相符":"有差额"):"缺数据";
      b.setAttribute("aria-label",places[k]+(showThree?"，现金来源核对，完整公式缺数据":"，完整公式缺数据"));
    });
    const alt=!full&&t.three;
    heading.textContent=alt?"现金来源核对 · "+(i===0?"本年":"上年"):places[i]+" · "+status(t);
    const context=node("span",reportName+" · 合并报表");
    context.title=context.textContent;
    const rule=button("怎么算的 ↗","textbtn rv-rule",()=>{
      const a=node("article",undefined,"docitem");
      a.append(node("strong",places[i]+"怎么算？"),node("p",i===4?
        "本年初余额减去上年末余额。如果不相等，先查年报有没有更正上年的数字，或调整年初余额。":
        i%2===0?"经营、投资、筹资的现金净额加上汇率影响，应该等于年报中的现金净增加额。计算时保留负号。":"年初余额加上这一年现金的净增加额，应该等于年末余额。"));
      const b=node("article",undefined,"docitem");
      b.append(node("strong","核对了哪些金额"),node("p","仅使用合并报表金额。遇到空白、重复行或不确定的单位，就暂停相关计算。"));
      const sources=[];
      if(i===0||i===2){
        const example=node("article",undefined,"docitem");
        example.append(node("strong","正数表示收到的多，负数表示付出的多"));
        for(const text of ["经营活动看日常生意，比如收货款、付材料款和发工资。","投资活动看买卖资产，比如买设备花钱、卖设备收钱。","筹资活动看筹钱和还钱，比如借款收到钱，还本金、付利息或分红时付钱。"]){
          example.append(node("p",text));
        }
        sources.push(example);
      }
      if(t.three){
        const c=node("article",undefined,"docitem");
        c.append(node("strong","现金来源核对"),node("p","把经营、投资、筹资的现金净额相加，与年报中的现金净增加额比较。两者相等，也不能认定汇率影响为零。"));
        records("这些数字怎么算",[c,...sources,a,b]);
      }else records("这些数字怎么算",[a,...sources,b]);
    });
    const unitsHere=[...new Set(t.terms.map(v=>source.rows[v.row]?.unit).filter(Boolean))];
    const shownUnit=t.unit||(unitsHere.length===1 && unitsHere[0]!=="待确认"?unitsHere[0]:null);
    meta.replaceChildren(context,node("b",shownUnit||"核对单位"),rule);
    ledger.replaceChildren();
    const sourceLines=alt?t.terms.filter(term=>term.row!==4):t.terms;
    for(const [j,term] of sourceLines.entries()){
      const prior=term.side==="comparison";
      const r=source.rows[term.row], last=j===sourceLines.length-1;
      const originalPage=r&&(report?.original?.pages[r.page-1]||r.page);
      const amount=r?.[term.side];
      const title=(i===4?(prior?"上年末":"本年初"):rownames[term.row]);
      const missing=report?.skipped?.find(z=>z.title==="合并现金流量表 · "+term.label);
      const row=button("","rv-line");
      row.dataset.label=String(term.row);
      row.dataset.column=term.side;
      row.dataset.target=last;
      row.dataset.problem=!!term.issue;
      row.append(node("span",last?(i===4?"−":"年报"):j?"＋":"","rv-sign"),node("span",title,"rv-name"));
      if(amount==null){
        row.append(node("b",term.issue||"未确认"),node("small",missing?missing.page+" 页 ↗":"待查"));
        if(missing)row.onclick=()=>filePage(report,missing.page);
        else row.disabled=true;
      }else{
        row.append(node("b",sourceDigits(amount)+(shownUnit?"":" "+r.unit)),node("small",originalPage+" 页 ↗"));
        row.setAttribute("aria-label",title+"，"+(prior?"比较期":"本期")+" "+sourceDigits(amount)+r.unit+"，查看第"+originalPage+"页原文");
        row.onclick=()=>open(r,prior,amount);
      }
      row.lastChild.dataset.short=row.lastChild.textContent.replace(" 页 ","");
      ledger.append(row);
    }
    ending.dataset.state=buttons[i].dataset.state;
    extra.textContent=t.ok==null?(shownUnit?"缺少必需金额":"金额待确认"):(i===4?"本年初 ":"复算 ")+sourceDigits(t.recomputed);
    verdict.textContent=t.ok===null?"暂不算差额":"差额 "+sourceDigits(t.gap);
    let guidance;
    if(t.ok===null){
      const how=t.reason.includes("单位")?"先核对各页单位。":t.reason.includes("不唯一")?"核对表头，排除重复行。":"回查原页，留空不补零。";
      guidance=(t.faults?.[0]||t.reason).replace(" ","")+(t.faults?.length>1?"等 "+t.faults.length+" 处。":"。")+how;
    }else if(t.ok===false){
      guidance=i===4?"期初和上年末不同。查重述、期初调整及表头。":"先核对单位、正负号和年份，再看是否有四舍五入。";
    }else if(i===4)guidance="两笔金额相同。点开上、下两行，分别核对所属期间。";
    else if(t.code==="U02"&&source.tests[0].ok!==true)guidance="年末余额能对上，现金增加或减少的原因仍待核实。";
    else guidance="金额能对上。点金额核对原文的表名和年份。";
    if(alt){
      ending.dataset.state=alt.matches?"equal":"gap";
      extra.textContent="现金流合计 "+sourceDigits(alt.total);
      verdict.textContent="差额 "+sourceDigits(alt.gap);
      guidance=alt.matches?"经营、投资、筹资合计与年报一致。汇率影响仍待确认。":"差额原因待查，不能直接认作汇率影响。";
    }
    note.textContent=guidance;
    memo.replaceChildren(note);
    if(t.three)memo.append(button(alt?"看含汇率的公式 →":"现金来源核对 →","textbtn rv-switch",()=>show(i,true,!full)));
    if(t.precision)memo.append(button("看四舍五入影响 ↗","textbtn precision-open",()=>precisionPaper(t,report)));
    if(t.ok===null&&t.faults?.length>1)memo.append(button("缺哪些数据 ↗","textbtn",()=>notePaper("暂停原因",t.faults.join("\n"))));
    if(animate)turnPaper(ledger);
  }
  show(source.tests.indexOf(selected));
}

function cashScopeView(r,initial=0){
  const b=r.cashScope;
  if(!b)return;
  const content=paper("现金怎么比货币资金还多？","scope-proof",true);
  const tabs=node("div",undefined,"cs-tabs");
  const head=node("div",undefined,"cs-head");
  head.append(node("span","贵州茅台 · 2024 年末　合并口径"),node("span","单位　元"));
  const rows=node("div",undefined,"cs-rows");
  const tail=node("div",undefined,"cs-end");
  tail.setAttribute("role","status");
  const concepts=[
    {title:"现金构成",heading:"期末余额由哪些项目组成？",action:"查受限存款",lines:[
      ["现金","cash",117],["其中　存放同业","peers",117,"part"],["加　现金等价物","equiv",117],
      ["期末现金及现金等价物","end",68,"total"],["对照　货币资金","money",58]
    ],sum:"两表相差 "+cash(b.endLessMoney)+" 元",note:"存放同业已计入现金，不能再加一次。两张表统计的内容不同，差额不能当作受限存款。"},
    {title:"受限分类",heading:"受限存款分别列在哪些科目？",action:"看现金明细",lines:[
      ["货币资金","money",86],["其中　法定准备金","reserve",86,"part"],["拆出资金项下受限同业存款","fixed",86],
      ["两项受限资产合计","restricted",103,"total"]
    ],sum:"受限货币资金 "+cash(b.reserve)+" 元",note:"第 103 页的合计还包括拆出资金。只查货币资金时，不能把两项都扣掉。"},
  ];
  const choices=concepts.map((c,i)=>{
    const buttonEl=button(c.title,"cs-tab",()=>draw(i,true));tabs.append(buttonEl);return buttonEl;
  });
  function draw(i,motion=false){
    const c=concepts[i];content.firstChild.textContent=c.heading;
    choices.forEach((v,k)=>v.setAttribute("aria-pressed",String(k===i)));
    rows.replaceChildren();
    for(const [label,key,n,cls]of c.lines){
      const line=n?button("","cs-row",()=>{
        const actual=r.items.find(x=>x.page===n&&x.scope==="合并"&&x.value===b[key]);
        filePage(r,n,actual||{value:b[key],label,unit:b.unit,section:"合并报表附注",excerpt:label+"　"+cash(b[key]),amountOnly:true});
      }):node("div",undefined,"cs-row");
      if(cls)line.classList.add("cs-"+cls);
      line.dataset.key=key;
      line.append(node("span",label),node("b",cash(b[key])),node("small",n?n+" 页 ↗":"复算"));
      line.lastChild.dataset.short=line.lastChild.textContent.replace(" 页 ","");
      rows.append(line);
    }
    const lead=node("div",undefined,"cs-conclusion");lead.append(node("strong",c.sum),button(c.action+" →","textbtn cs-next",()=>draw((i+1)%concepts.length,true)));

    tail.replaceChildren(lead,node("div",c.note,"cs-comment"));
    if(motion)turnPaper(rows);
  }
  content.append(tabs,head,rows,tail);
  draw(initial);
}
