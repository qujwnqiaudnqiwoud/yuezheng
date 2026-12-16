"""顺丰节选教学实验。原件只读，模拟更改文字层的口径标识，重新识别并复算。"""
import pypdfium2 as pdf
from decimal import Decimal
from functools import lru_cache
from hashlib import sha256
from sample_extract import checked
import uploads
import paired_columns as m

class Text:
    def __init__(self,original,replacements,offset):
        self.layer=original
        self.raw=original.get_text_range(0,original.count_chars())
        for before,after in replacements:
            if self.raw.count(before)!=1 or len(before)!=len(after):raise ValueError("模拟条件未对准原行。")
            self.raw=self.raw.replace(before,after)
        self.start=self.raw.index(offset[0])if offset else -1
        self.end=self.start+len(offset[0])if offset else -1
        self.shift=offset[1:]if offset else (0,0)
    def close(self):self.layer.close()
    def count_chars(self):return self.layer.count_chars()
    def get_text_range(self,i,n):return self.raw[i:i+n]
    def get_charbox(self,i):
        b=self.layer.get_charbox(i)
        if self.start<=i<self.end:
            dx,dy=self.shift
            return b[0]+dx,b[1]+dy,b[2]+dx,b[3]+dy
        return b

class Page:
    def __init__(self,real,swap,offset,rotated):
        self.real=real;self.swap=swap;self.offset=offset;self.rotated=rotated
    def get_textpage(self):return Text(self.real.get_textpage(),self.swap,self.offset)
    def get_rotation(self):return 90 if self.rotated else self.real.get_rotation()
    def get_bbox(self):return self.real.get_bbox()

@lru_cache(maxsize=1)
def exercise():
    return exercise_pages(checked(),(1,2))

def exercise_pages(raw,pages):
    records=[]
    with pdf.PdfDocument(raw) as doc:
        for mask in range(4):
            group=[];mapping=[]
            for n in (1,2):
                changed=bool(mask&(1<<(n-1)))
                swapped=[("合并 合并 公司 公司","公司 公司 合并 合并")]if changed else []
                pg=doc[pages[n-1]-1]
                try:
                    h,rows,issues=m.parse_page(Page(pg,swapped,None,False),n,uploads.LABELS,uploads.FLOW_LABELS,uploads.NUM,uploads.amount_text)
                finally:pg.close()
                if issues:raise ValueError("样本原件与复测条件不符。")
                mapping.append(dict(page=n+132,changed=changed,labels=[col["scope"]for col in h["columns"]]))
                group.extend(pair[0]for pair,_ in rows)
            flows=uploads.flow_tests(group)
            if any(t['ok']is None for t in flows["tests"]):raise ValueError("现金表缺项。")
            end=flows["rows"][6]["value"]
            if not records:original=Decimal(end)
            records.append(dict(mask=mask,pages=mapping,end=end,understated=str(original-Decimal(end)),
                inputs=[dict(name=x["label"],value=x["value"],prior=x["comparison"],page=x["page"]+132,
                    pos=[x['matrix']['current'],x['matrix']['prior']])for x in flows["rows"]],
                failed=[t["code"]for t in flows["tests"]if not t["ok"]],tests=flows["tests"]))
    return dict(simulation=True,fingerprint=sha256(raw).hexdigest(),unit="千元",runs=records,
        note="原件作对照，依次只换首页、只换续页、两页都换。仅在内存互换列头，不改金额、年度和附注。差额属于教学模拟。")

def compare_strategies(rows):
    """一份原件和三个教学条件。只比较同一批条件下是否报警，不外推到其他年报。"""
    if sorted(x['mask'] for x in rows)!=[0,1,2,3]:
        raise ValueError("须有一组对照和三组互不重复的错取。")
    complete={}
    for method in ("statement","note","combined"):
        hits=[];missed=[];false_alarms=[]
        for r in rows:
            mask=r["mask"]
            decision=r["alarms"][method]
            if type(decision) is not bool:
                raise ValueError("存在暂停项，不能计为未报警。")
            if mask:
                (hits if decision else missed).append(mask)
            elif decision:
                false_alarms.append(mask)
        complete[method]=dict(hits=sorted(hits),missed=sorted(missed),falseAlarms=false_alarms)
    return complete

@lru_cache(maxsize=1)
def check_note():
    from note_source import read
    src=read()
    original=exercise()
    return compare_note(src,original)

def compare_note(src,original):
    if src["statement"]!=original["fingerprint"]:raise ValueError("主表指纹与附注清单不符。")
    totals=list(map(Decimal,src["computed"]))
    results=[]
    for r in original['runs']:
        amounts=[r['inputs'][6][f]for f in ('value','prior')]
        gaps=[str(t-Decimal(v))for t,v in zip(totals,amounts)]
        internal=bool(r["failed"])
        note=any(Decimal(g)!=0 for g in gaps)
        # 实验标签由注入位置决定，不能根据算式结果倒推。任一页错误即标为一组错取。
        results.append(dict(mask=r['mask'],taken=amounts,gaps=gaps,agrees=not note,
                            changed=[x["page"] for x in r["pages"] if x["changed"]],
                            failed=r["failed"],flowGaps=[t["gap"] for t in r["tests"]],
                            alarms={"statement":internal,"note":note,"combined":internal or note}))
    summary=compare_strategies(results)
    return dict(**src,summary=summary,runs=results)
