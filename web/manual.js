"use strict";
/* 手录纸只在当前标签页内计算，金额用十进制定点。PDF 的原始候选、模型请求与正式复算均不读取手录值。 */
const handSheet=(()=>{
  const labels=["期初余额","经营净额","投资净额","筹资净额","汇率影响","净增加额","期末余额"];
  const units=["元","千元","万元","百万元","亿元"];
  const scopes=["合并","母公司","公司"];
  const version="yuezheng-manual-1";
  const blank=()=>({scope:"",unit:"",rows:labels.map(()=>["","",""])});
  function money(value){
    if(typeof value!=="string"||value.length>46)throw Error("金额过长，请核对原件。");
    let text=value.trim().replaceAll("，",",").replace(/[－−]/g,"-");
    if(!text||["—","-","–"].includes(text))return null;
    if(/^(\(.*\)|（.*）)$/.test(text))text="-"+text.slice(1,-1).trim();
    if(!/^[+-]?(?:[0-9]{1,3}(?:,[0-9]{3})+|[0-9]+)(?:\.[0-9]{1,8})?$/.test(text))throw Error("请核对逗号、括号和小数位。");
    const [a,b=""]=text.replaceAll(",","").split(".");
    if(a.replace(/^[+-]/,"").length>24)throw Error("整数最多 24 位。");
    return BigInt(a+b.padEnd(8,"0"));
  }
  function shown(x){
    const s=(x<0n?-x:x).toString().padStart(9,"0");
    const rest=s.slice(-8).replace(/0+$/,"");
    return (x<0n?"-":"")+s.slice(0,-8)+(rest?"."+rest:"");
  }
  function validate(data,r){
    if(!data||!scopes.includes(data.scope)&&data.scope!==""||!units.includes(data.unit)&&data.unit!==""||!Array.isArray(data.rows)||data.rows.length!==7)
      throw Error("手动填数文件的列名或行数不符。");
    function invalid(i,j,msg){
      const error=Error(msg);error.at=[i,j];throw error;
    }
    const rows=data.rows.map((line,i)=>{
      if(!Array.isArray(line)||line.length!==3||line.some(x=>typeof x!=="string"))throw Error("手动填数文件的金额格式不正确。");
      const [a,b,p]=line;
      for(let k=0;k<2;k++)try{money(line[k])}catch(err){invalid(i,k,labels[i]+(k?"上年":"本年")+" · "+err.message)}
      if(p&&(!/^[1-9]\d{0,2}$/.test(p)||+p>r.pages))invalid(i,2,labels[i]+"的页码应在 1 至 "+r.pages+" 之间。");
      return [a,b,p];
    });
    return {scope:data.scope,unit:data.unit,rows};
  }
  function check(data,r){
    const copy=validate(data,r);
    const out=[];
    function one(name,ids,fields){
      const missing=[],values=[],proof=[];
      for(const [k,id] of ids.entries()){
        const row=copy.rows[id],side=fields[k],v=money(row[side]);
        if(v===null)missing.push(labels[id]+(side?"上年":"本年"));
        else if(!row[2])missing.push(labels[id]+"页码");
        values.push(v===null?null:shown(v));
        if(row[2])proof.push(+row[2]);
      }
      const paused=!!missing.length||!copy.scope||!copy.unit;
      const gap=paused?null:shown(values.slice(0,-1).reduce((a,b)=>a+money(b),0n)-money(values.at(-1)));
      out.push({code:"M0"+(out.length+1),name,missing,values,gap,pages:[...new Set(proof)]});
    }
    for(const [k,name] of ["本年","上年"].entries()){
      one(name+"净增加额",[1,2,3,4,5],[k,k,k,k,k]);
      one(name+"期末余额",[0,5,6],[k,k,k]);
    }
    one("本年初和上年末",[0,6],[0,1]);
    return out;
  }
  function save(r){
    const draft=validate(r.pen||blank(),r);
    const tests=check(draft,r);
    const payload={format:version,source:"手工复算，用户录入。页码为人工标注，尚未核验。",pdf:r.fingerprint,
      fields:["本年","上年","PDF 页码"],items:labels,draft,tests};
    const a=node("a");a.href=URL.createObjectURL(new Blob([JSON.stringify(payload,null,2)],{type:"application/json"}));
    a.download="阅证_手录复算_"+r.fingerprint.slice(0,10)+".json";
    a.click();setTimeout(()=>URL.revokeObjectURL(a.href),10000);
    r.penDirty=false;
  }
  function resume(data,r){
    if(data?.format!==version)throw Error("请选择本页导出的手录复算 JSON。");
    if(data.pdf!==r.fingerprint)throw Error("草稿对应另一份 PDF，已保留当前内容。");
    return validate(data.draft,r);
  }
  function start(r){
    const body=paper("按年报填写现金流量表","manual-paper",true);
    const draft=r.pen||(r.pen=blank());
    const large=node("section",undefined,"manual-desk");
    const doc=node("div",undefined,"manual-doc"),fields=node("div",undefined,"manual-form");
    const bar=node("div",undefined,"manual-head"),foot=node("div",undefined,"manual-foot");
    const hint=node("p","可按左侧科目顺序粘贴两列，空白保留为缺项。","manual-status");
    hint.setAttribute("role","status");
    let segment=0,active=0,displayPage=0,visible=false;
    let currentImage="",req=0,pan={x:.5,y:.5},zoom=1,handle;
    let ctrl=null;
    const rel=()=>body.contains(large)&&large.isConnected;
    function message(s,bad=false){hint.textContent=s;hint.dataset.warn=bad;}
    const dirty=()=>{r.penDirty=true};
    function select(name,key,list){
      const sel=node("select");sel.setAttribute("aria-label",name);sel.add(new Option(name,""));
      list.forEach(v=>sel.add(new Option(v,v)));
      sel.value=draft[key];sel.onchange=()=>{draft[key]=sel.value;dirty();message("按原文填列，负数可用括号。")};
      return sel;
    }
    const scope=select("表别","scope",scopes),unit=select("单位","unit",units);
    const open=button("看原页","textbtn manual-open",()=>{visible=!visible;viewSide()});
    bar.append(scope,unit,node("span","金额仅保存在本页。","manual-local"),open);
    const paperBox=node("div",undefined,"manual-preview");
    const image=node("img"),loading=node("p","准备原件…","manual-wait");
    image.alt="当前核对的原始 PDF 页面";image.draggable=false;
    const popup=node("a","原 PDF ↗","textbtn paperlink");
    popup.target="_blank";popup.rel="noopener";popup.href=r.url;
    const go=node("form",undefined,"manual-nav");
    const pnum=node("input");pnum.type="number";pnum.min=1;pnum.max=r.pages;pnum.required=true;
    pnum.setAttribute("aria-label","PDF 页码");
    const jump=node("button","查页","textbtn manual-jump");jump.type="submit";
    const minus=button("−","textbtn manual-smaller",()=>adjust(zoom/1.45));
    const plus=button("＋","textbtn manual-larger",()=>adjust(zoom*1.45));
    minus.setAttribute("aria-label","缩小原件");plus.setAttribute("aria-label","放大原件，拖动可换位置");
    const fit=button("整页","textbtn",()=>{pan={x:.5,y:.5};adjust(1)});
    const down=button("下一页","textbtn manual-down",()=>showPage(displayPage+1));
    const prev=button("上一页","textbtn manual-up",()=>showPage(displayPage-1));
    go.append(pnum,node("span","/ "+r.pages),jump,minus,plus,fit);
    const bottom=node("div",undefined,"manual-nav");bottom.append(prev,popup,down);
    go.onsubmit=e=>{e.preventDefault();if(pnum.checkValidity())showPage(+pnum.value)};
    paperBox.append(image,loading);
    doc.append(go,paperBox,bottom);
    function viewSide(){
      large.classList.toggle("previewing",visible);
      open.textContent=visible?"填金额":"看原页";
      if(!currentImage&&doc.clientWidth&&!handle)showPage(defaultPage());
      layout();
    }
    function layout(){
      if(!image.naturalHeight||!paperBox.clientHeight||image.hidden)return;
      let w=paperBox.clientWidth,h=paperBox.clientHeight;
      const fit=Math.min(w/image.naturalWidth,h/image.naturalHeight);
      const iw=image.naturalWidth*fit*zoom,ih=image.naturalHeight*fit*zoom;
      const shift=(view,extent,part)=>extent<=view?(view-extent)/2:-(extent-view)*part;
      Object.assign(image.style,{width:iw+"px",height:ih+"px",left:shift(w,iw,pan.x)+"px",top:shift(h,ih,pan.y)+"px"});
      minus.disabled=zoom<=1;plus.disabled=zoom>=5;
    }
    function adjust(v){zoom=Math.min(5,Math.max(1,v));layout()}
    const bound=x=>Math.max(0,Math.min(1,x));
    paperBox.tabIndex=0;paperBox.setAttribute("aria-label","原页，使用方向键或拖动调整放大位置");
    paperBox.onkeydown=e=>{
      const step={ArrowUp:[0,-.15],ArrowDown:[0,.15],ArrowLeft:[-.15,0],ArrowRight:[.15,0]}[e.key];
      if(step){e.preventDefault();pan={x:bound(pan.x+step[0]),y:bound(pan.y+step[1])};layout()}
    };
    let drag;
    paperBox.onpointerdown=e=>{
      if(e.button!==0)return;paperBox.setPointerCapture(e.pointerId);drag=[e.clientX,e.clientY,pan.x,pan.y];
    };
    paperBox.onpointermove=e=>{
      if(!drag)return;
      pan.x=bound(drag[2]-(e.clientX-drag[0])/Math.max(1,image.offsetWidth-paperBox.clientWidth));
      pan.y=bound(drag[3]-(e.clientY-drag[1])/Math.max(1,image.offsetHeight-paperBox.clientHeight));
      layout();
    };
    paperBox.onlostpointercapture=()=>{drag=null};
    function defaultPage(){return displayPage||+draft.rows[active][2]||(r.fourCase?11:r.flow?.rows?.find(Boolean)?.page||1)}
    async function showPage(i){
      if(!Number.isInteger(i)||i<1||i>r.pages)return;
      pnum.value=i;if(displayPage===i&&currentImage&&!image.hidden)return;
      displayPage=i;pan={x:.5,y:.5};zoom=1;
      popup.href=r.url+"#page="+i;
      prev.disabled=i<=1;down.disabled=i>=r.pages;
      ctrl?.abort();ctrl=new AbortController();
      const ticket=++req;
      loading.hidden=false;loading.textContent="读取第 "+i+" 页…";
      image.hidden=true;handle=true;
      try{
        const fd=new FormData();if(r.sourceFile.publicSF)fd.append("publicDigest",r.fingerprint);else fd.append("file",r.sourceFile);fd.append("page",String(i));
        const res=await fetch("./api/page",{method:"POST",body:fd,signal:ctrl.signal});
        if(!res.ok)throw Error("原页暂时打不开，请点原 PDF。");
        const blob=await res.blob();
        if(req!==ticket)return;
        if(currentImage)URL.revokeObjectURL(currentImage);
        currentImage=URL.createObjectURL(blob);
        image.src=currentImage;await image.decode();
        if(req!==ticket)return;
        loading.hidden=true;image.hidden=false;layout();
      }catch(err){
        if(req===ticket)loading.textContent="暂时无法预览，可点原 PDF 查看。";
      }finally{if(req===ticket)handle=false}
    }
    const observer=new ResizeObserver(()=>{if(!rel())return;viewSide()});
    const clean=()=>{
      req++;ctrl?.abort();observer.disconnect();
      if(currentImage)URL.revokeObjectURL(currentImage);end.disconnect();
    };
    const end=new MutationObserver(()=>{if(!rel()&&!dialogHistory.some(s=>s.children.includes(large)))clean()});
    end.observe(body,{childList:true});
    el("modal").addEventListener("close",clean,{once:true});
    const lineStore=[];
    function warn(err){
      if(err.at){
        const [i,j]=err.at;visible=false;viewSide();updateLine(i);
        const field=lineStore[i].querySelectorAll("input")[j];
        field.setAttribute("aria-invalid","true");field.focus({preventScroll:true});field.select();
      }
      message(err.message,true);
    }
    const group=node("div",undefined,"manual-lines");
    const head=node("div",undefined,"manual-row manual-caption");
    for(const v of ["科目","本年","上年","页"])head.append(node("strong",v));
    function grid(){
      const count=large.clientHeight>=390?7:large.clientHeight>=251?4:2;
      const size=Math.min(7,count);
      active=Math.max(0,Math.min(active,6));segment=Math.floor(active/size);
      const start=segment*size,finish=Math.min(start+size,7);
      lineStore.forEach((line,i)=>{line.hidden=i<start||i>=finish;line.dataset.current=i===active});
      slot.textContent=(start+1)+"–"+finish+" / 7";
      left.disabled=!start;right.disabled=finish===7;
      pager.hidden=size===7;
      return {start,finish};
    }
    function updateLine(i,backToSource=false){
      active=i;grid();
      if(backToSource){visible=true;viewSide();showPage(+draft.rows[i][2]||defaultPage())}
    }
    labels.forEach((name,i)=>{
      const line=node("div",undefined,"manual-row");
      const link=button(name,"manual-label",()=>updateLine(i,true));
      link.title="看"+name+"所在页";
      line.append(link);
      draft.rows[i].forEach((v,j)=>{
        const input=node("input");
        input.type="text";input.autocomplete="off";input.spellcheck=false;
        input.placeholder=j===2?"页":"—";input.value=v;
        input.inputMode=j===2?"numeric":"text";input.dataset.row=i;input.dataset.key=j;
        input.setAttribute("aria-label",name+["本年","上年","原件页码"][j]);
        input.onfocus=()=>updateLine(i);
        input.oninput=()=>{
          dirty();draft.rows[i][j]=input.value;
          input.removeAttribute("aria-invalid");
          message(j===2?"请填写 PDF 阅读器中的页码。":"金额留空即暂停相关检查。可粘贴两列或整张七行表。");
        };
        input.onkeydown=e=>{
          if(e.key==="Enter"){
            e.preventDefault();
            const target=j===2?i+1:i,k=j===2?0:j+1;
            if(target<7){updateLine(target);lineStore[target].querySelectorAll("input")[k].focus()}
            else run.click();
          }
        };
        input.onpaste=e=>{
          const text=e.clipboardData?.getData("text/plain")||"";
          if(!/[\t\n\r]/.test(text))return;
          e.preventDefault();
          try{
            if(text.length>1300)throw Error("表格太长。请按七行三列粘贴。");
            const matrix=text.replace(/\r\n?/g,"\n").replace(/\n$/,"").split("\n").map(x=>x.split("\t").map(q=>q.trim()));
            if(i+matrix.length>7||matrix.some(row=>row.length+j>3||row.length!==matrix[0].length))throw Error("请按本年、上年、页码的顺序粘贴，最多七行。");
            const copy={...draft,rows:draft.rows.map(row=>row.slice())};
            matrix.forEach((vals,k)=>vals.forEach((value,m)=>copy.rows[i+k][j+m]=value));
            validate(copy,r);
            Object.assign(draft,copy);dirty();refresh();
            message("已粘贴 "+matrix.length+" 行。请复查顺序、页码和负号。");
          }catch(err){message(err.message,true)}
        };
        line.append(input);
      });
      lineStore.push(line);
    });
    group.append(head,...lineStore);
    const pager=node("div",undefined,"manual-nav manual-pager");
    const slot=node("span");
    const left=button("← 上组","textbtn",()=>{active=Math.max(0,grid().start-1);grid()});
    const right=button("下组 →","textbtn",()=>{active=Math.min(6,grid().finish);grid()});
    pager.append(left,slot,right);
    const ref=node("div",undefined,"manual-nav manual-stamp");
    const use=button("统一页码","textbtn manual-apply",()=>{
      const no=displayPage||+draft.rows[active][2];
      if(!no){visible=true;viewSide();message("先在原件定位表格，再点统一页码。");return}
      const different=draft.rows.some(row=>row[2]&&+row[2]!==no);
      if(different){message("现有页码不一致，请逐行确认。",true);return}
      draft.rows.forEach(row=>{row[2]=String(no)});dirty();refresh();
      message("七行已标第 "+no+" 页。若跨页，请改对应行。");
    });
    const seed=button("填入已读金额","textbtn manual-seed",()=>{
      const rows=r.flow.rows.filter(Boolean);
      if(draft.scope&&draft.scope!=="合并"){message("只能自动填入合并金额。请先选择合并报表。",true);return}
      const kinds=[...new Set(rows.map(x=>x.unit))];
      if(kinds.length!==1||!units.includes(kinds[0])||draft.unit&&draft.unit!==kinds[0]){message("单位不明或不一致，请逐行核对。",true);return}
      draft.scope="合并";draft.unit=kinds[0];
      let count=0;
      r.flow.rows.forEach((item,j)=>{
        if(item&&!draft.rows[j][0]&&!draft.rows[j][1]&&(!draft.rows[j][2]||Number(draft.rows[j][2])===item.page)){
          draft.rows[j]=[item.value,item.comparison||"",String(item.page)];count++;
        }
      });
      dirty();refresh();message("带入 "+count+" 行合并金额，请核对原文。");
    });
    seed.hidden=!r.flow?.rows.some(Boolean);
    ref.append(use,seed);
    fields.append(group,pager,ref);
    function refresh(){
      scope.value=draft.scope;unit.value=draft.unit;
      lineStore.forEach((line,i)=>line.querySelectorAll("input").forEach((input,j)=>{input.value=draft.rows[i][j];input.removeAttribute("aria-invalid")}));
      grid();
    }
    function result(){
      if(!draft.scope||!draft.unit){message("请先选择表别和单位。",true);(!draft.scope?scope:unit).focus();return}
      try{
        const data=check(draft,r);
        const incomplete=data.filter(t=>t.gap===null),diff=data.filter(t=>t.gap!==null&&t.gap!=="0");
        const list=data.map(t=>{
          const row=node("section",undefined,"manual-trial");
          const mark=t.gap===null?"缺项":t.gap==="0"?"相符":"差 "+sourceDigits(t.gap)+" "+draft.unit;
          const title=node("div");
          title.append(node("b",t.code+"　"+t.name),node("strong",mark));
          row.dataset.ok=t.gap==="0";
          row.append(title);
          const calc=t.gap===null?"尚缺 "+t.missing.join("、"):t.values.slice(0,-1).map(v=>"("+sourceDigits(v)+")").join(" ＋ ")+" − ("+sourceDigits(t.values.at(-1))+") ＝ "+sourceDigits(t.gap);
          row.append(node("p",calc));
          t.pages.forEach(q=>row.append(button("第 "+q+" 页 ↗","textbtn",()=>filePage(r,q))));
          return row;
        });
        const intro=draft.scope+"口径 · "+draft.unit+"。"+(5-diff.length-incomplete.length)+" 项相符，"+diff.length+" 项有差额，"+incomplete.length+" 项暂停。手工录入，须核原件。";
        const result=records("手录复算",list,intro);
        const actions=node("div",undefined,"manual-nav manual-result-nav");
        actions.append(button("继续填写","textbtn",popPaper),button("保存结果 ↓","primary manual-download",()=>{save(r);message("手录复算已发起下载。")}));
        result.append(actions);
      }catch(err){warn(err)}
    }
    const restore=node("input");restore.type="file";restore.accept=".json";restore.hidden=true;
    restore.onchange=async()=>{
      const file=restore.files[0];if(!file)return;
      try{
        if(file.size>40000)throw Error("仅接受本功能导出的小型 JSON。");
        const load=resume(JSON.parse(await file.text()),r);if(!rel())return;
        if(r.penDirty&&!confirm("用已保存的手录值替换当前草稿？"))return;
        Object.assign(draft,load);r.penDirty=false;active=0;refresh();
        message("文件一致，已恢复填写的金额。请重新计算。");
      }catch(e){message(e instanceof SyntaxError?"无法识别该文件。":e.message,true)}
    };
    const run=button("开始核对 →","primary manual-run",result);
    const load=button("打开草稿","textbtn manual-load",()=>{restore.value="";restore.click()});
    const store=button("存草稿 ↓","textbtn manual-save",()=>{try{save(r);message("已发起下载。可在同一份 PDF 上恢复。")}catch(err){warn(err)}});
    foot.append(load,store,run,restore);
    large.append(doc,fields);
    body.append(bar,large,hint,foot);
    observer.observe(large);observer.observe(paperBox);
    const sizes=new ResizeObserver(()=>{if(!rel())return;grid()});
    sizes.observe(large);
    el("modal").addEventListener("close",()=>sizes.disconnect(),{once:true});
    viewSide();refresh();reveal(large);
  }
  return {start,check,save,resume};
})();
