"use strict";

function digits(v){return String(v).replace(/\B(?=(\d{3})+(?!\d))/g,",").replace("-","−");}
function sourceDigits(value){return String(value).includes(".")?cash(value):digits(value);}
function precisionPaper(t,r){
  const p=t.precision;
  const body=paper("差额可能来自四舍五入吗？","record-paper precision",true);
  const rows=[],n=t.values.length;
  const digitsOf=s=>(s.split(".")[1]||"").length;
  const a=node("section",undefined,"precision-range");
  const caption=node("strong","原差额 "+sourceDigits(t.gap)+" "+t.unit+"　·　保留差异");
  const track=node("div",undefined,"range-bar");
  const lim=Number(p.limit),v=Number(p.observed),max=Math.max(lim,v);
  const limit=100*lim/max, obs=100*v/max;
  track.style.setProperty("--limit",limit+"%");track.style.setProperty("--observation",obs+"%");
  track.dataset.kind=p.kind;track.append(node("i"),node("em"));
  const base=node("div",undefined,"precision-base");
  base.append(node("span","0"),node("span","最大舍入误差 "+p.limit+" "+t.unit));
  a.append(caption,track,base);
  rows.push(a);
  const message=p.kind==="inside"?"四舍五入可能造成这笔差额，请核对年报的取整规则。":p.kind==="edge"?"差额刚好达到估算上限，请核对年报的取整规则。":"仅靠四舍五入解释不了差额。请核对表名、正负号和年份。";
  rows.push(node("p",message,"paragraph"));
  if(t.disclosure&&r){
    const item=node("div",undefined,"precision-note");
    item.append(node("p",compactText(t.disclosure.excerpt,87)),button("核对第 "+t.disclosure.page+" 页的适用范围 ↗","textbtn",()=>filePage(r,t.disclosure.page)));
    rows.push(item);
  }else rows.push(node("p","年报里没找到取整说明，请查看原始明细。","paragraph"));
  const sameStep=new Set(t.values.map(digitsOf)).size===1;
  rows.push(node("p","每个数最多差末位的一半。例如保留到元，最多差 0.5 元。"+(sameStep?n+" 个数各按 "+(0.5*10**-digitsOf(t.values[0])).toFixed(digitsOf(t.values[0])+1)+" "+t.unit+" 计算。":"按各自的显示精度计算，再求和。")+"包含等式两侧。","paragraph"));
  rows.push(node("p","即使差额在范围内，仍要核对报表范围和取整方法。请保留原始差额。","paragraph"));
  pages(body,rows,{label:"四舍五入的影响"});
}

function readingPaper(r){
  const rows=[];
  for(const [i,item]of r.flow.rows.entries()){
    if(!item)continue;
    const d=r.reading?.[i];if(!d)continue;
    const line=node("section",undefined,"reading-row");
    line.append(node("strong",d.caption),node("p",d.current+"　/　"+d.prior+"　"+item.unit,"reading-raw"));
    if(d.note)line.append(node("span","附注编号 "+d.note+"　·　不计入金额"));
    if(/[（(]/.test(d.current+d.prior))line.append(node("span","括号表示负数"));
    const controls=node("div",undefined,"reading-links");
    controls.append(button("表头 "+item.headerPage+" ↗","textbtn",()=>filePage(r,item.headerPage,{heading:item.section,matrix:item.matrix})),
      button("金额 "+item.page+" ↗","textbtn",()=>filePage(r,item.page,item)));
    if(d.unitPage)controls.append(button("单位 "+d.unitPage+" ↗","textbtn",()=>filePage(r,d.unitPage)));
    line.append(controls);rows.push(line);
  }
  records("现金流量表的数字来自哪里？",rows,"合并现金流量表 · 左侧为本年，右侧为上年。点金额或页码可回到年报。");
}
function emptyReading(body,r){
  const pane=node("section",undefined,"empty-reading");
  pane.append(node("h2",r.hasText?"无法同时确认两年的金额":"这份 PDF 没有可提取的文字"));
  pane.append(node("p",r.hasText?"请检查文件是否完整，合并和母公司是否列在同一张表里。":"可手动填写，也可上传能复制文字的 PDF。"));
  const links=node("div",undefined,"reading-links");
  const focus=button("打开原件 ↗","textbtn",()=>filePage(r,1));
  const back=button("换一份 PDF","primary",()=>pick(0));
  links.append(focus,button("手动填数核对","textbtn manual-enter",()=>handSheet.start(r)),back);pane.append(links);
  body.append(pane);
}
// 金额复算由 Python Decimal 完成。图上仅用 Number 定位条形，精确数取自原值。
function flowFigure(host,report){
  const box=node("section",undefined,"flow-figure");
  const title=node("div",undefined,"flow-header");
  title.append(node("h2","公司的钱从哪里来？"));
  const plot=node("div",undefined,"cascade");
  const focus=node("div",undefined,"flow-focus"), details=button("","textbtn flow-tests");
  focus.setAttribute("role","status");
  const caption=node("p",undefined,"viewnote");
  if(report.cashScope)title.append(button("现金包括哪些钱 ↗","textbtn reading-link scope-entry",()=>cashScopeView(report)));
  else if(report.matrices?.length){
    const choices=node("div",undefined,"flow-lab-links");
    choices.append(button("区分合并列和公司列 ↗","textbtn reading-link matrix-start",()=>columnView(report)));
    if(report.supplement)choices.append(button("核对附注 ↗","textbtn reading-link read-supplement",()=>supplementProof(report)));
    title.append(choices);
  }
  else if(report.reading?.some(Boolean))title.append(button("查看金额出处 ↗","textbtn reading-link",()=>readingPaper(report)));
  box.append(title,caption,plot,focus,details);
  host.append(box);
  const names=["期初","经营","投资","筹资","汇率","期末"], indexes=[0,1,2,3,4,6];
  let selected=5;
  function draw(i){
    const source=report.flow;
    const open=(p,item)=>filePage(report,p,item);
    const rows=indexes.map(k=>source.rows[k]);
    const pass=source.tests.filter(t=>t.ok===true).length;
    const unknown=source.tests.filter(t=>t.ok===null).length;
    const gaps=source.tests.length-pass-unknown;
    details.textContent=pass+" / "+source.tests.length+" 项相符"+(gaps?" · "+gaps+" 项有差额":"")+(unknown?" · "+unknown+" 项待查":"")+"　查看计算过程 ↗";
    details.onclick=()=>reviewFlow(source,report);
    plot.hidden=focus.hidden=false;
    if(report?.original)title.querySelector("h2").textContent="顺丰控股 · 2024";
    if(!source.tests.slice(0,2).every(t=>t.ok)){
      caption.textContent="金额没对上或数据不全，暂时无法画图。请查看计算过程。";
      plot.hidden=focus.hidden=true;
      const issue=source.tests.slice(0,2).find(t=>!t.ok);
      let note=box.querySelector(".flow-gap");
      if(!note){note=node("p",undefined,"flow-gap");box.append(note);}
      note.textContent=issue.code+" · "+issue.title+"　"+(issue.reason?compactText(issue.reason,45):"差额 "+cash(issue.gap)+" "+issue.unit);
      if(report){
        if(issue.precision){
          note.textContent=issue.code+"　差额 "+sourceDigits(issue.gap)+" "+issue.unit+"。";
          note.append(button("看四舍五入影响 ↗","textbtn precision-open",()=>precisionPaper(issue,report)));
        }
        const skipped=skippedEntries(report);
        const blank=report.skipped?.find(x=>x.title==="合并现金流量表 · 汇率影响");
        if(blank)note.textContent="第 "+blank.page+" 页汇率影响未读全。两年的现金增减暂时无法完整核对。";
        if(issue.three){
          const a=issue.three;
          note.classList.toggle("three-match",a.matches);
          note.textContent="经营、投资、筹资合计 "+sourceDigits(a.total)+" "+a.unit+(a.matches?"，与净增加额一致。":"，与净增加额有差额。");
          details.textContent="现金来源核对 ↗";
        }
        const balance=source.tests[1];
        if(balance.ok===true){
          const line=node("div",undefined,"partial-proof");
          const desc=node("p","年末现金余额核对 · "+balance.unit);
          const formula=node("div",undefined,"partial-formula");
          [0,5,6].forEach((code,i)=>{
            const x=source.rows[code];
            const item=button("","partial-term",()=>open(x.page,x));
            item.append(node("span",["期初余额","净增加额","期末余额"][i]+" · 第 "+x.page+" 页 ↗"),node("strong",sourceDigits(x.value)));
            if(i)formula.append(node("b",i===1?"＋":"＝"));
            formula.append(item);
          });
          line.append(desc,formula);
          box.insertBefore(line,details);box.classList.add("with-balance");
          caption.textContent=issue.three?"年初余额加上全年现金增减，等于年末余额。汇率影响还需确认。":"年末余额能对上，现金增减的原因还需核实。";
        }
        if(skipped.length)box.append(button("查看未用于计算的 "+skipped.length+" 个项目 ↗","textbtn skipped-link",()=>records("这些项目为什么没参与计算？",skipped)));
      }
      return;
    }
    const unit=rows[0].unit;
    caption.textContent="合并现金流量表"+"　图示约数（亿元），选中任一项查看原值。";
    if(report?.cashScope)caption.textContent="贵州茅台 · 2024 年合并现金流量表　图示为亿元。";
    if(report?.original)caption.textContent="合并现金流量表 · 图示亿元，原文千元。";
    const bars=rows.map((x,j)=>{
      const n=Number(x.value),base=j===0||j===5?0:rows.slice(0,j).reduce((v,r)=>v+Number(r.value),0);
      return [base,base+n];
    });
    const low=Math.min(...bars.flat()),range=Math.max(...bars.flat())-low||1;
    const bottom=v=>100*(v-low)/range+"%";
    plot.style.setProperty("--zero",bottom(0));
    plot.replaceChildren();
    function inspect(j){
      selected=j;
      for(const [k,b] of [...plot.children].entries())b.setAttribute("aria-pressed",String(j===k));
      const x=rows[j];
      focus.replaceChildren(node("strong",x.label+"　"+sourceDigits(x.value)+" "+unit),
        button("第 "+x.page+" 页 ↗","textbtn",()=>open(x.page,x)));
      reveal(focus,0,3);
    }
    for(const [j,[a,b]] of bars.entries()){
      const btn=button("","flow-bar",()=>inspect(j));
      const col=node("i",undefined,j===0||j===5?"sum":b<a?"minus":"plus");
      col.style.bottom=bottom(Math.min(a,b));
      col.style.height=Math.abs(b-a)/range*100+"%";
      col.style.setProperty("--delay",j*55+"ms");
      const magnitude=Number(rows[j].value)*units[unit]/1e8;
      const rounded=magnitude!==0&&Math.abs(magnitude)<.005?(magnitude>0?"<0.01":"−不足0.01"):(magnitude>0&&j!==0&&j!==5?"+":"")+magnitude.toFixed(2).replace("-","−");
      btn.append(col,node("b",names[j]),node("span",rounded));
      const end=node("em");
      end.style.bottom=bottom(b);btn.append(end);
      btn.setAttribute("aria-label",names[j]+cash(rows[j].value)+unit);
      plot.append(btn);
    }
    inspect(selected);
  }
  draw(1);
}

function reviewKey(x){return JSON.stringify([x.page,x.section,x.label,x.value,x.unit,x.comparison]);}
function saveReview(report){
  const marks=report.items.map((x,index)=>({index,key:reviewKey(x),status:report.marks.get(x),note:report.notes.get(x)||""})).filter(x=>x.status);
  const data=JSON.stringify({format:"yuezheng-1",pdf:report.fingerprint,marks,followUp:report.followUp||{}},null,2);
  const a=node("a");a.href=URL.createObjectURL(new Blob([data],{type:"application/json"}));
  a.download="阅证批注_"+report.fingerprint.slice(0,10)+".json";a.click();setTimeout(()=>URL.revokeObjectURL(a.href),10000);
  report.dirty=false;
  return marks.length+Object.keys(report.followUp||{}).length;
}
function reviewTransfer(report,host,refresh){
  const tools=node("div",undefined,"review-file");
  const note=node("p",undefined,"viewnote");note.setAttribute("role","status");
  const key=reviewKey;
  const choose=node("input");choose.type="file";choose.accept=".json";choose.hidden=true;
  const save=button("保存本份批注 ↓","textbtn",()=>{
    const n=saveReview(report);
    note.textContent="已发起下载，含 "+n+" 条意见。请妥善保存批注文件。";
  });
  choose.onchange=async()=>{
    const file=choose.files[0];if(!file)return;
    try{
      if(file.size>5*1024*1024)throw Error("批注文件超过 5 MB。");
      const data=JSON.parse(await file.text());
      if(data?.format!=="yuezheng-1"||!Array.isArray(data.marks))throw Error("请选择阅证导出的批注文件。");
      if(data.pdf!==report.fingerprint)throw Error("批注来自另一份文件，请先打开保存批注时使用的 PDF。");
      const seen=new Set(), additions=[];
      for(const item of data.marks){
        const x=report.items[item?.index];
        if(!Number.isInteger(item?.index)||!x||key(x)!==item.key||seen.has(x)||!["已核对","有疑问"].includes(item.status)||typeof item.note!=="string"||item.note.length>1200)throw Error("批注中的金额与年报不一致，未改动当前意见。");
        seen.add(x);
        if(!report.marks.has(x))additions.push([x,item]);
      }
      const saved=Object.entries(data.followUp||{}),ids=new Set(reviewTopics(report).map(x=>x.id));
      if(saved.some(([id,val])=>!ids.has(id)||!decisions.slice(1).includes(val)))throw Error("核查重点与当前年报不一致，未改动当前意见。");
      const restored=saved.filter(([id])=>!report.followUp?.[id]);
      report.followUp={...Object.fromEntries(restored),...report.followUp};
      for(const [x,item] of additions){
        report.marks.set(x,item.status);
        if(item.status==="有疑问")report.notes.set(x,item.note);
      }
      refresh();
      note.textContent="恢复 "+(additions.length+restored.length)+" 项，已保留原有意见。导入内容须人工确认。";
    }catch(e){note.textContent=e instanceof SyntaxError?"无法识别，请选阅证批注 JSON 文件。":e.message;}
  };
  tools.append(save,button("恢复批注 ↑","textbtn",()=>{choose.value="";choose.click();}),choose,note);
  host.append(tools);
}

