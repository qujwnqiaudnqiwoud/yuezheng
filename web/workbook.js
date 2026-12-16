"use strict";
/* 在浏览器生成审阅时点快照。无外部库、无外链，用户备注不离开浏览器。
   Open XML 只写明确列出的字段，文件名、附注和批注始终用 inlineStr。 */
const workPaper=(()=>{
  const enc=new TextEncoder();
  const main="http://schemas.openxmlformats.org/spreadsheetml/2006/main";
  const types="http://schemas.openxmlformats.org/officeDocument/2006/relationships";
  const xml='<?xml version="1.0" encoding="UTF-8" standalone="yes"?>';
  const safe=t=>String(t??"").toWellFormed().replace(/[\x00-\x08\x0b\x0c\x0e-\x1f\ufffe\uffff]/g,"").replaceAll("&","&amp;").replaceAll("<","&lt;").replaceAll(">","&gt;").replaceAll('"',"&quot;");
  const letter=i=>String.fromCharCode(65+i);
  function table(name,title,headers,widths,freeze=1,filter=true){
    return {name,title,headers,widths,freeze,filter,rows:[]};
  }
  const asText=v=>String(v??"").replace(/^−/,"-");
  const valid=v=>/^-?\d+(?:\.\d+)?$/.test(asText(v))&&asText(v).replace(/[-.]/g,"").replace(/^0+/,"").length<=15;
  const amount=v=>v===null||v===undefined?"缺项":valid(v)?{value:asText(v),style:4}:asText(v);
  const formula=(f,val,style=4)=>({formula:f,value:val,style});
  const source=(col,id)=>"'年报金额明细'!"+col+id;
  function arrange(books,compare){
    const list=table("复核摘要","年报资金复核底稿",["文件","复核项目","记录"],[13,25,86],0,false);
    const pairs=table("版本对照","同一期间的两份年报，差额为第二份减第一份",
      ["报表","科目","单位","第一份","第二份","差额","原页一","原页二"],[23,32,14,26,26,26,16,16],2);
    const line=table("年报金额明细","本年、上年金额与核对状态",
      ["文件","报表","科目","本年","上年","单位","原页","人工状态"],[13,24,33,27,27,14,13,18],3);
    const details=table("原文摘录","原文、报表名称与 PDF 页码",
      ["文件","报表","原页","科目","原文摘录"],[13,24,13,30,74],2);
    const flow=table("现金流复算","合并现金流量表双期复算",
      ["文件","编号","对照关系","差额","单位","结论","原页"],[13,14,56,26,14,15,18],2);
    const notes=table("待核事项","已标记的疑问、未读到的金额和核查建议",
      ["文件","性质","报表或科目","原页","问题和下一步核查建议"],[13,17,40,15,75],2);
    const insight=table("经营与现金","合并口径 · 原文金额及计算依据",["文件","项目","本期","上期","单位或说明","原页"],[10,32,26,26,53,10]);
    const industries=table("行业比较","同年同业对照 · 样本不含本公司，展示值取两位小数",["文件","年度","行业","指标","本公司","中位数","均值","样本数","低于本公司的家数","数据日期","来源"],[9,10,21,30,18,18,18,12,24,15,55]);
    const members=table("同行样本","东方财富 · 按年度和行业匹配，排除本公司。名次按未舍入值计算",["文件","年度","行业","代码","简称","货币资金（亿元）","资金占比（%）","资产负债率（%）","公告日期"],[9,10,20,12,20,23,21,23,18]);
    const ids=new Map();
    function addNote(no,kind,title,page,content){
      const parts=String(content||"有疑问，尚未填写具体原因。").replace(/\r\n?/g,"\n").split("\n");
      let first=true;
      for(const part of parts){
        const chars=Array.from(part);
        do{notes.rows.push([no,first?kind:kind+"续",title,page,chars.splice(0,84).join("")]);first=false;}while(chars.length);
      }
    }
    for(const [idx,r] of books.entries()){
      const no=idx+1;
      if(r.items.length){
        for(const t of reviewTopics(r)){
          const status=r.followUp?.[t.id]||"待复核";
          list.rows.push([no,t.title,status+"。"+t.reason]);
          addNote(no,"核查重点",t.title,"",status+"。"+t.advice);
        }
      }
      if(r.study){
        const s=r.study,d=s.peer;
        for(const x of Object.values(s.rows))insight.rows.push([no,x.label,amount(x.value),amount(x.comparison),x.unit,x.page]);
        const q=s.quality;
        insight.rows.push([no,"每 1 元净利润对应的经营现金净额",amount(q[0].ratio),amount(q[1].ratio),"经营现金净额 ÷ 合并净利润。利润非正或缺项不计算",""]);
        insight.rows.push([no,"经营现金净额减合并净利润",amount(q[0].spread),amount(q[1].spread),"元",""]);
        for(const [k,v] of s.changes)insight.rows.push([no,s.rows[k].label+"变动",amount(v),"","本期减上期（元）"+(s.balanced?"，合计与年报一致":"，仅列可比项"),s.rows[k].page]);
        for(const [i,v]of q.entries()){
          const proof=v.note;if(!proof)continue;
          addNote(no,"净利润调节",i?"上期":"本期",proof.page,proof.mismatch?proof.mismatch+(proof.policy?"第 "+proof.policy+" 页。"+proof.explain:""):"存货、经营性应收与经营性应付调节合计 "+proof.subtotal+" 元。其他调节净额按差额倒算为 "+proof.other+" 元。");
        }
        if(d.metrics){
          d.metrics.forEach((m,j)=>industries.rows.push([no,d.year,d.industry,studyMetrics[j]+(j?"（%）":"（亿元）"),amount(m.own),amount(m.median),amount(m.mean),d.n,m.below,d.date,d.source]));
          for(const [code,name,date,a,b,c] of d.members)members.rows.push([no,d.year,d.industry,code,name,amount(a),amount(b),amount(c),date]);
        }else list.rows.push([no,"行业比较",d.reason]);
        for(const f of s.flags)addNote(no,"经营复核",f.title,[...new Set(f.keys.map(k=>s.rows[k].page))].join("、"),f.desc+f.action);
      }
      const first=line.rows.length+6;
      for(const item of r.items){
        ids.set(item,line.rows.length+6);
        const decision=r.marks.get(item)||"待核对";
        line.rows.push([no,item.section,item.label,amount(item.value),amount(item.comparison),item.unit,item.page,decision]);
        details.rows.push([no,item.section,item.page,item.label,item.excerpt]);
        if(decision==="有疑问")addNote(no,"人工疑问",item.section+" "+item.label,item.page,r.notes.get(item));
      }
      const end=line.rows.length+5;
      list.rows.push([no,"公司与报告期",(r.issuer||"主体待核对")+"  "+(r.year?r.year+" 年":"年度待核对")],
        [no,"原件",r.name],[no,"SHA-256",r.fingerprint],[no,"识别到的金额数",r.items.length]);
      for(const mark of ["有疑问","待核对","已核对"]){
        const num=r.items.filter(x=>(r.marks.get(x)||"待核对")===mark).length;
        list.rows.push([no,mark,first<=end?formula('COUNTIF(\'年报金额明细\'!I'+first+':I'+end+',"'+mark+'")',num,3):0]);
      }
      if(r.publicFull)list.rows.push([no,"全文链接",r.sourceURL],[no,"原件页数",r.pages]);
      if(r.cashBridge)r.cashBridge.forEach((eq,i)=>addNote(no,"货币资金与期末现金",i?"上期":"本期","125、156、209、134","货币资金 − 受限货币资金 − 应计利息 ＋ 可随时支付的其他款项 ＝ 期末现金及现金等价物。\n"+eq));
      if(r.original){
        list.rows.push([no,"节选来源","第 1、2 页取自顺丰控股 2024 年报 PDF 第 "+r.original.pages.join("、")+" 页。"]);
        list.rows.push([no,"全文链接",r.original.url],[no,"完整年报文件校验码",r.original.sha256]);
      }
      if(r.cashScope){
        const b=r.cashScope;
        addNote(no,"两张报表的统计范围","现金构成","68、117","现金 "+b.cash+" 元，已含存放同业 "+b.peers+" 元。加现金等价物 "+b.equiv+" 元与期末数 "+b.end+" 元相符。");
        addNote(no,"两张报表的统计范围","受限分类","86、103","受限货币资金 "+b.reserve+" 元，受限拆出资金 "+b.fixed+" 元。合计不能全部从货币资金扣除。");
        addNote(no,"两表差额","现金及现金等价物减货币资金","58、68","期末相差 "+b.endLessMoney+" 元。两表范围不同，不能据此反推受限资金。");
      }
      for(const h of r.matrices||[]){
        const sequence=h.columns.map((v,i)=>String.fromCharCode(65+i)+" "+v.year+"年"+v.scope).join("，");
        addNote(no,"年报中的列顺序",h.title,h.page,sequence+"。单位为"+h.unit+"，正式复算只用合并。");
      }
      if(r.companyCheck?.endDelta!==undefined){
        const same=r.companyCheck.tests.filter(x=>x.ok===true).length;
        addNote(no,"集团与公司","期末现金及现金等价物",r.flow.rows[6].page,"合并减"+r.companyCheck.scope+"为 "+r.companyCheck.endDelta+" "+r.flow.rows[6].unit+"。"+r.companyCheck.scope+"列单独验算 "+same+" / 5 相符，两个口径须分开。");
      }
      if(r.supplement){
        const y=r.supplement;
        addNote(no,"同份年报核对","合并项目附注四(57)(b)","全文 209","附注第 138 页说明单位为人民币千元。现金构成加总为 "+y.computed[0]+" 千元，上期 "+y.computed[1]+" 千元。附注减主表差额依次为 "+y.gaps.join("、")+" 千元。");
      }
      for(const a of r.actions||[]){
        addNote(no,a.kind,a.title,a.where,a.reason);
      }
      const scopes=r.scopeReview;
      if(scopes?.total){
        list.rows.push([no,"合并与母公司同名行",scopes.total+" 对可比，"+scopes.same+" 对本期相同，"+scopes.sameBoth+" 对双期相同。"]);
        for(const x of scopes.pairs.filter(row=>row.current)){
          const a=r.items[x.group],b=r.items[x.parent];
          addNote(no,"核对表头",x.label,a.page+"、"+b.page,(x.prior?"两年金额都相同":"只有本年金额相同")+"，金额相同仍要看清表名。合并表从第 "+a.headerPage+" 页起，母公司表从第 "+b.headerPage+" 页起。");
        }
      }
      const arr=r.flow.rows;
      const get=i=>arr[i]&&r.items.find(x=>x.section===arr[i].section&&x.label===arr[i].label&&x.page===arr[i].page);

      for(const [i,t] of r.flow.tests.entries()){
        const n=flow.rows.length+6;
        const keys=t.terms.map(term=>[get(term.row),term.side]);
        const cols=keys.map(([x,key])=>source(key==="value"?"E":"F",ids.get(x)));
        const label=cashCheckName(t)+"（"+t.rule+"）";
        const ok=typeof t.ok==="boolean";
        let gap=ok?amount(t.gap):"待核";
        let verdict=ok?t.ok?"相符":"有差异":"暂停";
        if(ok&&keys.every(([x,key])=>x&&ids.has(x)&&valid(x[key]))&&valid(t.gap)){
          const precision=Math.max(2,...keys.map(([x,key])=>(x[key].split(".")[1]||"").length));
          const f=cols.slice(0,-1).join("+")+"-"+cols.at(-1);
          gap=formula('IF(COUNT('+cols.join(",")+')='+cols.length+',ROUND('+f+','+precision+'),"待核")',t.gap);
          verdict=formula('IF(E'+n+'="待核","暂停",IF(E'+n+'=0,"相符","有差异"))',verdict,5);
        }
        flow.rows.push([no,t.code,label,gap,t.unit||"待核",verdict,t.pages.join("、")||"未找到页码"]);
        if(t.three)addNote(no,"现金来源核对",cashCheckName(t),t.pages.join("、"),
          "经营、投资、筹资合计 "+t.three.total+" "+t.three.unit+"，与年报现金净增加额相差 "+t.three.gap+" "+t.three.unit+"。未补记汇率影响，含汇率的公式仍缺数据。");
        if(!ok)addNote(no,"暂时无法核对",cashCheckName(t),t.pages.join("、"),t.reason);
        else if(!t.ok)addNote(no,"金额有差异",cashCheckName(t),t.pages.join("、"),"对照差额 "+t.gap+" "+t.unit+"。"+label);
      }
      for(const t of r.flow.tests.filter(t=>t.precision)){
        const limit=t.precision.limit+" "+t.unit;
        addNote(no,"检查四舍五入",cashCheckName(t),t.pages.join("、"),"按年报保留的小数位数，四舍五入最多可能造成的差额为 "+limit+"。"+t.precision.label+"。表内仍显示原始差额。");
        if(t.disclosure)addNote(no,"尾数说明",cashCheckName(t),t.disclosure.page,t.disclosure.excerpt);
      }
      for(const x of r.skipped||[])addNote(no,"未采纳",x.title,x.page,x.reason);
      const seen=new Set();
      for(const x of [...r.insights.reliability,...r.insights.safety,...r.insights.risk]){
        if(seen.has(x.detail))continue;
        seen.add(x.detail);addNote(no,"核查线索",x.title,x.page,x.detail);
      }
      if(r.modelPicks?.length){
        list.rows.push([no,"建议核查的科目",r.recommendationModel]);
        for(const x of r.modelPicks){
          const item=r.items[x.id];
          addNote(no,"建议怎么查",item.section+" "+item.label,item.page,x.title+"。"+x.next);
        }
      }
      for(const text of r.limitations||[])list.rows.push([no,"核对范围",text]);
    }
    if(books.length===2&&compare){
      for(const {x,y,delta} of versionPairs(books[0],books[1])){
        const row=pairs.rows.length+6;
        let gap=amount(delta);
        const left=source("E",ids.get(x)),right=source("E",ids.get(y));
        const decimals=Math.max(2,(asText(delta).split(".")[1]||"").length);
        if(valid(x.value)&&valid(y.value)&&valid(delta)){
          gap=formula('IF(COUNT(E'+row+':F'+row+')=2,ROUND(F'+row+'-E'+row+','+decimals+'),"待核")',asText(delta));
        }
        const link=(v,ref)=>valid(v)?formula('IF('+ref+'="","待核",'+ref+')',v):amount(v);
        pairs.rows.push([x.section,x.label,x.unit,link(x.value,left),link(y.value,right),gap,x.page,y.page]);
      }
    }
    if(books.length===2)list.rows.push(["两份","比较条件",pairs.rows.length?"已确认公司、年份、报表范围和单位相同，仅比较一一对应的项目。":"报表范围还没确认，或找不到对应科目，暂不计算两份年报的差额。"]);
    list.rows.push(["全部","使用说明","原文与待核事项保留导出时的记录。缺行不作零处理，按 PDF 阅读器的页码查找。"],
      ["全部","复核人签字","　　　　　　　　　　　　　日期　　　　　　年　　　月　　　日"]);
    if(!notes.rows.length)notes.rows.push(["全部","未记录","","","未生成待核事项。请逐项核实原件。"]);
    return [list,...(pairs.rows.length?[pairs]:[]),flow,notes,line,details,insight,industries,members].filter(t=>t.rows.length);
  }

  const border='<border><left/><right/><top/><bottom/><diagonal/></border>';
  const line='<border><left/><right/><top/><bottom style="thin"><color rgb="FF202020"/></bottom><diagonal/></border>';
  const formats=[[0,0,0,"left"],[1,1,0,"left"],[2,1,0,"center"],[0,0,0,"right"],[0,0,164,"right"],[0,0,0,"right"]];
  const styles=xml+'<styleSheet xmlns="'+main+'"><numFmts count="1"><numFmt numFmtId="164" formatCode="#,##0.00########"/></numFmts>'+
    '<fonts count="3">'+[10,14,10].map((n,i)=>'<font>'+(i?'<b/>':'')+'<sz val="'+n+'"/><color rgb="FF151515"/><name val="'+(i?"黑体":"宋体")+'"/></font>').join("")+'</fonts>'+
    '<fills count="2"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill></fills>'+
    '<borders count="2">'+border+line+'</borders><cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>'+
    '<cellXfs count="'+formats.length+'">'+formats.map(([font,b,num,align])=>'<xf numFmtId="'+num+'" fontId="'+font+'" fillId="0" borderId="'+b+'" xfId="0" applyFont="1" applyNumberFormat="1" applyBorder="1" applyAlignment="1"><alignment horizontal="'+align+'" vertical="center" wrapText="'+(num||font===1?0:1)+'"/></xf>').join("")+
    '</cellXfs><cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles></styleSheet>';
  function cell(v,ref,style){
    const f=v?.formula, number=typeof v==="number"||v?.style===4||(v?.style===3&&f);
    const start='<c r="'+ref+'" s="'+(style??v?.style??(number?3:0))+'"';
    if(v===""&&style===1)return start+'/>';
    if(f)return start+' t="'+(number?"n":"str")+'"><f>'+safe(f)+'</f><v>'+safe(v.value)+'</v></c>';
    if(number)return start+' t="n"><v>'+safe(v?.value??v)+'</v></c>';
    return start+' t="inlineStr"><is><t xml:space="preserve">'+safe(v)+'</t></is></c>';
  }
  const lines=(v,w)=>String(v?.value??v??"").split("\n").reduce((s,k)=>s+Math.max(1,Math.ceil(Array.from(k).reduce((n,c)=>n+(c.charCodeAt(0)>127?2:1),0)/(w-3))),0);
  function sheet(t){
    const tail=letter(t.headers.length),last=t.rows.length+5;
    function row(values,n,ht,style){
      return '<row r="'+n+'" ht="'+ht+'" customHeight="1">'+values.map((v,i)=>cell(v,letter(i+1)+n,style)).join("")+'</row>';
    }
    const gutter=t.freeze+1;
    const pane=t.freeze?'<pane xSplit="'+gutter+'" ySplit="5" topLeftCell="'+letter(gutter)+'6" activePane="bottomRight" state="frozen"/>':"";
    const data=t.rows.map((cells,i)=>row(cells,i+6,Math.min(385,18*Math.max(...cells.map((v,j)=>lines(v,t.widths[j])))+2))).join("");
    const cols=[2.82,...t.widths].map((w,i)=>'<col min="'+(i+1)+'" max="'+(i+1)+'" width="'+w+'" customWidth="1"/>').join("");
    return xml+'<worksheet xmlns="'+main+'"><sheetPr><pageSetUpPr fitToPage="1"/></sheetPr><dimension ref="B2:'+tail+last+'"/>'+
      '<sheetViews><sheetView showGridLines="0" workbookViewId="0">'+pane+'</sheetView></sheetViews><sheetFormatPr defaultRowHeight="14"/><cols>'+cols+'</cols>'+
      '<sheetData>'+row([t.title,...Array(t.headers.length-1).fill("")],2,30,1)+row([t.name],3,21)+row(t.headers,5,25,2)+data+'</sheetData>'+
      (t.filter?'<autoFilter ref="B5:'+tail+last+'"/>':"")+
      '<mergeCells count="1"><mergeCell ref="B2:'+tail+'2"/></mergeCells>'+
      '<pageMargins left="0.25" right="0.25" top="0.25" bottom="0.25" header="0.12" footer="0.12"/>'+
      '<pageSetup paperSize="9" orientation="landscape" fitToWidth="1" fitToHeight="0"/></worksheet>';
  }

  // 标准 ZIP STORE，纯浏览器打包，兼容离线与非安全上下文。
  const crcTable=Array.from({length:256},(_,i)=>{
    let x=i;
    for(let j=0;j<8;j++)x=x&1?(x>>>1)^0xedb88320:x>>>1;
    return x;
  });
  function zip(files){
    const body=[],central=[];
    let total=0,bytes=0;
    function le(n,count){return Array.from({length:count},(_,j)=>(n>>>(8*j))&255);}
    for(const [path,content] of files){
      const data=enc.encode(content),name=enc.encode(path);
      let hash=0xffffffff;
      for(const x of data)hash=(hash>>>8)^crcTable[(hash^x)&255];
      const spec=[20,0,0,8,0,0,0,0,33,0,...le(hash^0xffffffff,4),...le(data.length,4),...le(data.length,4),...le(name.length,2),0,0];
      const header=Uint8Array.from([80,75,3,4,...spec,...name]);
      const ref=Uint8Array.from([80,75,1,2,20,0,...spec,0,0,0,0,0,0,0,0,0,0,...le(total,4),...name]);
      central.push(ref);body.push(header,data);
      total+=header.length+data.length;bytes+=ref.length;
    }
    const count=le(files.length,2),end=Uint8Array.from([80,75,5,6,0,0,0,0,...count,...count,...le(bytes,4),...le(total,4),0,0]);
    return new Blob([...body,...central,end],{type:"application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"});
  }
  function packageSheets(sheets){
    const rels=entries=>xml+'<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">'+entries.map(([kind,path],i)=>'<Relationship Id="rId'+(i+1)+'" Type="'+types+'/'+kind+'" Target="'+path+'"/>').join("")+'</Relationships>';
    const addresses=sheets.map((_,i)=>"worksheets/sheet"+(i+1)+".xml");
    const files=[["[Content_Types].xml",xml+'<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types"><Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/>'+
      [["workbook.xml","sheet.main"],["styles.xml","styles"],...addresses.map(p=>[p,"worksheet"])].map(([p,k])=>'<Override PartName="/xl/'+p+'" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.'+k+'+xml"/>').join("")+'</Types>'],
      ["_rels/.rels",rels([["officeDocument","xl/workbook.xml"]])],["xl/styles.xml",styles],
      ["xl/_rels/workbook.xml.rels",rels([...addresses.map(p=>["worksheet",p]),["styles","styles.xml"]])],
      ["xl/workbook.xml",xml+'<workbook xmlns="'+main+'" xmlns:r="'+types+'"><bookViews><workbookView activeTab="0"/></bookViews><sheets>'+
        sheets.map((t,i)=>'<sheet name="'+t.name+'" sheetId="'+(i+1)+'" r:id="rId'+(i+1)+'"/>').join("")+'</sheets><definedNames>'+
        sheets.map((t,i)=>t.freeze?'<definedName name="_xlnm.Print_Titles" localSheetId="'+i+'">\''+t.name+'\'!$1:$5</definedName>':"").join("")+
        '</definedNames><calcPr calcId="191029" calcMode="autoNoTable" iterate="1" iterateCount="100" iterateDelta="0.001" fullCalcOnLoad="1"/></workbook>']];
    sheets.forEach((t,i)=>files.push(["xl/"+addresses[i],sheet(t)]));
    return zip(files);
  }
  return {arrange,packageSheets};
})();

async function exportPaper(){
  const body=paper("导出复核底稿","note-paper paper-export",true);
  const host=node("div");body.append(host);
  const task=taskProgress(host,"在浏览器内生成 Excel",["核对报告","整理批注","生成底稿"]);
  const paint=()=>new Promise(done=>requestAnimationFrame(()=>requestAnimationFrame(done)));
  const inputs=reports.filter(Boolean);
  const useBoth=confirmed;
  try{
    task.update(0,"读取 "+inputs.length+" 份年报的报表项目。");
    await paint();
    if(!inputs.length||!inputs.some(r=>r.items.length))throw Error("没有可导出的识别项目，请先核对年报。");
    task.update(1,"保留未确认的项目与核对意见。");
    const sheets=workPaper.arrange(inputs,useBoth);
    await paint();
    task.update(2,"写入 "+sheets.length+" 张工作表。");
    const blob=workPaper.packageSheets(sheets);
    if(!body.isConnected||!el("modal").open||!body.contains(host))return;
    const link=node("a","再下载一次 ↓","textbtn download-paper");
    link.download="阅证_年报复核底稿.xlsx";link.href=URL.createObjectURL(blob);
    el("modal").addEventListener("close",()=>setTimeout(()=>URL.revokeObjectURL(link.href),10000),{once:true});
    body.append(link);link.click();
    task.finish("已生成 "+sheets.length+" 张工作表。请在下载列表中查看。");
  }catch(error){task.fail(error.message||"未完成导出，请返回后重试。");}
}
