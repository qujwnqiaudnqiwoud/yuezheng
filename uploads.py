"""从用户上传的中文年报中索引主表候选行，文件仅在解析进程使用。"""
import hashlib
import json
import re
import sys
from decimal import Decimal
import pypdfium2 as pdf
import paired_columns as matrix

TITLE = re.compile(r"^(?:[一二三四五六七八九十\d]+[、.．]\s*)?(合并|母公司|公司)?(资产负债表|现金流量表|利润表|损益表|财务状况表|所有者权益变动表)(?:[（(]续[)）])?$")
UNIT = re.compile(r"(?:单位(?:均为|为|是)?[：:]?|以)(?:人民币)?(百万元|千元|万元|亿元|元)")
LABELS = {
    "货币资金":"货币资金","流动资产合计":"流动资产合计","流动负债合计":"流动负债合计","资产总计":"资产总计","资产总额":"资产总计","负债合计":"负债合计",
    "营业收入":"营业收入","营业总收入":"营业总收入","应收账款":"应收账款","存货":"存货",
    "经营活动产生的现金流量净额":"经营活动现金净额","经营活动产生的现金净额":"经营活动现金净额",
    "投资活动产生的现金流量净额":"投资活动现金净额",
    "筹资活动产生的现金流量净额":"筹资活动现金净额",
    "汇率变动对现金及现金等价物的影响":"汇率影响",
    "现金及现金等价物净增加额":"现金净增加额",
    "期初现金及现金等价物余额":"期初现金及现金等价物余额",
    "期末现金及现金等价物余额":"期末现金及现金等价物余额","年末现金及现金等价物余额":"期末现金及现金等价物余额",
}
# 只解析能明确识别为两个金额的主表行。按实际符号计算，不能按中文猜正负。
NUM = r"(?:[-−－]?\d[\d,]*(?:\.\d+)?|\([ \t]*[\d,]+(?:\.\d+)?[ \t]*\)|（[ \t]*[\d,]+(?:\.\d+)?[ \t]*）|[-—])"
FLOW_LABELS=("期初现金及现金等价物余额","经营活动现金净额","投资活动现金净额",
             "筹资活动现金净额","汇率影响","现金净增加额","期末现金及现金等价物余额")
# 科目有几种相同含义的写法。不允许省略主语或以模糊包含关系匹配。
for activity in ("经营","投资","筹资"):
    for form in ("使用","产生/(使用)","(使用)/产生","产生/（使用）","（使用）/产生",
                 "产生（使用）","（使用）产生","产生或使用"):
        LABELS[activity+"活动"+form+"的现金流量净额"]=activity+"活动现金净额"
LABELS.update({"年初现金及现金等价物余额":FLOW_LABELS[0],"现金及现金等价物净减少额":FLOW_LABELS[5],
               "现金及现金等价物净增加/(减少)额":FLOW_LABELS[5],"现金及现金等价物净增加/（减少）额":FLOW_LABELS[5]})
CN="一二三四五六七八九十百"
NOTE_NO = re.compile(rf"(?:附注)?(?:[{CN}]+[、.．-])?(?:\d{{1,3}}(?:\(\d{{1,2}}\)|（\d{{1,2}}）)?|\((?:\d{{1,3}}|[{CN}]{{1,6}})\)|（(?:\d{{1,3}}|[{CN}]{{1,6}})）)(?:[、.．-]\d{{1,3}})?")
PAIR = re.compile(rf"(?P<now>{NUM})\s+(?P<prior>{NUM})")
FIELDS = re.compile(rf"(?:(?P<note>{NOTE_NO.pattern})\s+)?{PAIR.pattern}")
ADJUSTMENT = re.compile(r"调整数|调整金额|首次执行|追溯调整|\d{4}年1月1日.*(?:变动|调整)")
def amount_text(token):
    if token in ("-","—"):
        return None
    number=token.replace("−","-").replace("－","-")
    if (number.startswith("(") and number.endswith(")")) or (number.startswith("（") and number.endswith("）")):
        number="-"+number[1:-1].strip()
    if not re.fullmatch(r"-?(?:\d{1,3}(?:,\d{3})+|\d+)(?:\.\d+)?", number):
        raise ValueError("无法确认金额分隔符")
    return str(Decimal(number.replace(",","")))

def read_pair(lines, i, clean, key, *, note_column=False, parsed=None):
    tail=clean
    end=i
    while not tail.startswith(key):
        if end>=min(i+2,len(lines)-1) or not key.startswith(tail):
            return None
        end+=1
        tail+=lines[end]
    rest=tail[len(key):].strip()
    if not rest and end+1<len(lines):
        trial=lines[end+1]
        if FIELDS.fullmatch(trial) or NOTE_NO.fullmatch(trial):
            rest=trial;end+=1
            tail+=trial
    if NOTE_NO.fullmatch(rest) and end+1<len(lines) and PAIR.fullmatch(lines[end+1]):
        end+=1;rest+=" "+lines[end];tail+=" "+lines[end]
    pair=FIELDS.fullmatch(rest)
    if not pair:return None
    note=pair["note"] or ""
    # 纯整数、括号数字有时本身就是一个金额，未见附注列时不丢弃第三个数字。
    if re.fullmatch(r"\d+[.．]\d+",note):return None
    if note and not note_column and re.fullmatch(r"(?:\d+|\(\d+\)|（\d+）)",note):
        return None
    try:
        now,prior=map(amount_text,[pair["now"],pair["prior"]])
    except ValueError:return None
    if now is None:return None
    # 若减少额列成正数，现阶段无足够证据把它变成净增加额。
    if ("净减少额" in key or "活动使用的" in key) and any(x and Decimal(x)>0 for x in (now,prior)):
        return None
    if parsed is not None:
        parsed.update(caption=key,note=note,current=pair["now"],prior=pair["prior"])
    return now,prior,tail[:230]


def precision_test(test):
    """在逐项四舍五入的假设下计算误差区间上界。保留原差额和严格相等结论。"""
    if test.get("ok") is not False or test.get("unit") not in ("元","千元","万元","百万元","亿元"):
        return None
    values=list(map(Decimal,test["values"]))
    if not values or any(not n.is_finite() for n in values):return None
    # 最末显示位的一半。含合计本身，各项可能有不同位数。边界未假设舍入到偶数等细节。
    limit=sum(Decimal(1).scaleb(x.as_tuple().exponent)/2 for x in values)
    gap=abs(Decimal(test["gap"]))
    relation="inside" if gap<limit else "edge" if gap==limit else "outside"
    label={"inside":"在舍入范围内，须查披露","edge":"处于舍入边界，须查方法","outside":"超过舍入范围，须复查"}[relation]
    return dict(limit=format(limit,"f"),observed=str(gap),kind=relation,label=label)


def flow_tests(items):
    """合并主表双期复算，缺少单元格、表别不清或重复绝不补零。"""
    selected=[]
    counts=[]
    for label in FLOW_LABELS:
        group=[x for x in items if x["label"]==label and x["scope"]=="合并" and x["section"]=="合并现金流量表"]
        selected.append(group[0] if len(group)==1 else None)
        counts.append(len(group))
    results=[]
    def one(title,left,right):
        refs=left+[right]
        rows=[selected[i] for i,k in refs]
        unit={row["unit"] for row in rows if row}
        # 同一组行列标识供网页、复核单及工作簿使用。U05 的两边恰好来自不同年度列。
        terms=[]
        for i,k in refs:
            row=selected[i]
            issue=None
            if counts[i]==0:issue="两期金额未取全"
            elif counts[i]>1:issue="同名行不唯一"
            elif row[k] is None:issue="此列缺数"
            elif row["unit"]=="待确认":issue="单位待核"
            terms.append(dict(row=i,label=FLOW_LABELS[i],side=k,issue=issue))
        rule="BS-06" if len(refs)==2 else "BS-05"
        record=dict(code=f"U{len(results)+1:02d}",title=title,ok=None,rule=rule,terms=terms,
                    pages=sorted({r["page"] for r in rows if r}))
        faults=[x["label"]+" "+x["issue"] for x in terms if x["issue"]]
        if len(unit-{"待确认"})>1:faults.append("各项单位不同")
        if faults:
            record.update(reason="，".join(faults)+"。",faults=faults)
        else:
            values=[Decimal(selected[i][k]) for i,k in refs]
            gap=sum(values[:-1])-values[-1]
            record.update(ok=gap==0,gap=str(gap),recomputed=str(sum(values[:-1])),reported=str(values[-1]),unit=unit.pop(),values=list(map(str,values)))
        if record["ok"] is False:
            record["precision"]=precision_test(record)
        results.append(record)
    for key,col in [("value","本期"),("comparison","比较期")]:
        one(col+" · 三类净流量及汇率影响之和＝净增加额",[(j,key) for j in (1,2,3,4)],(5,key))
        one(col+" · 期初余额＋净增加额＝期末余额",[(0,key),(5,key)],(6,key))
    one("本期期初＝比较期期末",[(0,"value")],(6,"comparison"))
    return dict(rows=selected,tests=results)

def cash_note(raw, page):
    # 必须有同页三段标题，仅在本期、比较期两列均可定位时取本期数。
    labels=("一、现金","二、现金等价物","三、期末现金及现金等价物余额")
    if not all(label in raw for label in labels):
        return None
    values=[]
    for label in labels:
        hit=re.search(r"(?m)^[ \t]*"+label+r"[ \t]+([\d,]+\.\d{2})[ \t]+[\d,]+\.\d{2}[ \t]*\r?$",raw)
        values.append(Decimal(hit[1].replace(",","")) if hit else None)
    if values[0] is None or values[2] is None:
        return None
    return page,values

def compare_scopes(rows):
    """同一文件内按表种、科目核对不同范围。同额不代表同一口径。"""
    links={}
    for i,x in enumerate(rows):
        scope=x.get("scope")
        title=x.get("section","")
        if scope not in ("合并","母公司","公司") or not title.startswith(scope):
            continue
        kind=title[len(scope):]
        if kind not in ("资产负债表","财务状况表","现金流量表","利润表","损益表"):
            continue
        key=(kind,x.get("label"))
        by_scope=links.setdefault(key,{"合并":[],"母公司":[]})
        by_scope["母公司" if scope=="公司" else scope].append(i)
    pairs=[]
    for (kind,label),multiple in links.items():
        if not label or any(len(v)!=1 for v in multiple.values()):
            continue
        a,b=multiple["合并"][0],multiple["母公司"][0]
        one,two=rows[a],rows[b]
        if one.get("unit")!=two.get("unit") or one.get("unit") not in ("元","万元","亿元","千元","百万元"):
            continue
        if not all(type(r.get("headerPage")) is int and 0<r["headerPage"]<=r["page"] for r in [one,two]):
            continue
        if not all(re.fullmatch(r"-?\d+(?:\.\d+)?",str(r.get(k,""))) for r in (one,two) for k in ("value","comparison")):
            continue
        now=Decimal(one["value"])==Decimal(two["value"])
        prior=Decimal(one["comparison"])==Decimal(two["comparison"])
        pairs.append(dict(label=label,kind=kind,group=a,parent=b,current=now,prior=prior))
    return dict(pairs=pairs,total=len(pairs),same=sum(x["current"] for x in pairs),
                sameBoth=sum(x["current"] and x["prior"] for x in pairs))


def extract(data, progress=lambda *args: None):
    with pdf.PdfDocument(data) as doc:
        if len(doc)>900:raise ValueError("报告超过 900 页，请上传财务报表所在的 PDF 分册。")
        composition=[]
        cover_text=""; risk_lines=[]; results=[]; skipped=[]; active=None; header_unit=None; last_title=-10; text_size=0
        unit_src=header_src=None
        readings={}
        joint=[];profit_heads=[];table_seen=False
        tails=[]
        note_column=False
        progress("scan", 0, len(doc))
        for page_no,page in enumerate(doc,1):
            text=page.get_textpage(); raw=text.get_text_bounded(); text.close()
            page.close()
            if page_no==1 and re.search(r"关于前期会计差错更正.{0,22}公告",re.sub(r"\s+","",raw[:600])):
                raise ValueError("识别到差错更正公告，其中包含多个期间。请改传同一年度的年报全文，或从首页体验三份原件的对照案例。")
            note=cash_note(raw,page_no)
            if note:composition.append(note)
            if page_no <= 2:cover_text+=raw+"\f"
            lines=[x.strip() for x in raw.splitlines() if x.strip()]
            text_size+=len(raw.strip())
            for line in lines:
                compact=re.sub(r"\s+","",line)
                if ("四舍五入" in compact and len(compact)<=160 and len(tails)<3
                        and re.search("尾差|尾数|合计数|合计与|分项之和|各项之和|总数|总计数",compact)):
                    tails.append({"page":page_no,"excerpt":line[:180]})
            if page_no-last_title>4:active=None
            # 有些 PDF 续页的标题在文字层排在金额之后。按同页坐标核准，无须继承前页口径。
            balance=any(matrix.BALANCE.fullmatch("".join(l.split())) for l in lines)
            profit=any(matrix.PROFIT.fullmatch("".join(l.split())) for l in lines)
            if balance or profit:
                active=None
                target=doc[page_no-1]
                try:
                    matrix.require(not (balance and profit),"同页存在多种表头")
                    if balance:
                        results.extend(matrix.balance_rows(target,page_no,LABELS,amount_text))
                    else:
                        head,pairs,problems=matrix.parse_page(target,page_no,LABELS,FLOW_LABELS,NUM,amount_text,profit=True)
                        profit_heads.append(head)
                        skipped.extend(problems)
                        for pair,_ in pairs:results.extend(pair)
                except matrix.Unclear as e:
                    skipped.append(dict(page=page_no,title="资产负债表" if balance else "并列利润表",reason=str(e)))
                finally:target.close()
                if page_no%10==0 or page_no==len(doc):progress("scan",page_no,len(doc))
                continue
            if any(matrix.TITLE.fullmatch("".join(line.split())) for line in lines):
                # 有四列并排的现金表不得继续使用之前识别的普通双列表头。
                active=None;table_seen=True
                target=doc[page_no-1]
                try:
                    head,pairs,problems=matrix.parse_page(target,page_no,LABELS,FLOW_LABELS,NUM,amount_text)
                    joint.append((head,pairs,problems))
                except matrix.Unclear as e:
                    skipped.append(dict(page=page_no,title="合并及公司现金流量表",reason=str(e)))
                finally:target.close()
                if page_no%10==0 or page_no==len(doc):progress("scan",page_no,len(doc))
                continue
            for i,line in enumerate(lines):
                plain=re.sub(r"\s+","",line)
                if (len(risk_lines)<16 and len(plain)<180 and
                    re.search(r"质押|冻结|保证金|受限|担保",plain) and
                    re.search(r"货币资金|银行存款|定期存款|银行承兑汇票保证金",plain) and
                    re.search(r"\d[\d,]*\.\d{2}|\d{1,3},\d{3}",plain)):
                    risk_lines.append(dict(title="需核查的资金限制披露",detail=line+"（请核实所在表格、时点和受限原因。）",page=page_no))
                if "财务附注中报表的单位" in plain:
                    m=UNIT.search(plain)
                    if m:header_unit=m[1];header_src=(page_no,line[:115])
                title=TITLE.fullmatch(plain)
                if title:
                    upcoming="".join(re.sub(r"\s+","",x) for x in lines[i+1:i+8])
                    if ADJUSTMENT.search(upcoming):
                        active=None
                        skipped.append({"page":page_no,"title":plain,"reason":"期初衔接或调整表不作为本期主表"})
                        continue
                    scope,table=title.groups();active=(scope or "未标明",table);last_title=page_no
                    unit=header_unit or "待确认"
                    unit_src=header_src
                    note_column=False
                    continue
                if not active:continue
                if re.search(r"^([一二三四五六七八九十]+[、.])?(财务报表附注|公司基本情况|合并范围的变更)",plain):active=None;continue
                found=UNIT.search(plain)
                if found and len(plain)<90:
                    unit=found[1];unit_src=(page_no,line[:115])
                if "附注" in plain and len(plain)<110 and re.search(r"(?:20\d{2}年|本期金额|期末余额|项目附注|资产附注|负债附注)",plain):
                    note_column=True
                clean=re.sub(r"^(?:[一二三四五六七八九十]+[、.．]|其中[：:]|加[：:])\s*","",line)
                if re.match(r"^(经营|投资|筹资)活动",clean):
                    clean=re.sub(r"^(经营|投资|筹资)活动[产生使用()（）/ \t]+的现金流量净额",lambda m:re.sub(r"\s+","",m[0]),clean)
                for key,label in LABELS.items():
                    if not (key.startswith(clean) or clean.startswith(key)):continue
                    parsed={}
                    pair=read_pair(lines,i,clean,key,note_column=note_column,parsed=parsed)
                    if not pair:
                        if clean.startswith(key) or len(clean)>=5 and key.startswith(clean):
                            skipped.append(dict(page=page_no,title="".join(active)+" · "+label,reason="未确认双期金额，保留缺项"))
                        continue
                    val,previous,excerpt=pair
                    if active==("合并","现金流量表") and label in FLOW_LABELS:
                        parsed.update(unitPage=unit_src[0] if unit_src else None,unitLine=unit_src[1] if unit_src else "")
                        readings[len(results)]=parsed
                    results.append(dict(label=label,value=val,comparison=previous,unit=unit,page=page_no,headerPage=last_title,scope={"合并":"合并","母公司":"母公司","公司":"公司"}.get(active[0],"未标明"),section="".join(active),excerpt=excerpt))
                    break
            if page_no % 10 == 0 or page_no == len(doc):
                progress("scan", page_no, len(doc))
        # 仅采用唯一、连续的现金流量表，拒绝把另一份报表的续页拼上来。
        matrix_headers=[]
        if joint:
            first=joint[0][0]
            coherent=not first["continuation"] and all(
                h["page"]==first["page"]+i and (i==0 or h["continuation"]) and
                all(h[k]==first[k] for k in ("year","unit","issuer","other")) for i,(h,_,_) in enumerate(joint))
            if not coherent or any(r["section"]=="合并现金流量表"for r in results):
                skipped.append(dict(page=first["page"],title="并列现金流量表",reason="表头重复、期间冲突或续页不连续，暂停并列取数"))
            else:
                for header,rows,fail in joint:
                    matrix_headers.append(header)
                    skipped.extend(fail)
                    for pair,detail in rows:
                        readings[len(results)]=detail
                        results.extend(pair)
        progress("index", len(doc), len(doc))
        notes=["金额是主表行候选值，请对照原页确认列头、币种及期间。空白项目不会自动补零。"]
        if not results:notes.append("未匹配到能够核实的主表双期金额行。可对照原件手录，自动提取需要文字层。" if text_size<1000 else "当前版式未匹配到主表候选行，可打开原件人工核查。")
        if table_seen:
            notes.append("并列表按同页表题、年度、口径、单位和金额位置匹配。每页须有完整列头，属于公司列的金额不用于合并复算。")
        if any(r["unit"]=="待确认" for r in results):notes.append("部分表段未定位到单位，须在原文中确认后再比较。")
        info={"reliability":[],"safety":[],"risk":risk_lines}
        def unique(label):
            rows=[x for x in results if x["scope"]=="合并" and x["label"]==label]
            return rows[0] if len(rows)==1 and rows[0]["unit"]!="待确认" else None
        def derive(first,second,title,category,is_ratio):
            a,b=unique(first),unique(second)
            if not a or not b or a["unit"]!=b["unit"]:return
            x,y=Decimal(a["value"]),Decimal(b["value"])
            if is_ratio and y<=0:return
            answer=f"{x/y:.2f} 倍" if is_ratio else f"{x-y:,.2f} {a['unit']}"
            desc=f"{first}（第{a['page']}页）{x:,} {a['unit']}，{second}（第{b['page']}页）{y:,} {b['unit']}。"
            if not is_ratio:
                if x<y:
                    desc+="期末现金及现金等价物高于货币资金。请核对存放同业、现金等价物及合并范围，不能据此反推受限金额。"
                else:
                    desc+="差额需要核对受限资金、现金等价物及其他调节项。"

            if is_ratio:
                prev=Decimal(b["comparison"]) if b["comparison"] is not None else None
                if prev and prev>0 and a["comparison"] is not None:
                    desc+=f"比较期为 {Decimal(a['comparison'])/prev:.2f} 倍。"
                desc+="流动资产包含应收款、存货等，偿债前还要核对回款日与到期日。"
            info[category].append(dict(title=title+" · "+answer,detail=desc,page=a["page"],sources=[
                  dict(page=v["page"],label=v["label"])for v in (a,b)]))
        derive("流动资产合计","流动负债合计","流动比率","safety",True)
        derive("货币资金","期末现金及现金等价物余额","跨表资金差额","reliability",False)
        if info["reliability"]:
            x=info["reliability"][0]
            money,ending=unique("货币资金"),unique("期末现金及现金等价物余额")
            diff=Decimal(money["value"])-Decimal(ending["value"])
            if diff:
                cue=("现金及现金等价物较高，回查存放同业、短期投资和现金等价物的构成。" if diff<0 else
                    "货币资金较高，去附注核对冻结、质押和保证金，再核对其他现金等价物。")
                info["risk"].append(dict(title="核实跨表差额的构成",detail=cue+"请按项目调节，勿把余额之差直接填入受限资金。",page=x["page"],sources=x["sources"]))
        end=unique("期末现金及现金等价物余额")
        if end and len(composition)==1:
            page,(balance,equivalents,total)=composition[0]
            detail=f"附注第{page}页的期末合计为 {total:,}，合并现金流量表第{end['page']}页为 {Decimal(end['value']):,}。请核准两页单位和表头。"
            if equivalents is not None:
                detail+=f"现金 {balance:,} 加现金等价物 {equivalents:,}，与附注合计相差 {balance+equivalents-total:,.2f}。"
            else:
                detail+="现金等价物一栏未定位到双期数，保留空缺。"
            info["reliability"].append(dict(title="现金构成附注对照",detail=detail,page=page))
        cover=re.sub(r"[^\S\n\f]+","",cover_text)
        year=re.search(r"(20\d{2})年?年度报告",cover)
        # 海外监管公告可能先于内地年报封面。优先选出现简体年度报告标题的封面。
        own_cover=next((p for p in cover.split("\f") if re.search(r"20\d{2}年?年度报告",p)),cover)
        issuer=re.search(r"([\u4e00-\u9fff（）()A-Za-z]{2,45}(?:股份有限公司|集团有限公司))",own_cover)
        matched={(x["section"]+" · "+x["label"],x["page"]) for x in results}
        skipped=[x for x in skipped if (x["title"],x["page"]) not in matched]
        flow=flow_tests(results)
        # 有差额才提供舍入候选。尾差文字是线索，适用的表种和期间需人工确认。
        for test in flow["tests"]:
            if test.get("precision") and tails:
                test["disclosure"]=tails[0]
        # 在单独的说明字段保存原始符号、附注号和单位来源。重复行不给出单一的取数解释。
        index={id(row):ix for ix,row in enumerate(results)}
        reading=[readings.get(index.get(id(row))) if row else None for row in flow["rows"]]
        out=dict(scopeReview=compare_scopes(results),skipped=skipped,flow=flow,reading=reading,hasText=text_size>0,fingerprint=hashlib.sha256(data).hexdigest(),pages=len(doc),items=results,limitations=notes,insights=info,year=year[1] if year else "",issuer=issuer[1] if issuer else "")
        # 无法核实附注时，仍保留普通上传已经取得的主表检查。
        from cash_scope import diagnose
        try:
            bridge=diagnose(out["fingerprint"],doc,results)
        except (ValueError,IndexError):
            bridge=None
            notes.append("现金构成或受限分类无法唯一核实，请到附注逐笔复核。")
        if bridge:
            out["cashScope"]=bridge
            info["reliability"][0].update(title="为什么现金及现金等价物更多？",
                detail=f"期末现金及现金等价物比货币资金多 {Decimal(bridge['endLessMoney'])/100000000:,.2f} 亿元。现金中含存放同业款项，还须区分现金等价物与受限资金。",scopeTab=0)
            info["safety"].insert(0,dict(title="两笔受限款分别列在哪里？",page=103,scopeTab=1,
                detail=f"法定存款准备金 {Decimal(bridge['reserve'])/100000000:.2f} 亿元列入货币资金，不能随时支取的同业存款 {Decimal(bridge['fixed'])/100000000:.2f} 亿元列入拆出资金。"))
            info["risk"]=[x for x in info["risk"] if x["title"]!="核实跨表差额的构成"]+[
                dict(title="区分受限存款的列报位置",detail="第 103 页的受限资产列在两个不同科目。请核对各账户可支取条件，勿将合计数全额抵减货币资金。",scopeTab=1,page=103)]
        if profit_heads:out["profitHeads"]=profit_heads
        if matrix_headers:
            out["matrices"]=matrix_headers
            # 对照演算只取公司列，复用五个算式；正式底稿依然只引用合并列。
            other=matrix_headers[0]["other"]
            company=[dict(x,scope="合并",section="合并现金流量表")for x in results if x.get("matrix") and x["section"]==other+"现金流量表" and x["scope"]==other]
            comparison=flow_tests(company)
            out["companyCheck"]={"scope":other,"tests":comparison["tests"]}
            final=flow["rows"][-1]
            alt=comparison["rows"][-1]
            if final and alt and final["unit"]==alt["unit"] and final["page"]==alt["page"]:
                delta=Decimal(final["value"])-Decimal(alt["value"])
                out["companyCheck"]["endDelta"]=format(delta,"f")
                scale={"元":0,"千元":3,"万元":4,"百万元":6,"亿元":8}[final["unit"]]
                yi=abs(delta).scaleb(scale-8)
                if yi>=1 and scale<8:
                    out["companyCheck"]["absYi"]=format(yi,".2f")
            out["year"]=out["year"] or matrix_headers[0]["year"]
            name=matrix_headers[0]["issuer"]
            if name and (not out["issuer"] or "年度报告" not in cover):out["issuer"]=name
        return out

AMOUNT_TOKEN = re.compile(rf"(?<![0-9,.]){NUM}(?![0-9,.])")


def row_cell(raw, excerpt, side="value"):
    """将提取行映射回 PDFium 的原字符区间。整行重复、仅一列、额外列均不定位。"""
    line=re.sub(r"\s+","",excerpt)
    if not 3<=len(line)<=230 or side not in {"value","comparison"}:
        return None
    order=[idx for idx,ch in enumerate(raw) if not ch.isspace()]
    flat="".join(raw[i] for i in order)
    if flat.count(line)!=1:
        return None
    start=flat.index(line)
    lo=order[start];hi=order[start+len(line)-1]+1
    left=raw[raw.rfind("\n",0,lo)+1:lo].strip()
    if not re.fullmatch(r"(?:[一二三四五六七八九十]+[、.．]|其中[：:]|加[：:])?",left):
        return None
    if not (re.match(r"(?:[四五六七八九][、.．])?净利润",line) or any(line.startswith(key) for key in LABELS)):
        return None
    if raw[hi:].split("\n",1)[0].strip():
        return None
    # 限定至该行末尾的双期金额，禁止从下一科目借数。
    pair=re.search(rf"(?P<value>{NUM})\s+(?P<comparison>{NUM})$",raw[lo:hi])
    if not pair:
        return None
    start,end=pair.span(side)
    return AMOUNT_TOKEN.fullmatch(raw,lo+start,lo+end)


def locate_amount(page, value, excerpt="", side="value"):
    """提供行文时核实原行与列位置。仅有金额时，要求全页唯一。"""
    if not value or not re.fullmatch(r"-?\d{1,24}(?:\.\d{1,8})?", value) or page.get_rotation():
        return None
    number = Decimal(value)
    text = page.get_textpage()
    try:
        if text.count_chars() > 60000:
            return None
        raw = text.get_text_range(0,text.count_chars())
        if len(raw) != text.count_chars():
            return None
        def same(token):
            if not token or len(token[0])>40:
                return False
            try:
                val=amount_text(token[0])
                return val is not None and Decimal(val)==number
            except ValueError:return False
        if excerpt:
            token=row_cell(raw,excerpt,side)
            if not same(token):
                return None
        else:
            match=[t for t in AMOUNT_TOKEN.finditer(raw) if same(t)]
            if len(match)!=1:
                return None
            token=match[0]
        left,bottom,right,top=page.get_bbox()
        x,y,xx,yy=text.get_charbox(token.start())
        xe,ye,x2,y2=text.get_charbox(token.end()-1)
        mark=[(x-left)/(right-left),(top-max(yy,y2))/(top-bottom),(x2-left)/(right-left),(top-min(y,ye))/(top-bottom)]
        if 0<=mark[0]<mark[2]<=1 and 0<=mark[1]<mark[3]<=1 and mark[3]-mark[1]<0.06:
            return [round(v,6) for v in mark]
    finally:
        text.close()
    return None


def locate_title(page, title):
    """只接受正好一行的明确表头，标题重复、含糊或旋转时保留整页。"""
    if not TITLE.fullmatch(title) or not title.startswith(("合并","母公司","公司")) or page.get_rotation():
        return None
    text=page.get_textpage()
    try:
        length=text.count_chars()
        if not 0<length<=60000:return None
        raw=text.get_text_range(0,length)
        if len(raw)!=length:return None
        matches=[]
        for line in re.finditer(r"[^\r\n]+",raw):
            plain=re.sub(r"\s+","",line[0])
            dated=matrix.BALANCE.fullmatch(plain)
            found=TITLE.fullmatch(dated[2]+"资产负债表" if dated else plain)
            if found and "".join(x or "" for x in found.groups())==title:
                matches.append(line)
        if len(matches)!=1:return None
        current=matches[0]
        points=[text.get_charbox(j) for j in range(current.start(),current.end()) if not raw[j].isspace()]
        left,bottom,right,top=page.get_bbox()
        box=[(min(c[0] for c in points)-left)/(right-left),(top-max(c[3] for c in points))/(top-bottom),
             (max(c[2] for c in points)-left)/(right-left),(top-min(c[1] for c in points))/(top-bottom)]
        if 0<=box[0]<box[2]<=1 and 0<=box[1]<box[3]<=1 and box[3]-box[1]<.06:
            return [round(u,6) for u in box]
    finally:
        text.close()
    return None


def preview_page(data,page_number,value,excerpt="",heading="",side="value"):
    from io import BytesIO
    from math import isfinite
    with pdf.PdfDocument(data) as doc:
        if not 1<=page_number<=len(doc)<=900:
            raise ValueError("页码超出文件范围。")
        page=doc[page_number-1]
        w,h=page.get_size()
        if not all(isfinite(v) and 1<v<20000 for v in (w,h)):
            raise ValueError("页面尺寸异常。")
        mark=locate_title(page,heading) if heading else locate_amount(page,value,excerpt,side)
        output=BytesIO()
        bitmap=page.render(scale=min(3,2000/max(w,h)))
        try:
            bitmap.to_pil().convert("RGB").save(output,"WEBP",quality=89,method=2)
        finally:
            bitmap.close()
        return mark,output.getvalue()


if __name__=="__main__":
    if "--preview" in sys.argv:
        try:
            n,value,excerpt,heading,side=json.loads(sys.stdin.buffer.readline(4096))
            box,raw=preview_page(sys.stdin.buffer.read(),n,value,excerpt,heading,side)
            sys.stdout.buffer.write(json.dumps(box).encode()+b"\n"+raw)
        except (ValueError,pdf.PdfiumError):
            sys.exit(1)
        sys.exit(0)
    streaming = "--progress" in sys.argv
    def notify(stage, pages, total):
        if streaming:
            print(json.dumps(dict(stage=stage, pages=pages, total=total)), flush=True)
    try:
        result = extract(sys.stdin.buffer.read(), notify)
        print(json.dumps({"result": result} if streaming else result, ensure_ascii=False))
    except (ValueError,pdf.PdfiumError) as err:
        print(json.dumps({"error":str(err) if isinstance(err,ValueError) else "PDF 无法读取，可能损坏或受密码保护。"},ensure_ascii=False))
