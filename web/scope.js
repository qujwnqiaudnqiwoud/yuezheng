"use strict";
/* 从本次解析的项目索引出发。双表看独立标题，并列表看当前年度的口径列。 */
function scopeCases(r){
  const choices=[], keys=new Map();
  for(const a of r.items){
    if(a.scope!=="合并"||!a.headerPage||!a.section.startsWith("合并"))continue;
    const key=a.section+"|"+a.label;
    keys.set(key,(keys.get(key)||0)+1);
  }
  for(const a of r.items){
    if(a.scope!=="合并"||keys.get(a.section+"|"+a.label)!==1||!a.headerPage)continue;
    const m=a.matrix;
    const b=r.items.filter(x=>x.label===a.label&&["母公司","公司"].includes(x.scope)&&
      x.section===x.scope+a.section.slice(2)&&x.headerPage&&x.unit===a.unit&&
      (m?x.matrix&&x.page===a.page:!x.matrix));
    const rows=b.length===1?[a,b[0]]:[a];
    const head=m?(a.section==="合并利润表"?r.profitHeads:r.matrices)?.find(h=>h.page===a.page):null;
    if(m&&(!head||!rows.every(x=>head.columns[x.matrix.current]?.scope===x.scope&&head.columns[x.matrix.current].year===head.year)))continue;
    choices.push({rows,head,same:rows.length===2&&a.value===b[0].value});
  }
  function weight(c){
    const label=c.rows[0].label;
    if(label==="期末现金及现金等价物余额"&&c.head)return -1;
    return (c.rows.length===2?0:9)+(label==="货币资金"?0:label==="期末现金及现金等价物余额"?1:c.same?2:3);
  }
  return choices.sort((a,b)=>weight(a)-weight(b));
}
function scopeEntry(r){
  const b=button("表头追踪","scope-open",()=>scopeFilm(r));
  b.prepend(node("i","▶"));b.title="为什么选这张合并报表？";
  return b;
}
function scopeFilm(r,inline=null){
  const sets=scopeCases(r);
  if(!sets.length){
    const pane=paper("暂时无法确认合并表头","record-paper",true);
    const reasons=[node("p","未读到能唯一对应合并表头的项目。请从原件核对表名、期间、单位和金额列。","paragraph"),
      button("打开原件 ↗","textbtn",()=>filePage(r,1))];
    for(const x of r.skipped||[])if(x.page)reasons.push(button("第 "+x.page+" 页 · "+x.reason,"textbtn",()=>filePage(r,x.page)));
    pages(pane,reasons,{label:"待核对"});return;
  }
  const root=inline||paper("为什么选这个数？","sc-film",true);
  if(inline){
    root.classList.add("sc-film");
    root.append(node("h1","这笔钱是整个集团的吗？"));
  }
  const bar=node("div",undefined,"sc-head"),select=node("select");
  select.setAttribute("aria-label","选择追踪项目");
  sets.forEach(({rows,same},i)=>select.add(new Option(rows[0].label+(same?" · 金额相同":""),i)));
  bar.append(root.firstChild,select);
  const rail=node("div",undefined,"sc-rail"),board=node("div",undefined,"sc-board");
  const caption=node("div",undefined,"sc-caption"),status=node("span"),detail=node("span");
  status.setAttribute("role","status");caption.append(status,detail);
  const foot=node("div",undefined,"sc-foot");
  const play=button("暂停","sc-play",()=>{if(running){stop();return}if(step===3)show(0);run()});
  const back=button(inline?"上一帧":"上一步","textbtn",()=>{stop();show(step-1)});
  const next=button(inline?"下一帧":"下一步 →","textbtn",()=>{stop();show(step+1)});
  const source=button("看合并报表 ↗","textbtn",()=>open(0));
  foot.append(play,back,next,source);
  root.append(bar,rail,board,caption,foot);
  const parts=["同名科目","回看表头","区分两表","确认金额"].map((label,i)=>{
    const b=button(label,"",()=>{stop();show(i)});
    b.prepend(node("i","0"+(i+1)));rail.append(b);return b;
  });
  let step=0,running=false,timer,session,frames=[],curr,ready=false;
  const dialog=el("modal"),cache=new Map();
  const ro=new ResizeObserver(()=>frames.forEach(f=>place(f,false)));
  const dispose=()=>{stop();session?.abort();ro.disconnect();for(const v of cache.values())URL.revokeObjectURL(v.im.src);cache.clear()};
  if(inline)root.dispose=dispose;
  else dialog.addEventListener("close",dispose,{once:true});
  function stop(){
    running=false;clearTimeout(timer);play.textContent=step===3?"重播":"播放";
  }
  function run(){
    if(!ready||!board.isConnected||(!inline&&!dialog.open))return;
    running=true;play.textContent="暂停";
    timer=setTimeout(()=>{if(!board.isConnected||document.hidden||(inline&&dialog.open)){stop();return}
      show(step+1);if(step<3)run();else stop();
    },[3000,3400,3800][step]);
  }
  function open(i){
    stop();const row=curr.rows[i],heading=step===1||step===2;
    filePage(r,heading?row.headerPage:row.page,heading?{heading:row.section,matrix:row.matrix}:row);
  }
  function location(x){
    return r.original?.pages?.[x-1]?"原件 "+r.original.pages[x-1]+" 页":"第 "+x+" 页";
  }
  function place(f,motion){
    if(!f.im?.naturalWidth||!f.win.clientWidth)return;
    const w=f.win.clientWidth,h=f.win.clientHeight,box=f.box;
    const ratio=f.im.naturalHeight/f.im.naturalWidth;
    const scale=!box?Math.min(w,h/ratio):Math.min(3050,Math.max(w,Math.min(w*(step===0?.32:step===1?.57:step===3?.60:.78)/(box[2]-box[0]),h*.32/(ratio*(box[3]-box[1])))));
    const dx=box?Math.min(0,Math.max(w-scale,w/2-scale*(box[0]+box[2])/2)):(w-scale)/2;
    const dy=box?Math.min(0,Math.max(h-scale*ratio,h/2-scale*ratio*(box[1]+box[3])/2)):(h-scale*ratio)/2;
    const transform="translate("+dx+"px,"+dy+"px) scale("+scale/1000+")";
    f.sheet.style.height=1000*ratio+"px";
    const old=f.sheet.style.transform;
    f.sheet.style.transform=transform;
    if(box){
      Object.assign(f.mark.style,{left:100*box[0]+"%",top:100*box[1]+"%",width:100*(box[2]-box[0])+"%",height:100*(box[3]-box[1])+"%"});
    }
    f.mark.hidden=!box;
    if(motion&&!reduceMotion.matches){
      const same=f.prev===f.im;
      const from=same&&old?old:"translate("+(w*.09)+"px,"+(-h*.17)+"px) scale("+w*.00082+")";
      f.sheet.animate([{transform:from,opacity:same?1:.28},{transform,opacity:1}],{duration:820,easing:"cubic-bezier(.22,.75,.2,1)"});
      f.mark.animate([{clipPath:"inset(0 100% 0 0)"},{clipPath:"inset(0 0 0 0)"}],{duration:470,delay:480,fill:"backwards"});
    }
    f.prev=f.im;
  }
  function show(n){
    if(!ready||n<0||n>3)return;
    step=n;if(inline)r.lastTrace={index:select.selectedIndex,step:n};const {rows,head,same}=curr,one=rows[0],other=rows[1],both=!!other;
    const onHead=n===1||n===2;
    const cross=one.page!==one.headerPage;
    const amount=x=>sourceDigits(x.value)+" "+(x.unit==="待确认"?"（单位待核）":x.unit);
    const title=head?head.title:one.section;
    const scope=head?"本年「合并」列":"「合并」表头";
    const which=both?(head?"同一行列出了集团和公司各自的金额。":"同一份年报中，两张表都有这一项。"):"只找到一组明确属于集团的金额。";
    const lines=[
      [same?"两处金额一样，能任选吗？":both?"两笔数，哪一笔代表整个集团？":"这笔数代表谁？",which+"先看它归在哪张表、哪一列。"],
      [head?"先找本年的两列":cross?"这一行在续页，要往前找表头":"认准完整表名，跳过期初调整表",
       head?"按原页坐标找到 "+head.year+" 年，再往下看“合并”和“公司”。":location(one.page)+"的「"+one.label+"」对应"+location(one.headerPage)+"的《"+title+"》。"],
      [head?"对齐年份，再认「合并」列":"关键在表名前的「合并」二字",
       "合并报表反映母公司和纳入合并的子公司。"+(both?other.scope+"只算公司自身，不含子公司。":"")],
      [scope+"对应 "+amount(one),head?"按原页坐标对齐年份、合并列和金额。公司列仅作对照，不再相加。":same?"即使金额相同，也要保留合并出处。":both?"另一笔只作核对，不能再加一次。":"请在原页复核期间和单位。"]
    ];
    let reliable=true;
    frames.forEach((f,i)=>{
      const row=rows[i],data=onHead?f.title:f.amount;
      const column=head?.columns[row.matrix?.current];
      f.im=data?.im;f.box=column&&f.im&&n===1?column.yearBox:column&&f.im&&n===2?column.scopeBox:data?.box;
      if(!f.box||!f.title?.box||!f.amount?.box)reliable=false;
      f.card.dataset.state=n<2?"":i?"other":"keep";
      f.tag.textContent=n===0?"金额 "+(i?"乙":"甲"):n===1?head?column.year+" 年":row.section:i?"仅供核对":"整个集团";
      f.link.textContent=location(onHead?row.headerPage:row.page)+" ↗";
      f.label.textContent=n===0||n===3?amount(row):head?n===1?column.year+" 年":column.year+" 年 · "+column.scope+"列":row.section;
      if(n===3)f.label.textContent=row.scope+" · "+amount(row);
      if(f.im){f.img.src=f.im.src;f.img.alt=f.link.textContent+" "+f.label.textContent;f.sheet.hidden=false;f.notice.hidden=true;place(f,true)}
      else{f.sheet.hidden=true;f.notice.hidden=false;f.notice.textContent="原页暂不可用，点页码复核"}
    });
    if(!reliable)lines[n]=["有些数字或表名无法准确定位","请点页码核对表头和本期金额。未定位处不作高亮。"];
    [status.textContent,detail.textContent]=lines[n];
    parts.forEach((b,i)=>{b.setAttribute("aria-current",String(i===step));b.classList.toggle("past",i<step)});
    if(inline){
      const cta=el("journey").querySelector(".jr-next");
      cta.classList.toggle("jr-ready",n===3);
    }
    back.disabled=n===0;next.disabled=n===3;source.textContent=onHead?"看合并表名 ↗":"看集团金额 ↗";
    if(!running)stop();
    if(!reduceMotion.matches)turnPaper(caption);
  }
  async function read(row,heading,signal){
    const page=heading?row.headerPage:row.page;
    const key=JSON.stringify([page,heading?row.section:row.excerpt,heading?"":row.value]);
    if(cache.has(key))return cache.get(key);
    const form=pageForm(r,page);
    if(heading)form.append("heading",row.section);
    else{form.append("value",row.value);form.append("excerpt",row.excerpt)}
    try{
      const resp=await loadOriginal(form,signal);
      if(!resp.ok)return null;
      const im=new Image(),url=URL.createObjectURL(await resp.blob());
      try{im.src=url;await im.decode();}catch{URL.revokeObjectURL(url);return null}
      if(signal.aborted){URL.revokeObjectURL(url);return null}
      const box=row.matrix?(heading?row.matrix.titleBox:row.matrix.nowBox):JSON.parse(resp.headers.get("X-Amount-Box")||"null");
      const data={im,box};if(cache.size>9){const k=cache.keys().next().value;URL.revokeObjectURL(cache.get(k).im.src);cache.delete(k)}
      cache.set(key,data);return data;
    }catch{return null}
  }
  async function load(){
    stop();ready=false;step=0;session?.abort();session=new AbortController();
    const signal=session.signal;
    curr=sets[Number(select.value)];
    if(inline)r.traceIndex=select.selectedIndex;
    parts[1].lastChild.textContent=curr.head?"对齐年份":"回看表头";ro.disconnect();board.replaceChildren();
    parts[0].lastChild.textContent=curr.rows.length===1?"查金额":"同名科目";
    parts[2].lastChild.textContent=curr.head?"区分两列":curr.rows.length===1?"看范围":"区分两表";
    for(const b of [...parts,play,back,next,source])b.disabled=true;
    board.dataset.size=curr.rows.length;
    status.textContent="正在查找"+curr.rows[0].label;detail.textContent="从本次年报读取原文位置…";
    frames=curr.rows.map((row,i)=>{
      const card=node("section",undefined,"sc-card"),top=node("div",undefined,"sc-top");
      const tag=node("strong",i?"乙":"甲"),link=button(location(row.page)+" ↗","textbtn",()=>open(i));
      top.append(tag,link);
      const win=node("div",undefined,"sc-window"),sheet=node("div",undefined,"sc-sheet"),img=node("img"),mark=node("i");
      const notice=node("span","正在读取原页…","sc-wait"),label=node("div",row.label,"sc-label");
      sheet.hidden=true;sheet.append(img,mark);win.append(sheet,notice);card.append(top,win,label);board.append(card);ro.observe(win);
      return {card,tag,link,win,sheet,img,mark,notice,label};
    });
    await Promise.all(frames.map(async(f,i)=>{
      const x=curr.rows[i];f.amount=await read(x,false,signal);
      if(!signal.aborted)f.title=await read(x,true,signal);
    }));
    if(signal.aborted)return;
    for(const b of [...parts,play,source])b.disabled=false;
    ready=true;const resume=inline&&r.lastTrace?.index===select.selectedIndex?r.lastTrace.step:0;show(resume);if(!resume&&!reduceMotion.matches&&frames.every(f=>f.title&&f.amount))run();
  }
  if(inline&&sets[r.traceIndex])select.selectedIndex=r.traceIndex;
  select.onchange=load;load();
}
