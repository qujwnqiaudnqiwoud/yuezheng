"""披露版本对同比方向的影响，及空白行误读的独立复跑。只处理随项目提供的原件。"""
import hashlib
import json
import re
from decimal import Decimal
from functools import lru_cache
from io import BytesIO

from audit import ROOT, MANIFEST, PDF_LOCK, pdf
from uploads import NUM, extract, read_pair, locate_amount, locate_title

DATA = ROOT / "data"
SOURCES = {
    **MANIFEST,
    "sample25":json.loads((DATA/"column.json").read_text()),
    "sample":json.loads((DATA/"transfer.json").read_text()),
    **json.loads((DATA/"followup.json").read_text())
}
FILES = {key:DATA/info["file"] for key,info in SOURCES.items()}
BLANKS = [
    ("fy24",99,"观典防务 2024","合并"),
    ("fy25",104,"观典防务 2025","合并"),
    ("sample",69,"贵州茅台 2024","母公司")
]
FX="汇率变动对现金及现金等价物的影响"


def checked(doc):
    data=FILES[doc].read_bytes()
    if hashlib.sha256(data).hexdigest()!=SOURCES[doc]["sha256"]:
        raise ValueError("原件指纹不符，已暂停。")
    return data


def old_tail(lines,index,clean,key):
    """变更前的折行逻辑。只作对照，禁止用于新文件的正式取数。"""
    tail=clean
    for j in range(1,3):
        if key.startswith(re.sub(r"\s+","",tail)) and index+j<len(lines):
            tail+=lines[index+j]
        else:
            break
    if not tail.startswith(key):
        return None
    tokens=tail[len(key):].strip().split()
    if 2<=len(tokens)<=4 and all(re.fullmatch(NUM,t) for t in tokens[-2:]):
        return tokens[-2].replace(",","")
    return None


def blank_row(doc,page_no,name,scope):
    data=checked(doc)
    with pdf.PdfDocument(data) as document:
        page=document[page_no-1]
        raw=page.get_textpage().get_text_bounded()
        lines=[t.strip() for t in raw.splitlines() if t.strip()]
        idx=next(i for i,x in enumerate(lines) if "汇率变动对现金" in x)
        clean=re.sub(r"^四[、.．]\s*","",lines[idx])
        old=old_tail(lines,idx,clean,FX)
        new=read_pair(lines,idx,clean,FX)
    read=extract(data)
    chosen=[r for r in read["items"] if r["scope"]==scope and r["page"]==page_no]
    net=next(x for x in chosen if x["label"]=="现金净增加额")
    if old!=net["value"] or new is not None or any(x["label"]=="汇率影响" for x in chosen):
        raise ValueError("空行对照结果与已核实的物理行不符，须人工复核。")
    if doc=="fy24":
        money=[row for row in read["items"] if row["scope"]=="合并" and row["label"]=="货币资金"]
        if len(money)!=1 or money[0]["page"]!=89:
            raise ValueError("期初调整表未正确排除。")
    return dict(doc=doc,page=page_no,name=name,scope=scope,old=old,new=None,net=net["value"],
                skipped=read["skipped"],tests=[t["ok"] for t in read["flow"]["tests"]],
                fingerprint=read["fingerprint"],items=len(read["items"]))


def run_boundaries():
    with PDF_LOCK:
        return [blank_row(*entry) for entry in BLANKS]


def select(read,doc,year,field,metric):
    data=read[doc]
    rows=[r for r in data["items"] if r["label"]==metric and r["scope"]=="合并" and r["unit"]=="元"]
    if len(rows)!=1 or not rows[0][field] or int(data["year"])!=year+int(field=="comparison"):
        raise ValueError("时间序列存在缺数或重复，须核对原页。")
    return dict(doc=doc,year=year,page=rows[0]["page"],field=field,value=rows[0][field],excerpt=rows[0]["excerpt"])


def growth(previous,now):
    a,b=Decimal(previous["value"]),Decimal(now["value"])
    return str(((b/a-1)*100).quantize(Decimal("0.01"))) if a>0 else None


def run_timeline():
    with PDF_LOCK:
        read={key:extract(checked(key)) for key in ["original","corrected","fy24","fy25"]}
    if {d["issuer"] for d in read.values()}!={"观典防务技术股份有限公司"}:
        raise ValueError("公司不一致，停止比较。")
    timeline={}
    for metric in ["货币资金","期末现金及现金等价物余额","应收账款","存货"]:
        times=[("corrected",2021,"comparison"),("corrected",2022,"value"),("fy24",2023,"comparison"),
               ("fy24",2024,"value"),("fy25",2025,"value")]
        rows=[select(read,*entry,metric) for entry in times]
        earlier=[select(read,"original",2021,"comparison",metric),select(read,"original",2022,"value",metric)]
        later=select(read,"fy25",2024,"comparison",metric)
        if earlier[0]["value"]!=rows[0]["value"] or rows[3]["value"]!=later["value"]:
            raise ValueError("同年比较列不一致，停止拼接。")
        for i in range(1,len(rows)):
            rows[i]["growth"]=growth(rows[i-1],rows[i])
        earlier[1]["growth"]=growth(*earlier)
        timeline[metric]=dict(rows=rows,basis=earlier[0],original=earlier[1],overlap=later,
                              adjustment=str(Decimal(rows[1]["value"])-Decimal(earlier[1]["value"])))
    return timeline


@lru_cache(maxsize=1)
def timeline():
    return run_timeline()


@lru_cache(maxsize=28)
def report_image(doc,page_no,detail):
    """按科目定位，原图保持原有比例。空行与下方数字共同展示。"""
    with PDF_LOCK, pdf.PdfDocument(checked(doc)) as pdfdoc:
        page=pdfdoc[page_no-1]
        bitmap=page.render(scale=2.4)
        try:
            img=bitmap.to_pil().convert("RGB")
        finally:
            bitmap.close()
        if detail:
            text=page.get_textpage()
            found=text.search("汇率变动对现金").get_next()
            if not found:
                raise ValueError("未定位到对应表段。")
            top=(page.get_height()-text.get_charbox(found[0])[3])*2.4
            img=img.crop((int(img.width*.055),max(0,int(top)-122),int(img.width*.945),min(img.height,int(top)+186)))
        buf=BytesIO()
        img.save(buf,"WEBP",quality=91)
        return buf.getvalue()


def series_point(metric,doc,year):
    series=timeline().get(metric)
    if not series:
        return None
    nodes=[*series["rows"],series["original"],series["basis"],series["overlap"]]
    return next((x for x in nodes if x["doc"]==doc and x["year"]==year),None)


@lru_cache(maxsize=32)
def point_image(metric,doc,year):
    """按公布版本、年份和科目定位。只在原件表行与目标列金额一致时标出单元格。"""
    from PIL import ImageDraw
    point=series_point(metric,doc,year)
    if point is None:
        raise ValueError("未找到该年份与版本。")
    with PDF_LOCK, pdf.PdfDocument(checked(doc)) as src:
        page=src[point["page"]-1]
        box=locate_amount(page,point["value"],point["excerpt"],point["field"])
        if not box:
            raise ValueError("行列无法唯一定位，请查看整页。")
        pixels=page.render(scale=3)
        try:
            image=pixels.to_pil().convert("RGB")
        finally:
            pixels.close()
        left,top,right,bottom=[int(b*(image.width if i%2==0 else image.height)) for i,b in enumerate(box)]
        draw=ImageDraw.Draw(image,"RGBA")
        draw.rectangle((0,top-6,image.width,bottom+6),fill=(246,205,88,57))
        draw.rectangle((left-4,top-5,right+4,bottom+5),fill=(247,188,50,99))
        draw.line((left-3,bottom+6,right+3,bottom+6),fill=(169,48,27,230),width=3)
        image=image.crop((int(image.width*.06),max(0,top-235),int(image.width*.94),min(image.height,bottom+218)))
        buf=BytesIO()
        image.save(buf,"WEBP",quality=93)
        return buf.getvalue()


def check_locations():
    """按定位框回读 PDF 字符，区分只搜金额与整行双列的效果。范围仅限五份样本。"""
    stats=[]
    with PDF_LOCK:
        for key in ["original","corrected","sample","fy24","fy25"]:
            data=checked(key)
            rows=extract(data)["items"]
            simple=hit=0
            details=[]
            with pdf.PdfDocument(data) as src:
                for item in rows:
                    page=src[item["page"]-1]
                    w,h=page.get_size()
                    plain=locate_amount(page,item["value"]) is not None
                    simple+=plain
                    cells=[locate_amount(page,item[side],item["excerpt"],side) for side in ("value","comparison")]
                    if not all(cells) or cells[0][2]>=cells[1][0] or abs(cells[0][1]-cells[1][1])>0.004:
                        raise ValueError(f"{key} 第 {item['page']} 页 {item['label']} 原行与列不确定。")
                    text=page.get_textpage()
                    values=[text.get_text_bounded(x*w-.3,(1-yy)*h-.3,xx*w+.3,(1-y)*h+.3).strip().replace(",","")
                            for x,y,xx,yy in cells]
                    text.close()
                    page.close()
                    if values!=[item["value"],item["comparison"]]:
                        raise ValueError(f"{key} 第 {item['page']} 页 {item['label']} 坐标回读不一致。")
                    hit+=1
                    if not plain:
                        details.append({"页":item["page"],"表":item["section"],"科目":item["label"],"回读":values,"双列坐标":cells})
            stats.append({"文件":key,"行数":len(rows),"仅按本期金额":simple,"原行与双列回读":hit,"增加定位":details})
    return stats


def scope_example(doc):
    if doc not in ("original","corrected","sample","fy24","fy25"):
        raise ValueError("本实验只使用五份指定样本。")
    with PDF_LOCK:
        report=extract(checked(doc))
    return {k:report[k] for k in ["scopeReview","items","year","issuer","pages"]}


def scope_records():
    records=[]
    for doc in ("original","corrected","sample","fy24","fy25"):
        report=scope_example(doc)
        rows=report["items"]
        review=report["scopeReview"]
        headings={}
        with PDF_LOCK, pdf.PdfDocument(checked(doc)) as src:
            for r in rows:
                name=r["section"]
                if name in headings:continue
                page=src[r["headerPage"]-1]
                mark=locate_title(page,name)
                if not mark:raise ValueError(f"{doc} 第 {r['headerPage']} 页的表头不明确。")
                headings[name]={"页":r["headerPage"],"坐标":mark}
                page.close()
        records.append({"文件":doc,"表头":headings,"可比":review["total"],"本期同额":review["same"],"两列均同额":review["sameBoth"],
                        "逐对明细":[{"科目":x["label"],"本期同额":x["current"],"比较期同额":x["prior"],
                                     "合并":rows[x["group"]],"母公司":rows[x["parent"]]} for x in review["pairs"]]})
    return records


def archive():
    import columns
    return json.dumps({"合并与母公司同额":scope_records(),"单列归属":columns.hypothesis(),"后续核对":columns.later(),"来源":SOURCES,"空行复跑":run_boundaries(),"年度列与版本":run_timeline(),"原行定位":check_locations()},
                      ensure_ascii=False,indent=2)


if __name__=="__main__":
    first=archive()
    assert archive()==first
    (ROOT/"results/跨年与空行核验.json").write_text(first,encoding="utf-8")
    print("三处空行、四个指标、五个年份、五份报告的定位框回读，独立复跑两次一致。",hashlib.sha256(first.encode()).hexdigest())
