"""合并附注原件。验证主体、期间、项目、单位和原文坐标。"""
import pypdfium2 as pdf
import re
from decimal import Decimal
from hashlib import sha256
from sample_extract import checked,spec
import paired_columns as m
import uploads

def read(full=None):
    raw=full if full is not None else checked(True)
    manifest=spec(True)
    digest=sha256(raw).hexdigest()
    if full is not None and digest!=manifest["full"]["sha256"]:raise ValueError("年报指纹不匹配")
    unit_page,note_page=manifest["pages"] if full is not None else (1,2)
    def one(rx,source):
        rows=list(re.finditer(rx,source,re.M))
        if len(rows)!=1:raise ValueError("附注范围或原行无法唯一确定。")
        return rows[0]
    with pdf.PdfDocument(raw) as doc:
        p=doc[unit_page-1];t=p.get_textpage()
        unit=t.get_text_bounded()
        t.close();p.close()
        one(r"顺丰控股股份有限公司\s+财务报表附注\s+2024年度\s+（除特别注明外，金额单位为人民币千元）",unit)
        p=doc[note_page-1];t=p.get_textpage()
        try:
            src=t.get_text_range(0,t.count_chars())
            if len(src)!=t.count_chars()or p.get_rotation():raise ValueError("附注坐标不明确。")
            one(r"顺丰控股股份有限公司 2024年度报告",src)
            heading=one(r"四 合并财务报表项目附注（续）\s+\(57\) 现金流量表补充资料（续）\s+\(b\) 现金及现金等价物\s+2024年12月31日 2023年12月31日",src)
            end=one(r"^如附注四\(36\)\(i\)所述",src)
            part=src[heading.end():end.start()]
            values=[]
            lines=["库存现金","可随时用于支付的银行存款","可随时用于支付的其他货币资金","可随时用于支付的其他款项",""]
            last=0
            for caption in lines:
                hit=one("^"+(re.escape(caption)+" "if caption else "")+r"([0-9,]+) ([0-9,]+)\r?$",part)
                if hit.start()<last:raise ValueError('附注顺序不符。')
                last=hit.end()
                items=[]
                for i in (1,2):
                    number=uploads.amount_text(hit[i])
                    start,finish=hit.span(i)
                    rect=m.box(t,(start+heading.end(),finish+heading.end()),p.get_bbox())
                    w,h=p.get_size();a,b,c,d=rect
                    back=t.get_text_bounded(a*w-.2,(1-d)*h-.2,c*w+.2,(1-b)*h+.2).strip()
                    if uploads.amount_text(back)!=number:raise ValueError("附注原行未能回读。")
                    items.append(dict(value=number,box=rect,printed=back))
                if items[0]['box'][2]>=items[1]['box'][0]:raise ValueError("两期列次不明确。")
                values.append(dict(label=caption or '附注合计',cells=items))
        finally:t.close();p.close()
    totals=[sum(Decimal(x['cells'][i]['value'])for x in values[:-1])for i in (0,1)]
    printed=[Decimal(q['value'])for q in values[-1]['cells']]
    if totals!=printed:raise ValueError("现金构成四项之和与披露合计有差异。")
    return dict(statement=spec()["short"]["sha256"] if full is None else digest,note=digest,file=manifest["short" if full is None else "full"]["file"],
                originalPages=spec(True)["pages"],years=["2024","2023"],unit="千元",lines=values,computed=list(map(str,totals)),
                limit="四项加总与表内合计、现金流量表属于同一发行人披露，不能独立证明存款真实。")
