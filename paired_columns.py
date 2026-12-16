"""从文字型合并及公司现金流量表读取两层列头及其下的四列金额。
只有同页标题、期间、口径、单位和横向位置都明确的行才进入候选。
"""
from __future__ import annotations
from decimal import Decimal
import re

TITLE = re.compile(r"(?:(20\d{2})年度?)?合并(?:及|和|与)(母公司|公司)现金流量表([（(]续[）)])?")
PROFIT = re.compile(TITLE.pattern.replace("现金流量表","利润表"))
BALANCE = re.compile(r"(20\d{2})年12月31日(合并|母公司|公司)资产负债表(?:（续）|\(续\))?")
YEAR = re.compile(r"(20\d{2})年度?")
SCOPE = re.compile(r"母公司|公司|合并")
NOTE = re.compile(r"(?:附注)?[一二三四五六七八九十]{1,4}(?:[（(][a-zA-Z0-9]{1,3}[）)]){1,3}")
PREFIX = re.compile(r"^(?:[一二三四五六七八九十]+[、.．]|加[：:])\s*")
UNIT = re.compile(r"(?:金额)?单位(?:(?:均)?为|是|[：:])?(?:人民币)?(百万元|千元|万元|亿元|元)")
ISSUER = re.compile(r"[\u4e00-\u9fff（）()A-Za-z]{2,45}(?:股份有限公司|集团有限公司)")
class Unclear(ValueError):
    """本页未能可靠确认四列。"""

def require(test,why):
    if not test:raise Unclear(why)

def only(items,why):
    require(len(items)==1,why)
    return items[0]

def box(text,span,bbox):
    """按原字符坐标求矩形，排除竖排、反向排列和跨行。"""
    left,bottom,right,top=bbox
    start,end=span
    require(0<end-start<=140 and right>left and top>bottom,"字符范围异常")
    cells=[text.get_charbox(i) for i in range(start,end)]
    x=min(c[0] for c in cells);y=min(c[1]for c in cells)
    xx=max(c[2] for c in cells);yy=max(c[3]for c in cells)
    b=[(x-left)/(right-left),(top-yy)/(top-bottom),(xx-left)/(right-left),(top-y)/(top-bottom)]
    require(0<=b[0]<b[2]<=1 and 0<=b[1]<b[3]<=1 and b[3]-b[1]<.042,"金额位置越出行或页面")
    require(all(c[0]<d[0]+1.2 for c,d in zip(cells,cells[1:])),"字符顺序异常")
    return [round(v,6) for v in b]

def align(cells):
    require(len(cells)==4,"四列不全")
    require(max(c[1]for c in cells)-min(c[1]for c in cells)<.008,"四列不在同一行")
    require(all(a[2]<b[0]for a,b in zip(cells,cells[1:])),"列顺序或间距异常")

def line_tokens(line,rx,text,bbox):
    matches=list(rx.finditer(line[0]))
    if len(matches)!=4 or rx.sub("",line[0]).strip():return None
    items=[box(text,(line.start()+a.start(),line.start()+a.end()),bbox) for a in matches]
    align(items)
    return [a[0]for a in matches],items

def headers(raw,text,bbox,number,title_pattern=TITLE):
    lines=[x for x in re.finditer(r"[^\r\n]+",raw)if x[0].strip()]
    token=lambda m:''.join(m[0].split())
    title,title_line=only([(m,l) for l in lines if(m:=title_pattern.fullmatch(token(l)))],"表头不唯一")
    amounts=only([(m[1],l)for l in lines if len(l[0])<=85 and(m:=UNIT.search(token(l)))],"单位不明确")
    period,period_boxes=only([q for l in lines if(q:=line_tokens(l,YEAR,text,bbox))],"须有四个年度列头")
    scopes,scope_boxes=only([q for l in lines if(q:=line_tokens(l,SCOPE,text,bbox))],"须有四个口径列头")
    years=[int(p[:4])for p in period]
    year=max(years);other=title[2]
    keys=list(zip(scopes,years))
    require(set(keys)=={(s,y)for s in ("合并",other)for y in (year,year-1)},"须有两个相邻年度的合并和公司列")
    require(not title[1] or int(title[1])==year,"表题年度与列头不符")
    def line_box(l):
        content=l[0].strip();off=l.start()+l[0].index(content)
        return box(text,(off,off+len(content)),bbox)
    head=sorted([scope_boxes,period_boxes],key=lambda a:a[0][1])
    title_box=line_box(title_line); unit_box=line_box(amounts[1])
    require(title_box[3]<head[0][0][1] and unit_box[3]<head[0][0][1],"物理位置不符，请核对表头与单位")
    require(head[0][0][3]<head[1][0][1]<head[0][0][1]+.09,"列头层间距不符")
    require(all(abs(a[2]-b[2])<.012 for a,b in zip(period_boxes,scope_boxes)),"年度列与口径列未对齐")
    require(all(.06<a[2]-b[2]<.24 for b,a in zip(scope_boxes,scope_boxes[1:])),"列间距异常")
    columns=[dict(year=str(y),scope=s,yearBox=a,scopeBox=b)for (s,y),a,b in zip(keys,period_boxes,scope_boxes)]
    names={token(l) for l in lines if ISSUER.fullmatch(token(l))}
    issuer=names.pop() if len(names)==1 else ""
    return dict(page=number,year=str(year),other=other,unit=amounts[0],unitLine=amounts[1][0].strip(),unitBox=unit_box,title=title[0],
                titleBox=title_box,issuer=issuer,continuation=bool(title[3]),columns=columns,lower=max(b[3] for b in head[-1])), lines

def parse_page(page,number,labels,flow_labels,amount_pattern,to_amount,*,profit=False):
    """表头不全则整页暂停。原行不全则该行暂停，逐页验证续表。"""
    require(not page.get_rotation(),"旋转页需人工查看")
    text=page.get_textpage()
    try:
        size=text.count_chars()
        require(0<size<60000,"文字数量异常")
        raw=text.get_text_range(0,size)
        require(len(raw)==size,"字符映射不确定")
        bbox=page.get_bbox()
        head,lines=headers(raw,text,bbox,number,PROFIT if profit else TITLE)
        year=head["year"]
        table_keys={k:v for k,v in labels.items()if v in flow_labels}
        table_keys["现金及现金等价物净（减少）/增加额"]=flow_labels[5]
        table_keys["现金及现金等价物净(减少)/增加额"]=flow_labels[5]
        if profit:
            table_keys={"营业收入":"营业收入","营业总收入":"营业总收入","净利润":"净利润"}
        indices={(q["scope"],q["year"]):i for i,q in enumerate(head["columns"])}
        result=[];failures=[]
        for line in lines:
            raw_line=line[0].strip()
            if len(raw_line)>220:continue
            clean=PREFIX.sub("",raw_line)
            chunks=clean.split()
            if len(chunks)<1 or chunks[0] not in table_keys:continue
            name=chunks[0];label=table_keys[name]
            try:
                fields=list(re.finditer(r'\S+',line[0]))[-4:]
                note=chunks[1] if len(chunks)==6 else ""
                require(len(chunks)==5 or (note and NOTE.fullmatch(note)),"附注或列数不明")
                require(len(fields)==4 and all(re.fullmatch(amount_pattern,f[0]) or (profit and f[0]=="–") for f in fields),"四列金额不完整")
                values=[None if profit and f[0]=="–" else to_amount(f[0]) for f in fields]
                require(all((profit and x is None) or x is not None and re.fullmatch(r'-?\d{1,24}(?:\.\d{1,8})?',x) for x in values),"四列有缺项或金额格式不明")
                if "净减少额" in name or "活动使用的" in name:
                    require(all(Decimal(v)<=0 for v in values),"减少项目符号不明")
                boxes=[box(text,(line.start()+f.start(),line.start()+f.end()),bbox)for f in fields]
                align(boxes)
                require(boxes[0][1]>head["lower"],"金额位于列头之前")
                for cell,col in zip(boxes,head["columns"]):
                    require(abs(cell[2]-col["scopeBox"][2])<.012,"金额与口径列没有对齐")
                pair=[]
                for scope in ("合并",head["other"]):
                    now=indices[scope,year];prior=indices[scope,str(int(year)-1)]
                    if profit and values[now] is None and values[prior] is None and scope!="合并":continue
                    require(values[now] is not None and values[prior] is not None,"双期金额不全")
                    pair.append(dict(label=label,value=values[now],comparison=values[prior],unit=head["unit"],page=number,
                        headerPage=number,scope=scope,section=scope+("利润表" if profit else "现金流量表"),excerpt=raw_line,
                        matrix=dict(current=now,prior=prior,nowBox=boxes[now],priorBox=boxes[prior],
                                    titleBox=head["titleBox"],title=head["title"])))
                j=pair[0]["matrix"]
                desc=dict(caption=name,note=note,current=fields[j["current"]][0],prior=fields[j["prior"]][0],unitPage=number,unitLine=head["unitLine"])
                result.append((pair,desc))
            except ValueError as err:
                failures.append(dict(page=number,title=("合并及公司利润表" if profit else "合并及公司现金流量表")+" · "+label,reason=str(err)))
        return head,result,failures
    finally:text.close()

def balance_rows(page,number,labels,to_amount):
    """按同页日期、口径和金额右边缘识别日期开头的双列资产负债表。"""
    require(not page.get_rotation(),"旋转页需人工查看")
    text=page.get_textpage()
    try:
        size=text.count_chars()
        require(0<size<60000,"文字数量异常")
        raw=text.get_text_range(0,size)
        require(len(raw)==size,"字符映射不确定")
        bbox=page.get_bbox()
        lines=list(re.finditer(r"[^\r\n]+",raw))
        def unique(pattern):
            return only([(m,line) for line in lines if (m:=pattern.fullmatch(''.join(line[0].split())))],"资产负债表的日期或口径不能唯一确认")
        title,line=unique(BALANCE)
        scope=title[2]
        unit,ul=only([(m[1],l) for l in lines if len(l[0])<90 and (m:=UNIT.search(''.join(l[0].split())))],"无法确认金额单位")
        y=int(title[1])
        _,years=unique(re.compile(f"{y}年{y-1}年"))
        _,dates=unique(re.compile(r"(?:资产|负债及股东权益)附注12月31日12月31日"))
        _,scopes=unique(re.compile(scope*2))
        def cells(l):
            fields=list(re.finditer(r"\S+",l[0]))[-2:]
            rects=[box(text,(l.start()+f.start(),l.start()+f.end()),bbox) for f in fields]
            require(len(rects)==2 and rects[0][2]<rects[1][0] and abs(rects[0][1]-rects[1][1])<.008,"两列未对齐")
            return rects
        headers=[cells(l) for l in (years,dates,scopes)]
        def aligned(rects):
            return all(abs(x[2]-y[2])<.012 for x,y in zip(rects,headers[-1]))
        require(all(aligned(row) for row in headers),"年份和口径列位置不同")
        require(max(box(text,l.span(),bbox)[3] for l in (line,ul))<headers[0][0][1]<headers[1][0][1]<headers[2][0][1],"列头位置不明")
        result=[]
        for l in lines:
            parts=l[0].split()
            if not parts or parts[0] not in labels or parts[0] not in ("货币资金","应收账款","存货","流动资产合计","资产总计","负债合计","流动负债合计"):continue
            if len(parts)!=3 and not (len(parts)==4 and NOTE.fullmatch(parts[1])):continue
            rects=cells(l)
            if not aligned(rects) or rects[0][1]<=headers[-1][0][3]:continue
            try:a,b=map(to_amount,parts[-2:])
            except ValueError:continue
            if a is None or b is None:continue
            result.append(dict(label=labels[parts[0]],value=a,comparison=b,unit=unit,page=number,headerPage=number,
                               scope=scope,section=scope+"资产负债表",excerpt=l[0].strip()))
        return result
    finally:text.close()
