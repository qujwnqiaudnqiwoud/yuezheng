"use strict";
// 每份年报独立保留复核位置。步骤只表示浏览进度，不能代替人工确认。
const stepNames=["核对表头","复算现金流","追查疑点","复核总览"];
const decisions=["待复核","已查阅原文","需补充证据","交由负责人复核"];
function canGuide(){
  return !uploadError&&!parsing&&!reports[1]&&!!reports[0]?.items.length;
}
function goStep(index){
  if(!canGuide()){openDesk();return}
  const r=reports[0];
  const play=index===1&&r.step===0;
  r.step=index??r.step??0;
  userMode=true;cover=false;activeReport=0;
  switchView("journey");
  if(play)el("journey").querySelector(".jr-body")?.playFlow?.();
  el("journey").focus({preventScroll:true});
}
function syncJourney(current){
  const host=el("journey"), guided=canGuide();
  host.querySelector(".jr-body")?.dispose?.();
  host.replaceChildren();
  const resume=el("resumeCheck");
  resume.hidden=!reports[0]||parsing||current!=="cover";
  resume.onclick=()=>{uploadError="";goStep()};
  el("fileBack").textContent=guided?"← 返回复核流程":"← 返回首页";
  el("home").disabled=el("menu").disabled=el("api").disabled=parsing;
  el("sideUpload").textContent=guided?"继续复核":reports[0]?"我的年报":"上传年报 PDF";
  el("views").hidden=!reports[0];
  el("trendShortcut").hidden=!!reports[0];
  el("moreChecks").hidden=!guided;
  if(view!=="trend"&&guided)el("sideFolio").hidden=false;
  if(guided&&view!=="trend")el("sideFolio").onclick=()=>goStep(3);
  if(cover||view==="journey")el("views").querySelectorAll("[aria-current]").forEach(x=>x.removeAttribute("aria-current"));
  const advance=el("advanceTools");
  advance.hidden=!guided||current!=="uploaded"||view==="study";
  if(!advance.hidden){
    const target=view==="risk"||view==="safety"?3:2;
    advance.textContent="下一步 · "+stepNames[target]+" →";
    advance.onclick=()=>goStep(target);
  }
  if(current==="journey")renderJourney(host,reports[0]);
  if(current==="trendPanel")el("trendBack").textContent=trendReturn==="revision"?"← 返回更正对照":guided&&trendReturn!=="home"?"← 返回复核流程":"← 返回首页";
  if(current==="uploaded"&&parsing)el("fileBack").disabled=true;
  else el("fileBack").disabled=false;
}
function renderJourney(host,r){
  const i=r.step;
  const bar=node("div",undefined,"jr-bar");
  const file=button((r.issuer||r.name)+(r.year?"　"+r.year+" 年":"")+(r.original?" · 节选":r.publicFull?" · 全文 "+r.pages+" 页":""),"textbtn jr-name",()=>reportSource(r));
  file.title=r.name;
  bar.append(button("← 首页","textbtn",home),file,button("文件与导出 ↗","textbtn jr-more",()=>fileTools(r)));
  const path=node("div",undefined,"jr-path");
  path.setAttribute("role","navigation");path.setAttribute("aria-label","复核步骤");
  stepNames.forEach((name,j)=>{
    const b=button("","jr-stage",()=>goStep(j));
    b.append(node("i","0"+(j+1)),node("span",name));
    b.dataset.step=j;
    if(i===j)b.setAttribute("aria-current","step");
    path.append(b);
  });
  const body=node("div",undefined,"jr-body");
  const foot=node("div",undefined,"jr-foot");
  const swap=i===1&&r.supplement?.note&&r.supplement.note===r.columnComparison?.note&&r.columnComparison.statement===r.fingerprint;
  const next=["复算现金流",swap?"对照选列结果":"追查疑点","查看复核总览"];
  if(i)foot.append(button("← "+stepNames[i-1],"textbtn jr-prev",()=>goStep(i-1)));
  else foot.append(button("查看年报原件 ↗","textbtn",()=>filePage(r,1)));
  const aside=node("div",undefined,"jr-shortcuts");foot.append(aside);
  if(i<3)foot.append(button("下一步 · "+next[i]+" →","primary jr-next",()=>{if(swap){body.finishFlow?.();compareColumns(r)}else goStep(i+1)}));
  else foot.append(button("下一步 · 导出复核单 →","primary jr-next memo-entry",()=>memoPreview(r)));
  host.dataset.step=i;host.tabIndex=-1;host.append(bar,path,body,foot);
  const tool=(text,fn)=>aside.append(button(text,"textbtn",fn));
  if(i===0){
    if(scopeCases(r).length)scopeFilm(r,body);
    else{
      body.classList.add("jr-unclear");
      body.append(node("h1","还不能确定合并报表的出处"),node("p","表名或金额没有唯一对应。请在原文核实年份、报表范围和金额单位，未确认的数字不补零。"),
        button("查看未确认的项目 ↗","textbtn",()=>scopeFilm(r)));
      foot.lastChild.textContent="下一步 · 查看可复算项 →";
    }
  }
  if(i===1){
    renderCalculations(body,r);
    tool("现金流图表 ↗",()=>detailView(r,"现金流"));
    if(r.study?.rows?.cash)tool("同行对比 ↗",()=>{r.studyTab=0;openSection("study")});
  }
  if(i===2){
    renderTopics(body,r);
    tool("逐项批注 ↗",()=>detailView(r,"逐项核对"));
    tool("模型建议 ↗",()=>detailView(r,"模型"));
  }
  if(i===3){
    folioOrigin="upload";folioIndex=0;folioChapter="";
    const heading=node("div",undefined,"memorial-heading");
    const counts=followSummary(r);
    const outstanding=reviewTopics(r).filter(x=>["需补充证据","交由负责人复核"].includes(r.followUp?.[x.id]));
    const headline=outstanding.length?outstanding.length+" 项需要跟进":r.supplement&&r.supplement.gaps.every(x=>Number(x)===0)?"合并期末余额与附注相符":reportHeading(r);
    heading.append(node("h1",headline),node("p",counts+"　·　点开折页查看详情","chapter-company"));
    body.append(heading);appendBook(body,r);
    tool("Excel 底稿 ↓",exportPaper);
    tool("其他导出 ↗",()=>fileTools(r));
  }
  reveal(body,35,7);
}
function detailView(r,sheet){
  r.sheet=sheet;openSection("funds");
}
function renderCalculations(body,r){
  const state=evidenceState(r), tests=r.flow.tests;
  const title=state.gap.length?"哪笔金额对不上？":state.paused.length?"哪些金额还没读全？":"现金增减能对上吗？";
  const head=node("div",undefined,"jr-heading");
  head.append(node("h1",title),node("span",[state.pass.length+" 项相符",state.gap.length?state.gap.length+" 项有差额":"",state.paused.length?state.paused.length+" 项缺数据":""].filter(Boolean).join("　·　")));
  const split=node("div",undefined,"jr-split");
  const list=node("div",undefined,"jr-list"),detail=node("div",undefined,"jr-detail");
  split.append(list,detail);body.append(head,split);
  const selected=r.testCode||state.gap[0]?.code||state.paused[0]?.code||"U02";
  const names=["本年现金增减","本年期末余额","上年现金增减","上年期末余额","年初与上年末"];
  for(const [index,t] of tests.entries()){
    const b=button("","jr-row",()=>choose(t,index));b.dataset.code=t.code;
    b.dataset.kind=t.ok===true?"ok":t.ok===false?"gap":"empty";
    b.append(node("span",names[index]),node("b",t.ok===true?"相符":t.ok===false?"有差额":"缺数据"));
    list.append(b);
  }
  function choose(t,index){
    r.testCode=t.code;
    for(const b of list.children)b.setAttribute("aria-pressed",String(b.dataset.code===t.code));
    detail.replaceChildren();
    const intro=["经营、投资、筹资三项净额，加上汇率影响。","年初余额加上这一年的现金净增加额。","经营、投资、筹资三项净额，加上汇率影响。","年初余额加上这一年的现金净增加额。","本年年初余额应与上年期末余额一致。"];
    const p=t.pages.map(n=>r.original?.pages?.[n-1]||n);
    detail.append(node("div",names[index]+(p.length?"　/　第 "+p.join("、")+" 页":""),"jr-label"),node("h2",intro[index]));
    if(t.ok!=null){
      const a=node("div",undefined,"jr-values");
      for(const [label,val] of [[index===4?"本年年初":"复算结果",t.recomputed],[index===4?"上年期末":"年报列示",t.reported]]){
        const v=node("div");v.append(node("span",label),node("b",sourceDigits(val)+" "+t.unit));a.append(v);
      }
      detail.append(a);
    }
    const text=t.ok===false?"相差 "+sourceDigits(String(t.gap).replace(/^-/,""))+" "+t.unit+"。需回到原行核实。":t.ok===null?(t.three?"汇率影响未读全，先对照经营、投资和筹资三项。":t.reason):
      state.gap.length?"这一项相符。请继续核对有差额的项目。":state.paused.length?"这一项相符。缺数据的项目仍须核实。":r.companyCheck?.tests.every(v=>v.ok)?"公司列单独复算，五项也相符。下一步用附注确认集团金额。":"计算相符。还需结合附注判断资金的使用限制。";
    detail.append(node("p",text));
    const links=node("div",undefined,"jr-links");
    links.append(button("看计算过程 ↗","textbtn jr-formula",()=>reviewFlow(r.flow,r,t.code)));
    if(r.companyCheck)links.append(button("对照公司列 ↗","textbtn",()=>columnView(r)));
    if(t.precision&&t.ok===false)links.append(button("检查取整影响 ↗","textbtn",()=>precisionPaper(t,r)));
    detail.append(links);turnPaper(detail);
  }
  function showResult(){
    const index=Math.max(0,tests.findIndex(x=>x.code===(r.testCode||selected)));
    choose(tests[index],index);
  }
  showResult();
  flowPlayback(body,r,names,showResult);
}
// 回放服务端的逐项复算依据。金额不插值，播放进度也不写入复核记录。
function flowPlayback(body,r,names,choose){
  const tests=r.flow.tests, rows=[...body.querySelectorAll(".jr-row")];
  const detail=body.querySelector(".jr-detail"),head=body.querySelector(".jr-heading");
  const results=head.lastChild, controls=node("div",undefined,"jr-playback");
  const count=node("span",undefined,"jr-count");
  const toggle=button("播放复算过程","textbtn jr-play",()=>playing?pause(!paused):start());
  const skip=button("跳过","textbtn jr-skip",()=>finish());
  const labels=rows.map(row=>row.querySelector("b").textContent);
  const lineNames=["期初余额","经营净额","投资净额","筹资净额","汇率影响","净增加额","期末余额"];
  let playing=false,paused=false,animations=[];
  head.classList.add("jr-calc-head");
  controls.append(count,toggle,skip);head.append(controls);
  count.setAttribute("role","status");
  count.hidden=skip.hidden=true;
  // 仅显式前进时自动播放。返回详情或从上次位置继续时保留所选项。
  body.playFlow=()=>{if(!reduceMotion.matches)start()};
  body.dispose=stop;
  body.finishFlow=()=>{if(playing)finish()};
  body.querySelector(".jr-list").addEventListener("click",e=>{
    if(playing&&e.target.closest(".jr-row"))stop();
  },true);
  function clearFrame(){
    for(const a of animations){a.onfinish=null;a.cancel()}
    animations=[];
    for(const row of rows)row.querySelector(".jr-stroke")?.remove();
  }
  function stop(){
    if(!playing)return;
    playing=false;delete toggle.dataset.paused;clearFrame();
    document.removeEventListener("visibilitychange",onVisibility);
    reduceMotion.removeEventListener("change",onPreference);
    body.classList.remove("jr-playing");
    detail.classList.remove("jr-ledger");
    rows.forEach((row,i)=>{
      delete row.dataset.phase;
      row.querySelector("b").textContent=labels[i];
    });
    results.hidden=false;count.hidden=skip.hidden=true;
    toggle.textContent="重播复算过程";
  }
  function finish(){
    const focus=skip===document.activeElement;
    stop();choose();
    if(focus)toggle.focus({preventScroll:true});
  }
  function pause(value){
    paused=value;toggle.dataset.paused=value;
    toggle.textContent=paused?"继续":"暂停";
    for(const a of animations)if(a.playState!=="finished")paused?a.pause():a.play();
  }
  function onVisibility(){if(document.hidden)pause(true)}
  function onPreference(){if(reduceMotion.matches)finish()}
  function start(){
    if(playing)return;
    playing=true;paused=false;
    document.addEventListener("visibilitychange",onVisibility);
    reduceMotion.addEventListener("change",onPreference);
    body.classList.add("jr-playing");
    detail.classList.add("jr-ledger");
    results.hidden=true;count.hidden=skip.hidden=false;
    toggle.textContent="暂停";
    frame(0);
  }
  function frame(i){
    clearFrame();
    if(i>=tests.length){finish();return}
    const t=tests[i],carry=t.code==="U05",complete=t.ok!=null;
    count.textContent="复算过程　"+(i+1)+" / "+tests.length;
    rows.forEach((row,k)=>{
      row.dataset.phase=k<i?"done":k===i?"active":"waiting";
      row.setAttribute("aria-pressed",String(k===i));
      row.querySelector("b").textContent=k<i?labels[k]:k===i?"核对中":"—";
    });
    const current=rows[i],stroke=node("i",undefined,"jr-stroke");
    current.append(stroke);
    const header=node("div",undefined,"jr-ledger-heading");
    header.append(node("strong",names[i]),node("span",t.unit?"单位 · "+t.unit:"合并现金流量表"));
    const lines=node("div",undefined,"jr-addends");
    const answer=node("div",undefined,"jr-answer");
    detail.replaceChildren(header,lines,answer);
    const terms=carry?t.terms:t.terms.slice(0,-1);
    const revealLine=(element,delay)=>{
      if(!reduceMotion.matches)animations.push(element.animate(
        [{opacity:0,translate:"0 7px"},{opacity:1,translate:"0 0"}],
        {delay,duration:360,easing:easeOut,fill:"backwards"}));
    };
    terms.forEach((term,k)=>{
      const item=r.flow.rows[term.row],raw=item?.[term.side];
      const line=node("div",undefined,"jr-addend");
      const label=carry?(k?"上年期末余额":"本年年初余额"):lineNames[term.row];
      const amount=raw==null?null:sourceDigits(raw);
      const sign=carry||!amount?"":amount.startsWith("−")?"−":k?"＋":"";
      const value=term.issue||(!amount?"未确认":(carry?amount:amount.replace(/^−/,""))+(t.unit?"":" "+item.unit));
      const page=item?.page;
      line.append(node("span",label),node("i",term.issue?"":sign),node("b",value),
        node("small",page?"第 "+(r.original?.pages?.[page-1]||page)+" 页":"待查"));
      if(term.issue)line.classList.add("jr-fault");
      lines.append(line);revealLine(line,130+k*400);
    });
    if(!complete){
      answer.append(node("strong","缺数据，暂不复算"),node("span",t.faults?.[0]||t.reason));
    }else if(carry){
      answer.append(node("strong",t.ok?"本年初与上年末相符":"本年初与上年末不同"),node("span","差额 "+sourceDigits(t.gap)+" "+t.unit));
    }else{
      const end=t.terms.at(-1),page=r.flow.rows[end.row]?.page;
      for(const [label,val] of [["复算"+lineNames[end.row],t.recomputed],["年报列示"+(page?" · 第 "+(r.original?.pages?.[page-1]||page)+" 页":""),t.reported]]){
        const amount=node("div");
        amount.append(node("span",label),node("strong",sourceDigits(val)));answer.append(amount);
      }
      const symbol=node("em",t.ok?"＝":"≠");
      if(!t.ok)symbol.append(node("small","相差 "+sourceDigits(String(t.gap).replace(/^-/,""))+" "+t.unit));
      answer.insertBefore(symbol,answer.lastChild);
    }
    answer.classList.toggle("jr-fault",!t.ok);
    if(complete&&Math.max(sourceDigits(t.recomputed).length,sourceDigits(t.reported).length)>14)answer.classList.add("jr-long");
    const compareAt=terms.length*400+230;
    revealLine(answer,compareAt);
    const duration=compareAt+(i<2?1660:1290)+(t.ok?0:600);
    const progress=stroke.animate([{transform:"scaleX(0)"},{transform:"scaleX(1)"}],{duration,fill:"forwards"});
    const status=current.querySelector("b");
    const verdict=status.animate([{opacity:1},{opacity:reduceMotion.matches?1:0}],{duration:150,delay:compareAt});
    verdict.onfinish=()=>{
      if(!playing||!animations.includes(verdict))return;
      current.dataset.phase="shown";status.textContent=labels[i];
    };
    animations.push(progress,verdict);
    progress.onfinish=()=>{if(playing&&body.isConnected&&animations.includes(progress))frame(i+1)};
    if(paused)pause(true);
  }
}

// 核查重点来自本次解析的缺项、差额、附注及经营信息。计算相符不计为异常。
function reviewTopics(r){
  const topics=[];
  const add=(id,title,reason,advice,label,open)=>topics.push({id,title,reason,advice,label,open});
  const sf=r.supplement,other=r.companyCheck;
  for(const t of r.flow.tests.filter(t=>t.ok===false)){
    const amount=sourceDigits(String(t.gap).replace(/^-/,""))+" "+t.unit;
    const maybe=["inside","edge"].includes(t.precision?.kind);
    add(t.code,cashCheckName(t)+"相差 "+amount,maybe?"差额在估算的取整范围内。需要查年报说明，保留原差额。":"复算结果和年报列示不一致。请先对照金额、单位与正负号。",
      maybe?"查披露精度和取整说明，再核对未取整的原始明细。":"逐行核对本年、上年和报表范围，再确认是否需要补充证据。",
      maybe?"查看取整依据 ↗":"核对原始数字 ↗",()=>maybe?precisionPaper(t,r):reviewFlow(r.flow,r,t.code));
  }
  const missing=r.flow.tests.filter(t=>t.ok==null);
  if(missing.length){
    const fx=missing.every(t=>t.three);
    add("missing",fx?"汇率影响没有读全":missing.length+" 项计算缺少数据",fx?"可先比较经营、投资和筹资三项净额。汇率栏空白时，不能自动当作零。":missing[0].reason,
      "回到原件核实缺项，必要时手工录入并复算。","查看缺失项 ↗",()=>reviewFlow(r.flow,r,missing[0].code));
  }
  if(sf){
    const both=sf.gaps.every(v=>Number(v)===0);
    const contrast=other?.absYi?"如果误取公司列，集团期末金额会相差约 "+other.absYi+" 亿元。":"";
    add("note","哪一列与合并附注相符？",contrast+(both?"第 209 页的四项现金相加，与合并列的两年期末余额都相符。":"附注与主表存在差额，需要核对范围和单位。"),
      r.original?"附注来自同一份年报另存的原页。点开合计，核对金额和单位。":"点开第 209 页合计，回到本次年报核对原数。金额单位见第 138 页。","核对第 209 页附注 ↗",()=>supplementProof(r));
  }
  if(r.cashScope){
    const b=r.cashScope;
    add("basis","两笔受限存款都要扣掉吗？","受限货币资金 "+sourceDigits(b.reserve)+" 元。另有 "+sourceDigits(b.fixed)+" 元列在拆出资金，不能重复扣减。","核对第 103 页的两个科目，再查存款协议和银行回函。","查看受限存款 ↗",()=>cashScopeView(r,1));
  }
  if(r.edition)add("revision","同一年度有更正，改了哪些数？","这份文件有对应的更正公告。两版报表中的金额需分别核对。","核对公告中的调整范围及更正日期。","对照更正前后 ↗",()=>fromReport(r));
  if(!sf&&other)add("matrix","合并列与公司列有何不同？","同一页出现了两种报表范围。即使两边都算平，也要确认取的是集团金额。","核对期末行的年度和列名。","对照两列 ↗",()=>columnView(r));
  const bridge=r.actions.find(a=>a.action==="bridge");
  if(r.cashBridge)add("bridge","两张表的差额就是受限资金吗？",bridge?.reason||"两张表的金额范围不同。","扣除受限资金和应计利息，再加回可随时支付的其他款项。点开算式，逐项查原文。","看差额怎么算 ↗",()=>crossTable(r));
  else if(bridge)add("bridge","货币资金和期末现金为什么不同？",bridge.reason,"查现金构成和使用限制，区分保证金、定期存款与其他项目。","对照两张报表 ↗",()=>crossTable(r));
  const raw=r.insights.risk.find(x=>x.page&&/冻结|质押|止付|受限|保证金/.test(x.detail)&&!x.sources&&!x.scopeTab);
  const limit=r.study?.rows?.restricted;
  if(limit)add("limit","有多少钱不能随时用？","第 "+limit.page+" 页披露受限货币资金 "+sourceDigits(limit.value)+" 千元。它和两张表的余额差是两个数。","查限制原因、期限和银行回函，确认能否用于日常付款。","查受限资金原文 ↗",()=>studySource(r,"restricted"));
  else if(raw&&!r.cashScope)add("limit","有没有不能随时支取的钱？","第 "+raw.page+" 页有涉及资金使用限制的披露。关键词只能帮助找原文。","核实主体、报告期和限制条件，再判断是否影响年末可用金额。","查看第 "+raw.page+" 页 ↗",()=>filePage(r,raw.page));
  for(const [i,f] of (r.study?.flags||[]).entries()){
    if(f.route==="flow")continue;
    add("flag"+i,f.title,f.desc,f.action,"查看相关科目 ↗",()=>sourceList(r,f.keys,f.title,f.desc));
  }
  if(!topics.length)add("source","哪些金额需要人工抽查？","现有复算没有提示差额，仍需核对原页、单位及收支范围。","抽查金额出处，结合合同、回函核查可用性。","查看原文 ↗",()=>scopeFilm(r));
  return topics;
}
function followSummary(r){
  const all=reviewTopics(r),count=all.filter(x=>r.followUp?.[x.id]).length;
  return "核查重点 "+all.length+" 项，已记录意见 "+count+" 项";
}
function renderTopics(body,r){
  const all=reviewTopics(r);
  r.followUp??={};let index=Math.min(r.topicIndex||0,all.length-1);
  const head=node("div",undefined,"jr-heading"),pager=node("div",undefined,"jr-pager");
  const count=node("span"),prev=button("←","textbtn",()=>draw(index-1)),next=button("→","textbtn",()=>draw(index+1));
  prev.setAttribute("aria-label","上一项");next.setAttribute("aria-label","下一项");
  pager.append(prev,count,next);head.append(node("h1","下一步查什么？"),pager);
  const pane=node("div",undefined,"jr-topic");body.append(head,pane);
  function draw(i){
    if(i<0||i>=all.length)return;
    index=r.topicIndex=i;const t=all[i];
    count.textContent=(i+1)+" / "+all.length;
    prev.disabled=!i;next.disabled=i===all.length-1;
    if(all.length===1)pager.hidden=true;
    const left=node("div",undefined,"jr-topic-main"),right=node("div",undefined,"jr-note");
    left.append(node("div","核查重点　"+String(i+1).padStart(2,"0"),"jr-label"),node("h2",t.title),node("p",t.reason),button(t.label,"textbtn jr-evidence",t.open));
    const select=node("select");select.setAttribute("aria-label","记录本项复核意见");
    decisions.forEach((v,j)=>select.add(new Option(j?v:"记录复核意见",j?v:"")));
    select.value=r.followUp[t.id]||"";
    select.onchange=()=>{if(select.value)r.followUp[t.id]=select.value;else delete r.followUp[t.id];r.dirty=true;toast("已更新本项意见，可随 Excel 底稿导出。")};
    right.append(node("b","建议核查"),node("p",t.advice),select);
    if(i<all.length-1)right.append(button("下一项　→","textbtn jr-next-topic",()=>draw(index+1)));
    else if(all.length>1)right.append(button("回到第一项 ↩","textbtn",()=>draw(0)));
    pane.replaceChildren(left,right);
    reveal(left,0,6);reveal(right,140,7);
  }
  draw(index);
}
// 详情窗口可直接回主线。原页、确认表单和导出窗口保留各自的操作。
function paperRoute(kind){
  const btn=el("paperNext");
  btn.hidden=true;
  if(!canGuide()||view!=="journey")return;
  const r=reports[0],step=r.step;
  if(kind==="file-paper"&&dialogHistory.length){
    const frame=dialogHistory.at(-1);
    const trial=frame.children.find(x=>x.querySelector?.(".an-compare.qc-next"));
    if(trial){
      btn.textContent="下一步 · 对照四种取法 →";
      btn.onclick=()=>{popPaper();el("modalBody").querySelector(".an-compare.qc-next").click()};
    }else{
      btn.textContent="返回"+(frame.kind.includes("trace-sheet")?"计算过程":frame.kind.includes("annex-paper")?"附注明细":"上一页")+" →";
      btn.onclick=popPaper;
    }
  }else if(step===0&&kind==="file-paper"){
    btn.textContent="下一步 · 复算现金流 →";btn.onclick=()=>{el("modal").close();goStep(1)};
  }else if(step===1&&["trace-sheet","matrix-paper","precision"].some(k=>kind.includes(k))){
    const next=el("journey").querySelector(".jr-next");
    btn.textContent=next.textContent;
    btn.onclick=()=>{el("modal").close();next.click()};
  }else if(step===2&&["annex-paper","scope-proof","trace-sheet","precision","record-paper","matrix-paper"].some(k=>kind.includes(k))){
    btn.textContent="下一步 · 记录意见 →";
    btn.onclick=()=>{el("modal").close();el("journey").querySelector(".jr-note select")?.focus({preventScroll:true})};
  }else return;
  btn.hidden=false;
}
el("resumeCheck").onclick=()=>goStep();
el("trendShortcut").onclick=()=>openSection("trend");
el("moreChecks").onclick=()=>{setDrawer(false);taskList(reports[0])};
el("revisionLink").onclick=()=>{setDrawer(false);if(canGuide()&&userMode)fromReport(reports[0]);else openCase()};
render();
