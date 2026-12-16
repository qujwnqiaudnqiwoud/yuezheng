"""由已固定版本的年报提取现金流量表和合并附注页，保留纸面及文字层。节选与全文分开标记。"""
import re,json
from pathlib import Path
from io import BytesIO
from hashlib import sha256
import pypdfium2 as pdf
from fetch_data import obtain,DATA,URL

def spec(note=False):
    manifest=json.loads((DATA/'excerpt.json').read_text(encoding='utf-8'))
    if note:manifest={"full":manifest["full"],**manifest["note"]}
    src=manifest["full"];short=manifest["short"]
    if (manifest["pages"]!=([138,209] if note else [133,134]) or not URL.fullmatch(src["url"])
            or not re.fullmatch(r'1[78]_[^/\\]+\.pdf',src["file"])
            or not re.fullmatch(r'1[78]_[^/\\]+\.pdf',short["file"])
            or src["file"]==short["file"]):
        raise ValueError("请核对节选清单")
    return manifest

def derive(raw,manifest):
    if sha256(raw).hexdigest()!=manifest["full"]["sha256"]:raise ValueError("年报指纹不符")
    indices=[i-1 for i in manifest["pages"]]
    with pdf.PdfDocument(raw) as doc, pdf.PdfDocument.new()as dest:
        dest.import_pages(doc,indices)
        buf=BytesIO()
        dest.save(buf)
    # PDFium 为新 PDF 随机生成文件标识。同一原件的同一节选使用固定标识，正文和对象位置保持不变。
    marker=sha256((manifest["full"]["sha256"]+"|"+str(indices)).encode()).hexdigest()[:32].upper().encode()
    text,n=re.subn(rb'/ID\[<[0-9A-F]{32}><[0-9A-F]{32}>\]',b'/ID[<'+marker+b'><'+marker+b'>]',buf.getvalue())
    if n!=1:raise ValueError("节选标识位置异常")
    # 保留首次整理本节选的本地创建时间，避免不同机器重建时由当前系统时钟改变文件指纹。
    created=manifest["short"]["createdLocal"]
    if not re.fullmatch(r"[0-9]{14}",created):raise ValueError("节选首建日期异常")
    prefix,count=re.subn(rb"/CreationDate\(D:[0-9]{14}\)",b"/CreationDate(D:"+created.encode("ascii")+b")",text[:400])
    if count!=1:raise ValueError("节选元数据结构异常")
    text=prefix+text[400:]
    return text

def matched(source,excerpt,manifest):
    if sha256(source).hexdigest()!=manifest["full"]["sha256"]:return False
    if sha256(excerpt).hexdigest()!=manifest["short"]["sha256"]:return False
    with pdf.PdfDocument(source)as full,pdf.PdfDocument(excerpt)as sample:
        if len(sample)!=len(manifest["pages"]):return False
        def pageinfo(pg):
            layer=pg.get_textpage()
            bm=pg.render(scale=1.6)
            try:return pg.get_size(),layer.get_text_bounded(),sha256(bm.to_pil().tobytes()).digest()
            finally:layer.close();bm.close();pg.close()
        return all(pageinfo(full[k-1])==pageinfo(sample[i])for i,k in enumerate(manifest["pages"]))

def checked(note=False):
    m=spec(note);path=DATA/m["short"]["file"]
    raw=path.read_bytes()
    if path.is_symlink() or sha256(raw).hexdigest()!=m["short"]["sha256"]:raise ValueError("本地节选与清单不符")
    return raw

def checked_full():
    m=spec()["full"]
    path=DATA/m["file"]
    if path.is_symlink():raise ValueError("请使用原件")
    raw=path.read_bytes()
    if sha256(raw).hexdigest()!=m["sha256"]:raise ValueError("年报文件与公开版本不一致")
    return raw

def prepare():
    if all((DATA/spec(k)["short"]["file"]).exists() for k in (False,True)):
        checked();checked(True);return
    obtain([spec()["full"]],DATA)
    source=checked_full()
    for note in (False,True):
        m=spec(note)
        path=DATA/m["short"]["file"]
        if path.exists():
            checked(note);continue
        content=derive(source,m)
        if not matched(source,content,m):raise ValueError("节选与原件不符，需核对 PDFium 版本与原文件。")
        with path.open('xb')as f:f.write(content)
    print("年报原件、现金流量表及附注两份节选均已核对。",flush=True)

def evidence(raw,res):
    """回读两种口径的四个列框。回读一致仍然可能来自错误列。"""
    import uploads
    found=[]
    with pdf.PdfDocument(raw)as document:
        for row in res["items"]:
            if "matrix"not in row:continue
            page=document[row["page"]-1];w,h=page.get_size()
            text=page.get_textpage()
            try:
                for k,box in [("value","nowBox"),("comparison","priorBox")]:
                    a,b,c,d=row['matrix'][box]
                    v=text.get_text_bounded(a*w-.20,(1-d)*h-.2,c*w+.20,(1-b)*h+.2).strip()
                    if uploads.amount_text(v)!=row[k]:raise ValueError((row['label'],k,v))
                    found.append(dict(口径=row['scope'],科目=row['label'],页码=row['page'],列="本期"if k=="value"else "比较期",
                                      框=[a,b,c,d],金额=row[k],回读=v))
            finally:text.close();page.close()
    return found

def snapshot():
    from uploads import extract
    raw=checked()
    data=extract(raw)
    return {"数据来源":spec(),"说明":"由年报现金流量表两页解析。节选第1页及第2页对应全文的PDF物理页133和134。金额单位为千元。",
            "表头":data["matrices"],"合并复算":data["flow"]["tests"],"公司列对照":data["companyCheck"],
            "四列框回读":evidence(raw,data)}
if __name__=="__main__":prepare()

