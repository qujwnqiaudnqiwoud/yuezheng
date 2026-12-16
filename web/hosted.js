"use strict";
function confirmTransfer(list,next) {
  const files=Array.from(list||[]);
  if(!files.length)return;
  if(files.some(f=>!f.name.toLowerCase().endsWith(".pdf")||f.size>40*1024*1024)){
    notePaper("文件无法读取","请选择文字版 PDF，每份最多 40 MB。");return;
  }
  const panel=paper("确认上传年报","note-paper");
  panel.append(node("p",files.map(f=>compactText(f.name,48)).join("、")),
    node("p","文件将发送到阅证的云端服务器进行解析和原页定位。请只上传已公开的年报，勿上传内部底稿、个人资料或含密信息。"),
    node("p","基础复核不调用外部模型。导出后请自行保管底稿。","viewnote"));
  const bar=node("div",undefined,"formactions");
  bar.append(button("确认上传","primary",()=>{el("modal").close();next(files);}),
             button("取消","textbtn",()=>{pendingView="funds";el("modal").close();}));
  panel.append(bar);
}
fileInput.onchange=()=>{confirmTransfer(fileInput.files,selectReports);fileInput.value="";};
zone.ondrop=e=>{e.preventDefault();zone.classList.remove("over");slot=0;confirmTransfer(e.dataTransfer.files,selectReports);};
el("trendFiles").onchange=e=>{confirmTransfer(e.target.files,loadTrendFiles);e.target.value="";};
