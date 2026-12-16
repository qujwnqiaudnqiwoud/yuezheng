"use strict";
const studyMetrics=["货币资金","货币资金占总资产","资产负债率"];
const studyTabs=["同行对比","利润与现金","现金变化","优先核查"];
function studyValue(v,i){return Number(v).toLocaleString("zh-CN",{minimumFractionDigits:2,maximumFractionDigits:2})+(i?"%":" 亿元")}
function studyMoney(v){
  if(v==null)return "未读到";
  const x=Number(v),a=Math.abs(x),[base,u]=a>=1e8?[1e8," 亿"]:a>=1e4?[1e4," 万"]:[1," 元"];
  return (x/base).toLocaleString("zh-CN",{minimumFractionDigits:2,maximumFractionDigits:2})+u;
}
function studyAmount(x,previous=false){
  const k=previous?"comparison":"value";
  return x?.[k]!=null?Number(x[k])*units[x.unit]:null;
}
function studySource(r,k,prior=false){
  const x=r.study.rows[k];if(!x)return;
  filePage(r,x.page,prior?{...x,value:x.comparison,compareColumn:true,periodLabel:true}:x);
}
function sourceList(r,keys,title,desc){
  const items=[];
  for(const key of keys){
    const x=r.study.rows[key];if(!x)continue;
    const row=node("div",undefined,"st-source");
    row.append(node("strong",x.label+" · 第 "+x.page+" 页"));
    for(const prior of [false,true]){
      const val=x[prior?"comparison":"value"];if(val==null)continue;
      row.append(button((prior?"上期 ":"本期 ")+sourceDigits(val)+" "+x.unit+" ↗","textbtn",()=>studySource(r,key,prior)));
    }
    items.push(row);
  }
  records(title,items,desc);
}
function studyPeers(r,i){
  const d=r.study.peer;
  const ordered=[...d.members].sort((a,b)=>Number(b[i+3])-Number(a[i+3]));
  const host=paper(d.industry+" · "+d.year+" 年","record-paper peer-directory",true);
  const tools=node("div",undefined,"st-search");
  const field=node("input");field.type="search";field.placeholder="输入简称或股票代码";field.setAttribute("aria-label","查找同行");
  const a=node("a","数据来源 ↗","textbtn");a.href=d.source;a.target="_blank";a.rel="noopener";
  tools.append(field,a);
  host.append(node("p",studyMetrics[i]+" · 排除本公司后 "+d.n+" 家，按显示值从高到低。","viewnote"),tools);
  const rows=ordered.map(x=>{
    const row=node("div",undefined,"st-member");
    row.append(node("span",x[0]),node("b",x[1]),node("strong",studyValue(x[i+3],i)));
    return row;
  });
  const pager=pages(host,rows,{label:"同行名单",empty:"没有匹配到这家公司。"});
  field.oninput=()=>pager.set(rows.filter((x,j)=>ordered[j].slice(0,2).join(" ").toLowerCase().includes(field.value.trim().toLowerCase())),0);
}
function studyGuide(r){
  const p=r.study.peer;
  const list=[
    p.year+" 年 12 月末，按东方财富数据中心年报资产负债表的“"+p.industry+"”分类。数据更新于 "+p.date+"，行业和公司简称按当天记录，往年数据可能已经更正。",
    "本公司金额来自这份年报的合并报表。股票代码 "+p.code+" 取自第 "+r.study.codePage+" 页，已核对同行数据库中的货币资金、总资产和总负债。同行不含本公司，仅比较有完整数据的 A 股样本。",
    "将各家货币资金分别除以各自的总资产，再比较比例。资产负债率为负债合计除以总资产。不同规模的公司可以这样比较。",
    "中位数是从小到大排列后正中间的数，偶数家取中间两家的均值。均值是所有同行数值相加再除以家数，容易被大公司拉高。",
    "排序基于未舍入值，图示保留两位小数。行业分类不能消除业务结构差异。货币资金可能受限，占比高低不代表安全程度。"
  ].map(t=>node("div",t,"paragraph"));
  list.push(button("核对本公司代码所在页 ↗","textbtn",()=>filePage(r,r.study.codePage)));
  records("如何比较同行",list);
}
function studyNote(r,t){
  const s=r.study,q=s.quality[t],proof=q.note;
  const items=[],rows=s.rows;
  const line=(key,name)=>{
    const x=rows[key],v=x[t?"comparison":"value"];
    const b=button("","st-amount",()=>studySource(r,key,!!t));
    b.append(node("span",name),node("strong",sourceDigits(v)+" "+x.unit),node("span",x.page+" 页 ↗"));
    items.push(b);
  };
  const period=(s.year?String(Number(s.year)-t)+" 年":t?"上期":"本期");
  line("net","合并利润表 · 净利润");line("noteNet","补充资料 · 净利润");
  if(proof.mismatch){
    if(proof.endGap!=="0.00"){line("cfo","现金流量表 · 经营现金净额");line("noteFlow","补充资料 · 经营现金净额")}
    if(proof.policy){
      items.push(button("第 "+proof.policy+" 页 · 核对会计政策变更 ↗","textbtn st-policy",()=>filePage(r,proof.policy)));
      items.push(node("p",proof.explain,"paragraph"));
    }
    items.push(node("p","两处数字都保留，请核对它们为什么不同。","paragraph"));
  }else{
    line("stockAdj","存货变动");line("arAdj","经营性应收变动");line("apAdj","经营性应付变动");
    items.push(node("p","存货和经营往来合计影响 "+sourceDigits(proof.subtotal)+" 元。其余项目合计影响 "+sourceDigits(proof.other)+" 元，由总差额减这三项算出。","paragraph"));
    line("cfo","合并经营现金净额");
  }
  records(period+" · "+(proof.mismatch?"年报里哪两个数字不同？":"为什么利润和经营现金不同？"),items,
    proof.mismatch||"从净利润算到经营现金时，正数要加，负数要减。经营性应收还包括应收账款以外的项目。");
}


function studyView(r,body){
  const s=r.study;
  if(!s){body.append(node("p","经营数据未能核实。可继续查看原表。"),button("查看资金复核 →","textbtn",()=>openSection("funds")));return}
  const start=r.studyTab??0;
  const shell=node("div",undefined,"st-shell");body.append(shell);
  const {panes,choose}=chapters(shell,studyTabs,{initial:start,name:"资金解读",onChange:i=>r.studyTab=i});
  function foot(p,label,fn,next,go=()=>choose(next)){
    const strip=node("div",undefined,"st-foot");
    strip.append(button(label,"textbtn st-ref",fn),button("下一步 · "+(next<4?studyTabs[next]:"核对现金流")+" →","textbtn st-next",go));
    p.append(strip);
  }
  function heading(p,title,desc){
    const h=node("div",undefined,"st-heading");
    h.append(node("h3",title),node("p",desc));p.append(h);
  }
  function warn(p,txt){p.append(node("p",txt,"st-missing"))}
  function chart(p,rows){
    const wrap=node("div",undefined,"st-bars");
    const neg=rows.some(x=>x.amount<0);
    const max=Math.max(...rows.map(x=>Math.abs(x.amount||0)),.00001);
    if(neg)wrap.classList.add("signed");
    for(const [n,x] of rows.entries()){
      const line=button("","st-line",x.click);
      const bar=node("div",undefined,"st-track"),ink=node("i");
      const wid=Math.abs(x.amount||0)/max*(neg?50:100);
      ink.style.width=wid+"%";
      ink.style.left=(neg?50-(x.amount<0?wid:0):0)+"%";
      ink.style.setProperty("--i",n);ink.className=x.amount<0?"decrease":x.role||"";
      bar.append(ink);
      if(!x.click)line.disabled=true;
      line.append(node("span",x.name),bar,node("strong",x.value));wrap.append(line);
    }
    p.append(wrap);
  }
  const peer=s.peer,rows=s.rows;
  function peers(i){
    const p=panes[0];p.replaceChildren();r.studyMetric=i;
    if(!peer.metrics){
      heading(p,"本次暂不排名",peer.reason);
      warn(p,"本公司仍按年报原文复核。同行只比较同年、同行业、金额可核实的样本。");
      foot(p,"核实原件 ↗",()=>reportSource(r),1);return;
    }
    const m=peer.metrics[i],metric=studyMetrics[i],diff=Number(m.own)-Number(m.median);
    const head=node("div",undefined,"st-control");
    const select=node("select");select.setAttribute("aria-label","比较指标");
    studyMetrics.forEach((v,j)=>select.add(new Option(v,j)));select.selectedIndex=i;
    select.onchange=()=>{peers(select.selectedIndex);p.querySelector("select").focus({preventScroll:true})};
    head.append(select,button(peer.industry+" · "+peer.n+" 家同行 ↗","textbtn st-list",()=>studyPeers(r,i)));
    p.append(head);
    const rank="高于 "+m.below+" 家"+(m.equal?"，与 "+m.equal+" 家相同":"")+"，低于 "+m.above+" 家。";
    const name=diff>0?"高于":diff<0?"低于":"接近";
    const direction=peer.flip?(Number(peer.metrics[0].own)<Number(peer.metrics[0].median)?"金额低于同行中位数，占总资产的比例却更高。":"金额高于同行中位数，占总资产的比例却更低。"):"";
    heading(p,(i===1?"资金占比":metric)+name+"同行中位数",rank+(i===2?"负债占比需结合偿债期限判断。":direction||(i?"占比按每家公司的货币资金除以总资产计算。":"公司规模不同，可切换到占比再比较。")));
    const ownKeys=i===0?["cash"]:i===1?["cash","assets"]:["debt","assets"];
    const raw=()=>sourceList(r,ownKeys,"本公司的金额来自哪里？",i===0?"合并资产负债表期末货币资金。":metric+" ＝ "+rows[ownKeys[0]].label+" ÷ 资产总计。点金额查看原页。");
    chart(p,[{name:"本公司",amount:m.own,value:studyValue(m.own,i),click:raw,role:"own"},
      {name:"同行中位数",amount:m.median,value:studyValue(m.median,i),click:()=>studyPeers(r,i),role:"st-middle"},
      {name:"同行均值",amount:m.mean,value:studyValue(m.mean,i),click:()=>studyPeers(r,i),role:"mean"}]);
    const tail=node("div",undefined,"st-tail");
    tail.append(button(i===0?"改看资金占比 ⇄":"改看货币资金 ⇄","textbtn st-toggle",()=>peers(i===0?1:0)),button("同行怎么选 ↗","textbtn st-rule",()=>studyGuide(r)));
    p.append(tail);
    foot(p,"查看年报原数 ↗",raw,1);
  }
  peers(r.studyMetric??0);
  const q=panes[1];
  function quality(t){
    q.replaceChildren();
    const switcher=node("div",undefined,"st-control");
    const period=node("select"); period.setAttribute("aria-label","利润比较期间");
    for(const [j,k]of ["本期","上期"].entries())period.add(new Option((s.year?Number(s.year)-j+" 年 · ":"")+k,j));
    period.selectedIndex=t;period.onchange=()=>{quality(period.selectedIndex);q.querySelector("select").focus({preventScroll:true})};
    switcher.append(period,button("怎么算的 ↗","textbtn",()=>notePaper("每赚 1 元有多少经营现金？","净现比 ＝ 合并经营活动现金净额 ÷ 合并净利润。分子和分母取同一期间，净利润含少数股东损益。\n它能说明经营现金对利润的覆盖程度，不能直接当作销售回款率。负利润、零利润和缺项均不计算倍数。")));
    q.append(switcher);
    const current=s.quality[t],income=studyAmount(rows.net,t),cf=studyAmount(rows.cfo,t);
    if(current.spread==null){
      heading(q,"缺少合并净利润或经营现金流","需同时取得合并净利润和合并经营活动现金净额。");
      warn(q,"请先核对合并利润表和现金流量表中的这两项金额。");
    }else{
      const title=income<=0?income<0?"本期亏损，不计算倍数":"净利润为零，不计算倍数":"每 1 元净利润，经营现金净"+(cf<0?"流出 ":"流入 ")+(cf!==0&&Number(current.ratio)===0?"不足 0.01":String(current.ratio).replace(/^-/,""))+" 元";
      const diff=Number(current.spread);
      heading(q,t?title.replace("本期","上期"):title,"经营现金净额"+(diff===0?"与净利润相等。":"比净利润"+(diff>0?"多 ":"少 ")+studyMoney(Math.abs(diff))+"。")+"可在现金流量表补充资料中查看原因。");
      chart(q,[["net","合并净利润",income],["cfo","经营现金净额",cf]].map(([k,name,amount])=>({name,amount,value:studyMoney(amount),role:k==="net"?"st-middle":"own",click:()=>studySource(r,k,t)})));
      const other=s.quality[1-t].ratio;
      if(current.note){
        const action=button(current.note.mismatch||"存货、经营性应收和应付合计调"+(Number(current.note.subtotal)<0?"减 ":"增 ")+studyMoney(Math.abs(Number(current.note.subtotal)))+"。","textbtn st-explain",()=>studyNote(r,t));
        action.append(node("b"," 查看明细 ↗"));q.append(action);
      }else q.append(node("p",(other!=null?(t?"本年":"上年")+"每 1 元净利润对应 "+other+" 元经营现金净额。":"")+"备货、收款和付款时间都会影响经营现金流。","st-caption"));
    }
    foot(q,"查看年报原数 ↗",()=>sourceList(r,["net","cfo","sales","ar","stock"],"利润与经营现金","点开两期金额，查看收入、应收与存货的变化。"),2);
  }
  quality(0);
  const c=panes[2],label={cfo:"经营",cfi:"投资",cff:"筹资",fx:"汇率影响"};
  if(s.changes.length){
    const [key,change]=s.changes[0];
    const title=Number(change)===0?"可比较的金额与上年相同":label[key]+(key==="fx"?"":"现金流")+"变化最大";
    const desc=s.balanced?"现金净增加额"+(Number(s.change)===0?"与上年持平":"比上年"+(Number(s.change)>0?"多 ":"少 ")+studyMoney(Math.abs(Number(s.change))))+"。各项变化加起来与年报一致。":"只显示两年都有的金额。现金增减还没完全对上。";
    const three=r.flow.tests.filter(t=>t.three);
    heading(c,title,three.length===2?(three.every(t=>t.three.matches)?"两年经营、投资、筹资的合计都与年报一致，汇率影响仍待确认。":"经营、投资、筹资加起来与年报的净增加额不同，请查原文。"):desc);
    chart(c,s.changes.map(([k,v])=>({name:label[k],amount:v,value:(Number(v)>0?"+":"")+studyMoney(v),click:()=>sourceList(r,[k],"核对"+label[k]+"变动","图中为本期减上期。两期数字可分别打开。")})));
    c.append(node("p","各项均为本期减上期。正数可能是流入增加，也可能是流出减少。","st-caption"));
  }else{heading(c,"还不能比较两期变化","请查看合并现金流量表是否列出两年的金额。");warn(c,"选中单份完整年报，可比较本期和上期。")}
  foot(c,s.balanced?"查看年报原数 ↗":r.flow.tests.some(t=>t.three)?"现金来源核对 ↗":"查看哪些金额没对上 ↗",()=>s.balanced?sourceList(r,["delta","cfo","cfi","cff","fx"],"两期现金变动","现金净增加额的变化应与下列四项变动之和相等。"):reviewFlow(r.flow,r),3);
  const a=panes[3];
  const cards=s.flags.map((f,n)=>{
    const card=node("article",undefined,"docitem st-issue");
    card.append(node("strong",String(n+1).padStart(2,"0")+"　"+f.title),node("p",f.desc+f.action));
    const go=f.route.startsWith("note")?()=>studyNote(r,Number(f.route.slice(-1))):f.route==="flow"?()=>reviewFlow(r.flow,r):f.route==="basis"?()=>cashScopeView(r,1):f.route==="peer"?()=>choose(0):()=>sourceList(r,f.keys,f.title,f.desc);
    card.append(button(f.route==="peer"?"对照同行 ↗":f.route==="flow"?"查看计算过程 ↗":"查看相关金额 ↗","textbtn st-check",go));
    return card;
  });
  pages(a,cards,{label:"优先核查",empty:"根据已读到的金额，暂未发现需要优先核查的变化。仍请核对年报原文。"});
  foot(a,"全部风险线索 →",()=>openSection("risk"),4,()=>{r.sheet="现金流";openSection("funds")});
}

