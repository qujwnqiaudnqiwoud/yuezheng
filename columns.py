"""现金构成表只有一个金额时，先检验两种归属，再用物理列及后期披露复核。"""
from decimal import Decimal as D
from functools import lru_cache
from io import BytesIO
import re
from PIL import ImageDraw
from audit import PDF_LOCK, pdf
from uploads import locate_amount

# 本实验只处理附件 04、07 两份已核对文件。普通上传不会猜测单列金额。
LINES=("一、现金","其中：库存现金","可随时用于支付的银行存款","可随时用于支付的其他货币资金",
       "可用于支付的存放中央银行款项","存放同业款项","拆放同业款项","二、现金等价物")
PAGES={"sample":117,"sample25":116}


def parse_rows(content):
    body=re.sub(r"\s+","",content)
    if not all(body.count(x)==1 for x in LINES):
        raise ValueError("表段标题重复或缺失。")
    head=body.split(LINES[0])[0]
    if "现金和现金等价物的构成" not in head or not head.endswith("项目期末余额期初余额") or "单位：元币种：人民币" not in head:
        raise ValueError("现金构成表的表头或单位未确认。")
    values=[]
    for start,stop in zip(LINES,LINES[1:]):
        raw=body.split(start,1)[1].split(stop,1)[0]
        # 折行后保留原始顺序，金额必须有分位、分组格式准确。
        items=re.findall(r"(?:\d{1,3}(?:,\d{3})+|\d+)\.\d{2}",raw)
        if "".join(items)!=raw:
            raise ValueError("发现无法归类的行文。")
        values.append([D(v.replace(",","")) for v in items])
    if any(len(values[i])!=2 for i in [0,1,2,4,5]) or values[6] or len(values[3]) not in [1,2]:
        raise ValueError("本表并非预期的双期现金构成表。")
    return values


def read_column(doc):
    from boundary import checked
    with PDF_LOCK,pdf.PdfDocument(checked(doc)) as src:
        page=src[PAGES[doc]-1]
        text=page.get_textpage()
        raw=text.get_text_bounded()
        cells=parse_rows(raw)
        # 以银行存款的两列右边缘作参照，要求目标金额与其中一列的右边缘相差不超过页宽的 1%。
        boxes=[locate_amount(page,str(d)) for d in [*cells[2],cells[3][-1]]]
        if any(b is None for b in boxes):
            raise ValueError("原页中的同额位置无法唯一确认。")
        left,right,found=boxes
        if left[2]>=right[0] or abs(left[1]-right[1])>.006 or not left[3]<found[1]<left[3]+.06:
            raise ValueError("行列方向不匹配。")
        which=[i for i in [0,1] if abs(boxes[i][2]-found[2])<.01]
        if len(which)!=1:
            raise ValueError("无法确定唯一列。")
        return cells,which[0],found


def residuals(values):
    """用双期均可读的四个分项算余数，不把其余空格写成披露的零。"""
    if len(values[3])!=1:
        raise ValueError("应只有一个待判数。")
    number=values[3][0]
    missing=[values[0][i]-sum(values[k][i] for k in [1,2,4,5]) for i in [0,1]]
    alternatives=[[missing[i]-(number if i==j else D(0)) for i in [0,1]] for j in [0,1]]
    viable=[i for i,p in enumerate(alternatives) if all(x==0 for x in p)]
    return missing,alternatives,viable[0] if len(viable)==1 else None


def hypothesis():
    cells,col,box=read_column("sample")
    missing,variants,which=residuals(cells)
    if which is None or which!=col:
        raise ValueError("两种检验未能给出一致的唯一结果，请查原页。")
    return dict(amount=str(cells[3][0]),name=LINES[3],gaps=[[str(v) for v in a] for a in variants],
                before=list(map(str,missing)),column=col,box=box,
                items=[dict(name=LINES[i].split("：")[-1],values=list(map(str,cells[i]))) for i in [0,1,2,4,5]])


def later():
    first=hypothesis()
    cells,col,box=read_column("sample25")
    if col!=1 or len(cells[3])!=2 or first["column"]!=0:
        raise ValueError("两份报告尚未定位到相邻年度的对应列。")
    old=[r["values"][0] for r in first["items"]]
    paired=[str(cells[i][1]) for i in [0,1,2,4,5]]
    return dict(amount=str(cells[3][1]),column=col,box=box,unchanged=old==paired and first["amount"]==str(cells[3][1]))


@lru_cache(maxsize=2)
def highlight(doc):
    from boundary import checked
    cells,which,box=read_column(doc)
    with PDF_LOCK,pdf.PdfDocument(checked(doc)) as source:
        page=source[PAGES[doc]-1]
        bmp=page.render(scale=3)
        try:im=bmp.to_pil().convert("RGB")
        finally:bmp.close()
        x,y,r,b=(round(u*(im.height if i%2 else im.width)) for i,u in enumerate(box))
        dr=ImageDraw.Draw(im,"RGBA")
        dr.rectangle((0,y-5,im.width,b+6),fill=(242,194,75,60))
        dr.rectangle((x-5,y-5,r+4,b+5),fill=(245,183,48,105))
        dr.line((x-4,b+6,r+4,b+6),fill=(164,50,26,220),width=3)
        im=im.crop((round(im.width*.119),max(0,y-270),round(im.width*.914),min(im.height,b+191)))
        out=BytesIO();im.save(out,"WEBP",quality=95)
        return out.getvalue()
