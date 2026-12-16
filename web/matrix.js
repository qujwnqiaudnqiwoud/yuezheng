"use strict";
function columnView(r){
  const other=r.companyCheck.scope;
  const body=paper("合并与公司列对照","matrix-paper",true);
  let which="合并";
  const names=["期初余额","经营净额","投资净额","筹资净额","汇率影响","净增加额","期末余额"];
  const choices=r.flow.rows.map((x,i)=>x?.matrix?i:null).filter(i=>i!==null);
  if(!choices.length){records("请确认各列的年份和报表范围",skippedEntries(r),"这张表有四列，还无法确定哪两列是集团的本年和上年金额。");return}
  const top=node("div",undefined,"mx-intro");
  const origin=node("span");
  const select=node("select");
  select.setAttribute("aria-label","选择并排查看的科目");
  [...choices].reverse().forEach(i=>select.add(new Option(names[i],i)));
  const cols=node("div",undefined,"mx-columns");
  const result=node("div",undefined,"mx-result");
  const explain=node("div",undefined,"mx-detail");
  const focus=node("span"),score=button("","textbtn mx-score",openChecks);
  const reason=node("p");
  const strip=node("div",undefined,"mx-scope");
  const switches=[...new Set(["合并",other])].map(s=>{
    const b=button("看"+s,"mx-side",()=>{which=s;draw(true)});b.dataset.view=s;
    strip.append(b);return b;
  });
  explain.append(focus,score);
  result.append(strip,explain);
  reason.className="mx-equation";reason.setAttribute("role","status");
  const events=node("div",undefined,"mx-actions");
  const head=button("查表头","textbtn mx-proof",()=>{
    const item=r.flow.rows[Number(select.value)];
    filePage(r,item.headerPage,{heading:item.section,matrix:item.matrix});
  });
  const lines=button("金额出处","textbtn mx-lines",()=>readingPaper(r));
  const hint=node("span","点金额回到原页","mx-help");
  events.append(hint,head,lines);
  if(r.supplement)events.prepend(button("合并附注","textbtn mx-change",()=>supplementProof(r)));
  if(r.original){
    const url=node("a","年报全文 ↗","textbtn mx-origin");
    url.target="_blank";url.rel="noopener";url.href=r.original.url+"#page="+r.original.pages[0];events.append(url);
  }
  top.append(origin,select);
  body.append(top,cols,result,reason,events);
  select.onchange=()=>draw(true);
  function openChecks(){
    const group=which==="合并";
    const src=group?r.flow:r.companyCheck;
    const rows=src.tests.map(t=>{
      const row=node("div",undefined,"flow-test");
      const tag=t.ok===true?"相符":t.ok===false?"有差额":"暂停";
      row.append(node("strong",cashCheckName(t)+" · "+t.title+"　"+tag));
      if(t.ok===null)row.append(node("p",t.reason));
      else row.append(node("p",t.values.slice(0,-1).map(v=>"("+sourceDigits(v)+")").join(" ＋ ")+" − ("+sourceDigits(t.values.at(-1))+") ＝ "+sourceDigits(t.gap)+" "+t.unit));
      for(const q of t.pages)row.append(button("第 "+q+" 页 ↗","textbtn",()=>filePage(r,q)));
      return row;
    });
    records(which+"列核对结果",rows,group?"底稿使用合并列的金额。":"这里只比较两列，底稿仍用合并金额。");
  }
  function draw(anim=false){
    const i=Number(select.value),row=r.flow.rows[i];
    const header=r.matrices.find(h=>h.page===row.page);
    const opposite=r.items.filter(x=>x.matrix&&x.label===row.label&&x.page===row.page&&x.scope===other);
    const cells=header.columns.map((col,index)=>{
      const item=col.scope==="合并"?row:opposite.length===1?opposite[0]:null;
      const prior=item?.matrix.prior===index;
      const value=prior?item?.comparison:item?.matrix.current===index?item.value:null;
      const colBox=node("div",undefined,"mx-col");
      const name=String.fromCharCode(65+index);
      const y=node("span",name+"　"+col.year);
      const s=node("b",col.scope);
      const amount=button(value==null?"缺项":sourceDigits(value),"mx-number",()=>{
        filePage(r,item.page,{...item,value,compareColumn:prior});
      });
      amount.disabled=value==null;
      amount.setAttribute("aria-label","查看"+col.year+"年"+col.scope+names[i]+"原页");
      colBox.dataset.lit=col.scope===which;
      colBox.append(y,s,amount);
      return colBox;
    });
    cols.replaceChildren(...cells);
    for(const b of switches)b.setAttribute("aria-pressed",b.dataset.view===which);
    origin.textContent=(r.original?"节选 "+row.page+" · 全文 "+r.original.pages[row.page-1]:"PDF "+row.page)+" 页　/　"+row.unit;
    const tests=which==="合并"?r.flow.tests:r.companyCheck.tests;
    const count=tests.filter(t=>t.ok===true).length;
    const letters=header.columns.map((c,k)=>c.scope===which?String.fromCharCode(k+65):"").filter(Boolean);
    focus.textContent=letters.join(" ＋ ")+"　"+which+"列";
    score.textContent=count+" / 5 项相符 ↗";
    const gap=r.companyCheck.endDelta;
    reason.replaceChildren();
    if(gap!==undefined){
      const unit=r.flow.rows[6].unit;
      const loss=node("strong",sourceDigits(gap.replace(/^-/,""))+" "+unit);
      const match=r.companyCheck.absYi;
      const direction=gap==="0"?"两者期末相同":gap.startsWith("-")?"合并少":"合并多";
      reason.append(node("span",direction+" "),loss,node("span",match?"（约 "+match+" 亿元）":"。"));
      const detail=node("span",which==="合并"?"可换到公司列再算。":"正式底稿仍取合并列。","mx-remind");
      reason.append(detail);
    }else reason.textContent="缺少可比的期末余额。请核对原页。";
    if(anim&&!reduceMotion.matches){
      cells.filter(x=>x.dataset.lit==="true").forEach((x,j)=>x.animate([{transform:"translateY(5px)",opacity:.65},{transform:"none",opacity:1}],{duration:370,delay:52*j,easing:easeOut}));
      focus.animate([{opacity:.2,transform:"translateX(-5px)"},{opacity:1,transform:"none"}],{duration:390,easing:easeOut});
    }
    const allMatch=[r.flow,r.companyCheck].every(d=>d.tests.every(t=>t.ok===true));
    body.querySelector('h2').textContent=allMatch?"合并与公司列对照":"集团与公司对比";
  }
  draw();
}


async function supplementProof(r,trial=null){
  const body=paper(trial?"这笔钱与合并附注相符吗？":"合并现金及现金等价物构成","annex-paper",true);
  const root=node("section",undefined,"an-record");
  body.append(root);
  const task=taskProgress(root,"从第 209 页核对",["打开附注","核对表名","核对两年"]);
  let data,book;
  try{
    task.update(0,"确认同一份年报的附注与现金表。");
    data=r.supplement;
    if(!data||data.statement!==r.fingerprint)throw Error("附注与这份报表的来源不匹配。");
    task.update(1,"核对附注的金额单位、范围和两期列头。");
    if(data.note===r.fingerprint){book=r;}else{
    const origin="./reports/note";

    const pdf=await fetch(origin);
    if(!pdf.ok)throw Error("附注页暂时无法打开。");
    const bytes=await pdf.arrayBuffer();
    if(!root.isConnected)return;
    const digest=await crypto.subtle.digest("SHA-256",bytes);
    if(!root.isConnected)return;
    const hash=[...new Uint8Array(digest)].map(x=>x.toString(16).padStart(2,"0")).join("");
    if(hash!==data.note)throw Error("附注复核文件与记录不一致。");
    book={sourceFile:new File([bytes],data.file,{type:"application/pdf"}),name:"合并附注节选 · 第 1、2 页对应全文第 138、209 页",url:origin,pages:2};
    }
    task.update(2,"四项加总，与合并期末余额对照。");
  }catch(error){
    if(root.isConnected)task.fail(error.message);
    return;
  }
  let index=0;
  const nav=node("div",undefined,"an-intro");
  const [unitPage,notePage]=book===r?data.originalPages:[1,2];
  const source=button("合并附注 · 第 209 页 ↗","textbtn an-source",()=>filePage(book,notePage));
  const unit=button("单位 · 千元 ↗","textbtn an-unit",()=>filePage(book,unitPage));
  nav.append(source,unit);
  const rows=node("div",undefined,"an-ledger");
  const toolbar=node("div",undefined,"an-tools"),date=node("div",undefined,"an-year");
  const bar=data.years.map((year,i)=>button(year,"an-choice",()=>{index=i;draw()}));
  const compare=button("合并年末余额 ↗","textbtn an-compare",()=>{
    const x=r.flow.rows[6];
    filePage(r,x.page,{...x,value:index?x.comparison:x.value,compareColumn:!!index,periodLabel:true});
  });
  if(trial){
    compare.textContent="下一步 · 对照四种取法 →";
    compare.onclick=()=>compareMethods(r.columnComparison,trial.mask);
    compare.className="primary qc-next an-compare";
  }
  date.append(...bar);
  toolbar.append(date,compare);
  root.replaceChildren(nav,rows,toolbar);
  function draw(){
    bar.forEach((b,i)=>b.setAttribute("aria-pressed",index===i));
    const numbers=data.lines.map((x,i)=>{
      const item=x.cells[index];
      const row=button("","an-line",()=>filePage(book,notePage,{
        label:x.label,scope:"合并",section:"合并现金构成",value:item.value,unit:data.unit,compareColumn:!!index,
        excerpt:x.label+"　"+x.cells.map(y=>y.printed).join("　"),matrix:{nowBox:x.cells[0].box,priorBox:x.cells[1].box}
      }));
      row.append(node("span",x.label),node("b",item.printed),node("i","↗"));
      if(i===4)row.classList.add("an-sum");
      return row;
    });
    const selected=r.flow.rows[6];
    const status=node("div",undefined,"an-judgment");
    const current=node("span","合并期末 "+digits(index?selected.comparison:selected.value));
    const gap=node("strong","附注与主表相差 "+digits(data.gaps[index])+" 千元");
    if(trial){
      current.textContent="副本取数 "+digits(trial.taken[index]);
      const delta=trial.gaps[index];
      gap.textContent="少取 "+digits(delta)+" 千元";
      if(!index)gap.textContent+="（约 "+r.companyCheck.absYi+" 亿元）";
      gap.classList.add("qc-miss");
    }
    status.append(current,gap);
    status.setAttribute("role","status");
    rows.replaceChildren(...numbers,status);
    if(!reduceMotion.matches)numbers.concat(status).forEach((e,k)=>e.animate([{opacity:.2,transform:"translateY(6px)"},{opacity:1,transform:"none"}],
      {duration:300,delay:k*47,easing:easeOut,fill:"backwards"}));
  }
  draw();
}

function equalAmount(a,b){
  const delta=signedDifference(a,b);
  return delta!==null&&/^0(?:\.0+)?$/.test(delta);
}
function printPage(r,n){return r.original?.pages?.[n-1]||n;}
// 只展示已核准原件的四次重读结果。不改用户金额、来源文件或复核单。
function compareColumns(r){
  const data=r.columnComparison;
  const pane=paper("两页都取错，公式能发现吗？","qc-lab",true);
  const frame=node("div",undefined,"qc-trial");pane.append(frame);
  const intro=node("p","顺丰控股 2024 年报 · 只在副本中换列，原文和底稿不变。","qc-intro");
  const grid=node("div",undefined,"qc-grid");
  const money=node("strong"),score=button("","textbtn qc-score",detail);
  const reading=node("div",undefined,"qc-reading");reading.append(money,score);
  const marks=node("span",undefined,"qc-marks");
  marks.setAttribute("aria-hidden","true");
  const reason=node("p",undefined,"qc-why");reason.setAttribute("role","status");
  const foot=node("div",undefined,"qc-controls");
  let mask=0;
  const get=()=>data.runs.find(x=>x.mask===mask);
  const toggle=[];
  for(const i of [0,1]){
    const line=node("div",undefined,"qc-pick");
    const page=r.matrices[i].page;
    const open=button("第 "+printPage(r,page)+" 页 ↗","textbtn",()=>filePage(r,page));
    const grp=button("合并列","qc-col",()=>draw(mask&~(1<<i)));
    const own=button("公司列","qc-col",()=>draw(mask|(1<<i)));
    toggle.push([grp,own]);line.append(open,grp,own);grid.append(line);
  }
  const all=button("对照四种取法 ↗","textbtn qc-results",()=>compareMethods(data,mask));
  const reset=button("恢复原样","textbtn qc-reset",()=>draw(0));
  const next=button("","primary qc-next",()=>mask===3?supplementProof(r,get()):draw(mask===0?2:3));
  foot.append(all,reset,next);
  frame.append(intro,grid,reading,reason,foot);
  function detail(){
    const entries=get().flowGaps.map((gap,k)=>{
      const line=node("div",undefined,"docitem");
      line.append(node("strong",cashCheckNames[k]+" · "+(equalAmount(gap,0)?"相符":"相差 "+digits(gap.replace(/^-/,""))+" 千元")),node("p",r.flow.tests[k].title));
      return line;
    });
    records("这五项分别查什么？",entries,"差额取自当前两页的选列结果。");
  }
  function draw(value){
    mask=value;const run=get();
    toggle.forEach((row,i)=>row.forEach((b,j)=>b.setAttribute("aria-pressed",String(((mask>>i)&1)===j))));
    const scoreText=(run.flowGaps.length-run.failed.length)+" / "+run.flowGaps.length+" 项相符";
    score.replaceChildren(marks,node("span",scoreText+" ↗"));
    score.classList.toggle("qc-has-gap",!!run.failed.length);
    run.flowGaps.forEach((gap,i)=>{
      const mark=marks.children[i]||node("i"),ok=equalAmount(gap,0);
      if(mark.dataset.ok===String(ok))return;
      mark.dataset.ok=String(ok);mark.textContent=ok?"✓":"×";
      mark.title=cashCheckNames[i]+(ok?"相符":"有差额");
      if(!mark.parentNode)marks.append(mark);
      if(!reduceMotion.matches)mark.animate([{opacity:.2,transform:"translateY(4px)"},{opacity:1,transform:"translateY(0)"}],
        {duration:360,delay:80+i*94,easing:easeOut,fill:"backwards"});
    });
    score.setAttribute("aria-label",scoreText+"，查看五项明细");
    money.textContent="期末现金 "+digits(run.taken[0])+" 千元";
    reason.textContent=[
      "两页都选合并列。把第 134 页换成公司列，看看有几项能对上。",
      "只选错第 133 页。两年的现金增减都对不上，但期末余额没变。",
      "前一页是集团，后一页是公司。两年的现金增减都对不上。两页都换呢？",
      "五项又都对上了。公司自己的账也能算平，可这笔钱代表整个集团吗？"
    ][mask];
    reset.hidden=!mask;
    next.textContent="下一步 · "+["换第 134 页 →","再换第 134 页 →","再换第 133 页 →","查合并附注 →"][mask];
    frame.dataset.mask=mask;
    turnPaper(money);reveal(reason,200,5);
  }
  draw(0);
}
function compareMethods(data,mask){
  const pane=paper("哪种检查能发现选错列？","qc-lab",true);
  const content=node("section",undefined,"qc-trial");
  const table=node("table",undefined,"qc-table");
  const top=table.createTHead().insertRow();
  for(const t of ["选错哪页","只算主表","只查附注","两种合用"])top.append(node("th",t));
  const keys=["statement","note","combined"];
  const tbody=table.createTBody();
  for(const run of data.runs){
    const tr=tbody.insertRow();tr.dataset.picked=mask===run.mask;
    tr.insertCell().textContent=["原件","第 133 页","第 134 页","两页都错"][run.mask];
    for(const k of keys){
      const cell=tr.insertCell(),hit=run.alarms[k];
      cell.textContent=run.mask?(hit?"发现":"漏掉"):(hit?"误报":"相符");
      if(run.mask&&!hit)cell.className="qc-miss";
    }
  }
  const total=table.createTFoot().insertRow();total.insertCell().textContent="发现几种";
  for(const k of keys)total.insertCell().textContent=data.summary[k].hits.length+" / "+(data.runs.length-1);
  content.append(node("p","原件作对照。下面三种错法，金额和年份都没改。","qc-intro"),table,
    node("p","只错第 133 页，期末余额没变。两页都错，公式仍能算平。结果仅限这一份年报。","qc-why"));
  pane.append(content);
  const foot=node("div",undefined,"qc-controls");
  foot.append(button("下一步 · 追查疑点 →","primary qc-next qc-continue",()=>{el("modal").close();goStep(2)}));
  content.append(foot);
}

