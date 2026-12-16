"""同业比较和经营现金核查。只对用户端启用，同行快照不参与历史更正决策。"""
from decimal import Decimal as D, ROUND_HALF_UP
from statistics import median
from functools import lru_cache
from pathlib import Path
from hashlib import sha256
import re,json,sys
import uploads
from contextlib import closing
from uploads import pdf

SNAP=Path(__file__).resolve().parent/"data/peers.json"
DIGEST="9cf87625cafdf5fb44029ca2aa7aa3428ad0b8d522376f20d8997293036321fc"
UNITS={"元":1,"千元":1000,"万元":10000,"百万元":1000000,"亿元":100000000}
EXCLUDE={"银行Ⅱ","保险Ⅱ","证券Ⅱ","多元金融"}
LABELS={"cash":"货币资金","assets":"资产总计","debt":"负债合计","cfo":"经营活动现金净额","cfi":"投资活动现金净额","cff":"筹资活动现金净额","fx":"汇率影响","delta":"现金净增加额","ar":"应收账款","stock":"存货","sales":"营业收入","short":"流动负债合计"}
def rounded(x):
    return format(x.quantize(D('.01'),rounding=ROUND_HALF_UP),'f') if x is not None else None
def fmt(x):
    return f"{D(rounded(x)):,}"
def money(x):
    size,suffix=(100000000,"亿元") if abs(x)>=100000000 else (10000,"万元") if abs(x)>=10000 else (1,"元")
    return fmt(x/size)+suffix
@lru_cache(maxsize=1)
def dataset():
    b=SNAP.read_bytes()
    if sha256(b).hexdigest()!=DIGEST:raise ValueError("行业数据指纹不符")
    return json.loads(b)
def identity_and_profit(doc,r):
    codes={}
    for i in range(min(len(doc),14)):
        with closing(doc[i]) as page:
            text=page.get_textpage();lines=text.get_text_bounded();text.close()
        for m in re.finditer(r"(?:公司|证券|股票)(?:代码|代号)\s*[:：]?\s*(\d{6})(?!\d)",lines):
            codes.setdefault(m[1],i+1)
    identity=next(iter(codes.items())) if len(codes)==1 else ("",None)
    # 仅读取与合并营业收入同一张表的净利润总额，不能用归母或持续经营净利润代替。
    rows=[v for v in r["items"] if v["section"] in ("合并利润表","合并损益表") and v["label"] in ("营业收入","营业总收入")]
    meta={(x["headerPage"],x["section"],x["unit"]) for x in rows}
    if len(meta)!=1:return identity,None
    start,section,unit=meta.pop()
    if rows[0].get("matrix"):
        candidates=[x for x in r["items"] if x["section"]==section and x["label"]=="净利润" and x.get("matrix") and x["unit"]==unit]
        heads=r.get("profitHeads",[])
        if len(candidates)!=1 or not heads or any(h["year"]!=str(r["year"]) or h["issuer"]!=r["issuer"] for h in heads):
            return identity,None
        return identity,candidates[0]
    if unit not in UNITS:return identity,None
    found=[];running=False
    for n in range(start,min(len(doc),start+3)+1):
        with closing(doc[n-1]) as page:
            txt=page.get_textpage();lines=[x.strip() for x in txt.get_text_bounded().splitlines()if x.strip()];txt.close()
        for j,line in enumerate(lines):
            plain=re.sub(r"\s+","",line)
            title=uploads.TITLE.fullmatch(plain)
            if title:
                if running or ''.join(k or '' for k in title.groups())!=section:
                    if running:return identity,found[0]if len(found)==1 else None
                    continue
                running=True;continue
            if not running:continue
            other=uploads.UNIT.search(plain)
            if other and other[1]!=unit:return identity,None
            m=re.match(r"^(?:[四五六七八九][、.．]\s*)?净利润(?:[（(]净亏损[^）)]{0,32}[）)])?(?=\s|$)",line)
            if not m:continue
            pair=uploads.read_pair(lines,j,line,m[0],note_column="附注" in ''.join(lines[:10]))
            if pair:
                a,b,excerpt=pair
                found.append(dict(label="净利润",page=n,headerPage=start,scope="合并",section=section,unit=unit,value=a,comparison=b,excerpt=excerpt))
    return identity,found[0]if len(found)==1 else None

def amount(row,side="value"):
    return D(row[side])*UNITS[row["unit"]] if row and row.get(side)!=None and row["unit"]in UNITS else None
def stats(values,own):
    values=sorted(values)
    return dict(mean=rounded(sum(values)/len(values)),median=rounded(median(values)),own=rounded(own),
                above=sum(v>own for v in values),below=sum(v<own for v in values),equal=values.count(own))
def metrics(a,b,c):
    return (a/D(100000000),100*a/b,100*c/b)
def benchmark(year,code,rows):
    if not code:return {"reason":"未找到唯一的股票代码。请用带封面和公司信息的完整年报。"}
    try:db=dataset()
    except (OSError,ValueError):return {"reason":"同行数据文件校验未通过，暂不比较。"}
    if year not in db["periods"]:return {"reason":"同行资料覆盖 2022 至 2025 年。请核对年报年份。"}
    pool=db["periods"][year]["rows"]
    if code not in pool:return {"reason":"这家公司的该年度记录不在可比范围内。"}
    name,industry,*base=pool[code]
    if industry in EXCLUDE:return {"reason":"金融企业的资金统计方式不同，暂不和一般企业比较。"}
    if not all(k in rows for k in ("cash","assets","debt")):return {"reason":"缺少明确的合并货币资金、资产总计或负债合计。请上传完整年报。"}
    values=[amount(rows[k])for k in ("cash","assets","debt")]
    if any(abs(v-D(b))>D(UNITS[rows[k]['unit']])/2 for v,b,k in zip(values,base,("cash","assets","debt"))):
        return {"reason":"年报金额与同行数据库不一致。请核对版本、表名和单位，暂不排名。"}
    if not (0<=values[0]<=values[1] and values[1]>0 and values[2]>=0):return {"reason":"合并金额需回查原表，暂不排名。"}
    peers=[]
    for c,(label,sector,a,b,z,date)in pool.items():
        if c!=code and sector==industry:
            peers.append((c,label,date,metrics(D(a),D(b),D(z))))
    if len(peers)<5:return {"reason":"同年同业有效样本不足 5 家，暂不展示行业位置。"}
    comp=metrics(*values)
    reports=[stats([row[3][i]for row in peers],own)for i,own in enumerate(comp)]
    flip=(D(reports[0]["own"])-D(reports[0]["median"]))*(D(reports[1]["own"])-D(reports[1]["median"]))<0
    return dict(code=code,industry=industry,year=year,date=db["date"],n=len(peers),metrics=reports,flip=flip,
                members=[[c,label,date,*map(rounded,vals)] for c,label,date,vals in peers],
                source=f"https://data.eastmoney.com/bbsj/{year}12/zcfz.html")
def analyze(r,ident,net):
    selected={}
    for k,label in LABELS.items():
        table=("现金流量表",)if k in ("cfo","cfi","cff","fx","delta")else ("利润表","损益表") if k=="sales"else ("资产负债表","财务状况表")
        lines=[v for v in r["items"]if v['scope']=="合并" and v["section"][2:]in table and v["label"]==label]
        if len(lines)==1 and lines[0]["unit"] in UNITS:selected[k]=lines[0]
    if net:selected["net"]=net
    code,page=ident;bench=benchmark(str(r["year"]),code,selected)
    now={k:amount(v)for k,v in selected.items()}
    old={k:amount(v,"comparison")for k,v in selected.items() if v["comparison"]!=None}
    flags=[]
    def flag(title,desc,action,keys,route=""):
        flags.append(dict(title=title,desc=desc,action=action,keys=[k for k in keys.split()if k in selected],route=route))
    tests=r["flow"]["tests"]
    missing=[x['code']for x in tests if x['ok']==None]
    different=[x['code']for x in tests if x['ok']==False]
    if not selected:missing=[]
    check_names=dict(zip(("U01","U02","U03","U04","U05"),("本年现金变化","本年末余额","上年现金变化","上年末余额","年初对上年末")))
    if different:flag("先核对现金流量表","、".join(check_names.get(k,k) for k in different)+" 与年报对不上。","先看金额在哪一列，再核对负号和单位。","delta","flow")
    partial=[t["three"] for t in tests if t.get("three")]
    if missing and len(partial)==len(missing):
        title="经营、投资和筹资合计与年报一致" if all(x["matches"] for x in partial) else "经营、投资和筹资合计与年报有差额"
        flag(title,"汇率栏的两年金额未读全。","可先核对现金来源，再看原表是否留空。","delta","flow")
    elif missing:flag("这些金额还不能核对","、".join(check_names.get(k,k) for k in missing)+" 缺少可确认的金额。","查原表是否留白，不把空白当作零。","delta","flow")
    quality=[]
    for d in (now,old):
        profit=d.get("net");cf=d.get("cfo")
        quality.append({"ratio":rounded(cf/profit)if cf!=None and profit!=None and profit>0 else None,
                        "spread":str(cf-profit)if cf!=None and profit!=None else None})
    cf=now.get("cfo");net=now.get("net");prev=old.get("cfo")
    if cf!=None and cf<0:
        flag("有利润，经营现金却在净流出"if net!=None and net>0 else "经营现金连续两年净流出"if prev!=None and prev<0 else "经营现金净流出",
             "本期经营净流出 "+money(-cf)+"。","核对销售收款和采购付款，分清回款变慢、备货和集中付款。","cfo net ar stock")
    elif net!=None and cf!=None and net>cf:
        flag("经营现金低于净利润","本期相差 "+money(net-cf)+"。","查现金流量表补充资料，看应收、存货和非现金项目的影响。","net cfo")
    if cf!=None and prev!=None and cf>=0 and cf<prev:
        flag("经营净流入减少","比上期少 "+money(prev-cf)+"。","查经营收款和付款明细，区分收入变化与结算时点。","cfo sales")
    if now.get("delta",0)>0 and cf!=None and cf<0 and now.get("cff",0)>0:
        flag("现金增加，但经营在消耗现金","筹资净流入 "+money(now["cff"])+"。","查融资来源、还款时间和资金用途。","delta cfo cff")
    for key,nm in (("ar","应收账款"),("stock","存货")):
        if old.get(key,0)>0 and old.get("sales",0)>0 and now[key]>old[key] and now[key]/old[key]>now["sales"]/old["sales"]:
            flag(nm+"增长快于收入",nm+"增长 "+fmt((now[key]/old[key]-1)*100)+"%，营业收入变动 "+fmt((now["sales"]/old["sales"]-1)*100)+"%。",
                  "查账龄、期后收款和减值准备。"if key=="ar"else "查库存构成、库龄和期后销售。",key+" sales")
    if r.get("cashScope"):flag("两笔受限款分属不同科目","法定准备金与受限同业存款的列报位置不同。","核对账户用途与可支取条件。","cash","basis")
    if bench.get("flip"):flag("资金规模和占比的结论相反","与同行中位数相比，金额和资产占比一个高、一个低。","先核对资产规模与受限明细，再判断可用资金。","cash assets","peer")
    if 'metrics'in bench and D(bench["metrics"][2]["own"])>D(bench["metrics"][2]["median"]) and cf!=None and cf<=0:
        flag("负债占比高于同行中位数","经营现金也没有净流入。","核对一年内到期债务、还款安排和受限存款。","debt assets short cfo")
    changes=[]
    for k in ("cfo","cfi","cff","fx"):
        if k in now and k in old:changes.append([k,str(now[k]-old[k])])
    changes.sort(key=lambda x:abs(D(x[1])),reverse=True)
    deltaChange=str(now["delta"]-old["delta"]) if "delta"in old else None
    balanced=len(changes)==4 and all(tests[i]['ok']is True for i in(0,2)) and deltaChange!=None and sum(D(x[1])for x in changes)==D(deltaChange)
    return dict(code=code,codePage=page,year=r["year"],peer=bench,quality=quality,rows=selected,changes=changes,balanced=balanced,change=deltaChange,flags=flags)
def profit_note(doc,s,r):
    """只读现金流量表补充资料中同页成对出现的双期行，要求至少一期间与合并主表两端相符。"""
    rows=s["rows"]
    if not {"net","cfo"}<=rows.keys():return
    net,flow=rows["net"],rows["cfo"]
    if net["unit"]!=flow["unit"]:return
    matches=[]
    prev=""
    for j in range(max(net["page"],flow["page"]),len(doc)):
        with closing(doc[j])as page:
            t=page.get_textpage();raw=t.get_text_bounded();t.close()
        prefix=prev;prev=re.sub(r"\s+","",raw[-500:])
        if not ("净利润" in raw and "经营性应收" in raw):continue
        clean=re.sub(r"[ \t]","",raw)
        if not re.search("将净利润调节为经营活动现金流量",clean):continue
        start=clean.index("将净利润调节为经营活动现金流量")
        header=prefix+re.sub(r"\s+","",clean[:start])
        if "现金流量表补充资料" not in header:continue
        tail=header.rsplit("现金流量表补充资料",1)[1]
        unit=uploads.UNIT.findall(tail)
        full=r.get("supplement",{}).get("note")==r["fingerprint"] and j+1==208
        if full:
            if net["unit"]!="千元" or "四合并财务报表项目附注" not in header or "经营活动现金流量2024年度2023年度" not in re.sub(r"\s+","",clean):continue
        elif not unit or unit[-1]!=net["unit"] or "本期金额上期金额"not in tail:continue
        lines=[x.strip()for x in raw.splitlines()if x.strip()]
        def lookup(key):
            hits=[]
            for i,line in enumerate(lines):
                if not line.startswith(key):continue
                for stop in range(i+1,min(i+3,len(lines))+1):
                    text=" ".join(lines[i:stop])
                    m=re.fullmatch(re.escape(key)+r"(?:（[^）]{1,25}）)?\s+"+uploads.PAIR.pattern,text)
                    if m:
                        values=[uploads.amount_text(m[k])for k in ("now","prior")]
                        if None not in values:hits.append(dict(label=key,value=values[0],comparison=values[1],unit=net["unit"],page=j+1,scope="合并",section="现金流量表补充资料",excerpt=text,amountOnly=True))
                        break
            return hits[0] if len(hits)==1 else None
        first=lookup("净利润");last=lookup("经营活动产生的现金流量净额")
        if not first or not last:continue
        if not any(amount(first,t)==amount(net,t) and amount(last,t)==amount(flow,t) for t in ("value","comparison")):continue
        extra=[lookup(k)for k in ("存货的减少","经营性应收项目的减少","经营性应付项目的增加")]
        if full:extra=[lookup(k)for k in ("存货减少（增加） /","经营性应收项目增加","经营性应付项目增加")]
        matches.append((first,last,extra))
    if len(matches)!=1:return
    first,last,extra=matches[0]
    rows.update(noteNet=first,noteFlow=last)
    if all(extra):rows.update(zip(("stockAdj","arAdj","apAdj"),extra))
    for z,side in enumerate(("value","comparison")):
        part=s["quality"][z];a=amount(net,side);b=amount(flow,side)
        if a==None or b==None:continue
        diff=amount(first,side)-a;endgap=amount(last,side)-b
        if diff or endgap:
            k="净利润"if diff else "经营现金净额"
            v=diff or endgap
            why=("上期" if z else "本期")+k+"，补充资料比主表"+("多 " if v>0 else "少 ")+fmt(abs(v))+" 元。"
            note=dict(page=first["page"],mismatch=why,gap=str(diff),endGap=str(endgap))
            if r["fingerprint"]=="23bb5c12552c1993df3ba3a60dd5ecd07f511e9f8410bc253e5a152d253ce122" and z and diff==D("63014.76") and endgap==0:
                with closing(doc[125])as page:
                    t=page.get_textpage();text=re.sub(r"\s+","",t.get_text_bounded());t.close()
                if all(w in text for w in ("追溯调整法","调增营业成本74,135.01","调减所得税费用11,120.25")):
                    note.update(policy=126,explain="追溯调整增加营业成本 74,135.01 元、减少所得税费用 11,120.25 元。差额与两者之差相同，需复核上期列是否同步调整。")
            part["note"]=note
            s["flags"].insert(0,dict(title=("上期"if z else "本期")+k+"在两处金额不同",desc=why,action="请查两处是否都更新了上年的金额。",route="note"+str(z),keys=["net","noteNet","noteFlow","cfo"]))
        elif all(extra):
            total=sum(amount(x,side)for x in extra)
            part["note"]=dict(page=first["page"],subtotal=str(total),other=str(b-a-total))


def compare_three_flows(flow):
    """三项小计独立对照披露额，不补汇率、不改变五项正式结论。"""
    rows=flow["rows"]
    for test in flow["tests"]:
        if test["code"] not in ("U01","U03") or test["ok"] is not None:
            continue
        terms=test["terms"]
        issues=[(t["row"],t["issue"]) for t in terms if t["issue"]]
        if issues != [(4,"两期金额未取全")] or rows[4] is not None:
            continue
        used=[rows[i] for i in (1,2,3,5)]
        if any(not x or x.get("scope")!="合并" or x.get("section")!="合并现金流量表" for x in used):
            continue
        headers={x.get("headerPage") for x in used}
        units={x["unit"] for x in used}
        if len(headers)!=1 or None in headers or len(units)!=1 or used[0]["unit"] not in UNITS:
            continue
        side="value" if test["code"]=="U01" else "comparison"
        if any(x.get(side) is None for x in used):
            continue
        values=[D(x[side]) for x in used]
        total=sum(values[:3])
        gap=total-values[3]
        test["three"]=dict(total=format(total,"f"),gap=format(gap,"f"),
                           matches=gap==0,unit=used[0]["unit"])


def reader_notes(r):
    """只改读者看到的文字，保留原报表项目、页码和计算值。"""
    explanations={
        "金额是主表行候选值":"金额由程序从年报中读取，请核对年份、币种和单位。空白不按零计算。",
        "未匹配到能够核实的主表双期金额行":"无法从这份 PDF 读取连续两年的金额。可以对照原文手动填写，或上传能选中文字的 PDF。",
        "当前版式未匹配到主表候选行":"没找到可直接读取的报表金额，请打开原文核对。",
        "并列表按同页表题":"合并数据和公司数据在同一页时，网站按表名、年份、单位和列的位置区分两组金额。核对集团现金流时只用合并列。",
        "部分表段未定位到单位":"部分金额的单位还不确定，请先查看年报上的单位再比较。",
        "现金构成或受限分类无法唯一核实":"现金包括哪些款项、哪些钱不能随时用，还需要逐笔核对年报附注。",
    }
    r["limitations"]=[next((v for k,v in explanations.items() if line.startswith(k)),line) for line in r["limitations"]]
    for row in r.get("skipped",[]):
        if row["reason"]=="未确认双期金额，保留缺项":
            row["reason"]="无法同时确认本年和上年金额，暂不用于计算。"
    for entries in r["insights"].values():
        for item in entries:
            title=item["title"]
            if title.startswith("流动比率 · "):
                ratio=title.split(" · ")[1].split()[0]
                item["detail"]=f"每 1 元流动负债，对应约 {ratio} 元流动资产。"+item["detail"]
            item["title"]=title.replace("需核查的资金限制披露","这笔钱能随时使用吗？").replace("跨表资金差额 · ","货币资金减去期末现金及现金等价物 · ").replace("现金构成附注对照","附注和现金流量表的期末金额一致吗？").replace("核实跨表差额的构成","货币资金和期末现金及现金等价物为什么不同？").replace("区分受限存款的列报位置","不能随时取用的存款记在哪个科目？")
            item["detail"]=item["detail"].replace("请按项目调节，勿把余额之差直接填入受限资金。","两笔余额的差额不能直接当成受限资金。").replace("现金等价物一栏未定位到双期数，保留空缺。","未能同时读到本年和上年的现金等价物金额，这一栏暂时留空。").replace("勿将合计数全额抵减货币资金。","不能把两笔钱都从货币资金中扣掉。")


def column_comparison(r,data):
    """只为来源已核准的年报或节选生成对照，不改变真实取数、批注和工作底稿。"""
    if not r.get("companyCheck"):return
    import sample_extract
    import column_lab,note_source
    manifest=sample_extract.spec()
    if r["fingerprint"]==manifest["full"]["sha256"]:
        pages=manifest["pages"]
        if [x["page"] for x in r["matrices"]]!=pages:return
        proof=note_source.read(data)
        end=r["flow"]["rows"][6]
        if not end or end["unit"]!=proof["unit"] or end["scope"]!="合并" or end["comparison"] is None:return
        proof["gaps"]=[str(D(c)-D(end[k])) for c,k in zip(proof["computed"],("value","comparison"))]
        r["supplement"]=proof
        audit=column_lab.compare_note(proof,column_lab.exercise_pages(data,pages))
    elif r["fingerprint"]==manifest["short"]["sha256"]:
        audit=column_lab.check_note()
    else:return
    if audit["statement"]!=r["fingerprint"]:return
    r["columnComparison"]={k:audit[k] for k in ("statement","note","runs","summary")}

def money_restriction(doc,r):
    # 该版附注的单位取自第 138 页，受限金额在第 156 页另行披露。不能用余额差反推。
    if r.get("supplement",{}).get("note")!=r["fingerprint"]:return
    with closing(doc[155]) as page,closing(page.get_textpage()) as text:
        source=text.get_text_bounded()
    note=source.partition("(1) 货币资金")[2].partition("(2) 交易性金融资产")[0]
    money=r["study"]["rows"].get("cash")
    if not money or money["unit"]!="千元" or "四 合并财务报表项目附注" not in source:return
    total=re.findall(r"(?m)^([\d,]+) ([\d,]+)\r?$",note)
    if len(total)!=1 or list(map(uploads.amount_text,total[0]))!=[money["value"],money["comparison"]]:return
    found=re.findall(r"于2024年12月31日，本集团使用用途受到限制的货币资金为人民币([\d,]+)千元（2023年12月31日：人民币([\d,]+)千元）",note)
    if len(found)!=1:return
    a,b=map(uploads.amount_text,found[0])
    row=dict(label="受限货币资金",scope="合并",section="货币资金附注",value=a,comparison=b,unit="千元",page=156,amountOnly=True)
    r["study"]["rows"]["restricted"]=row
    desc=f"附注披露年末受限货币资金 {D(a):,} 千元，上年末 {D(b):,} 千元。请核实限制条件和解除时间。"
    r["insights"]["safety"].insert(0,dict(title="哪些钱不能随时用？",page=156,detail=desc))
    r["insights"]["risk"].append(dict(title="受限货币资金",page=156,detail=desc))
    interests=re.findall(r"(?m)^应计利息 ([\d,]+) ([\d,]+)\r?$",note)
    other=next((v for v in r["supplement"]["lines"] if v["label"]=="可随时用于支付的其他款项"),None)
    if len(interests)!=1 or not other:return
    x,y=map(uploads.amount_text,interests[0])
    rows=r["study"]["rows"]
    rows["interest"]=dict(row,label="应计利息",value=x,comparison=y)
    cells=other["cells"]
    rows["extraCash"]=dict(row,label=other["label"],page=209,value=cells[0]["value"],comparison=cells[1]["value"],
                           amountOnly=False,matrix=dict(nowBox=cells[0]["box"],priorBox=cells[1]["box"]))
    end=r["flow"]["rows"][6]
    # 用原始千元数对两期分别复算。仅提供核对路径，不把算式视作账户受限原因的证明。
    checks=[]
    for key in ("value","comparison"):
        vals=[D(v[key]) for v in (money,row,rows["interest"],rows["extraCash"],end)]
        m,limited,interest,extra,actual=vals
        if m-limited-interest+extra!=actual:return
        checks.append(f"{m:,} − {limited:,} − {interest:,} ＋ {extra:,} ＝ {actual:,} 千元")
    r["cashBridge"]=checks

def enrich(data,r):
    reader_notes(r)
    compare_three_flows(r["flow"])
    with pdf.PdfDocument(data) as doc:
        ident,net=identity_and_profit(doc,r)
        r["study"]=analyze(r,ident,net)
        money_restriction(doc,r)
        profit_note(doc,r["study"],r)
if __name__=="__main__":
    streaming="--progress"in sys.argv
    def notify(stage,pages,total):
        if streaming:print(json.dumps(dict(stage=stage,pages=pages,total=total)),flush=True)
    try:
        data=sys.stdin.buffer.read();r=uploads.extract(data,notify)
        notify("peers",r["pages"],r["pages"])
        try:column_comparison(r,data)
        except (ValueError,OSError,IndexError,KeyError,ArithmeticError,pdf.PdfiumError,ImportError):
            r["limitations"].append("未能核准对照所用的附注，保留原表计算结果。")
        try:enrich(data,r)
        except (ValueError,ArithmeticError,IndexError,KeyError,pdf.PdfiumError,OSError):
            r["limitations"].append("经营数据未能完整核实，保留原表复核。")
        print(json.dumps({"result":r}if streaming else r,ensure_ascii=False))
    except (ValueError,pdf.PdfiumError)as e:
        print(json.dumps({"error":str(e) if isinstance(e,ValueError)else "PDF 无法读取，请检查文件。"},ensure_ascii=False))

