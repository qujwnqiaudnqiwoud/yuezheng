"""四处同额，先验表头。三处同源披露只能核对取数，不能代替外证。"""
from decimal import Decimal as D
from copy import deepcopy
import re
from audit import compact, require, amt, VALUES

REASONS=("保函保证金及授信保证金","定期存单违规担保")
SOURCES=(
    ("corrected",156,"报表附注","第 155 页第 81 项续表"),
    ("corrected",32,"管理层讨论与分析","期末主要资产受限情况"),
    ("notice",22,"更正公告","第 21 页第 11 项更正后续表"),
    ("notice",41,"更正公告","第 34 项 · 母公司财务报表主要项目注释"),
)
def pair(block):
    require(block,["项目期末账面价值受限原因"])
    values=[]
    for label in REASONS:
        matches=re.findall("货币资金("+VALUES+")"+label,block)
        if len(matches)!=1:raise ValueError("分项缺失或重复，请回查公告范围")
        values.append(amt(matches[0]))
    if re.findall("合计("+VALUES+")",block)!=[f"{sum(values):,.2f}"]:
        raise ValueError("公告分项与合计不符")
    return tuple(values)

def notice_sections(doc):
    prev,top,other=[compact(doc[p-1].get_textpage().get_text_bounded()) for p in (21,22,41)]
    require(prev,['（11）“第三节管理层讨论与分析”','截至报告期末主要资产受限情况'])
    if not prev.endswith("更正后：单位：元币种：人民币") or not top.startswith("项目期末账面价值受限原因"):
        raise ValueError("缺少续表口径或单位")
    section=other.split("（34）")[-1].split("（35）")[0]
    require(section,["十七、母公司财务报表主要项目注释1、货币资金","更正后：单位：元币种：人民币"])
    return pair(top.split("（12）")[0]),pair(section.split("更正后：")[1])

def matrix(case):
    return [tuple(dict(case.new.items)[name] for name in REASONS),
            tuple(case.disclosed[name] for name in REASONS),case.notice_pair,case.parent_pair]

def add_checks(case,check):
    for label,amount in zip(REASONS,case.notice_pair):
        check("跨文件 "+label,case.disclosed[label],amount,"更正版 P32 / 更正公告 P21–22")

def perturb(case,mask,amount):
    """bit 0、1、2 对应附注、管理层、公告。禁止改动母公司及原文件。"""
    if type(mask)!=int or mask not in range(8):raise ValueError("仅可选择三处同口径披露")
    if not isinstance(amount,str) or not re.fullmatch(r'-?(?:0|[1-9]\d{0,8})(?:\.\d{1,2})?',amount):
        raise ValueError("请输入精确到分的调拨金额")
    delta=D(amount)
    if delta==0:raise ValueError("调拨额不能为零")
    rows=matrix(case)
    for i in range(3):
        if mask & (1<<i):
            a,b=rows[i]
            if min(a+delta,b-delta)<0:raise ValueError("调拨后任一项目不可为负")
            rows[i]=(a+delta,b-delta)
    probe=deepcopy(case)
    probe.new.items=list(zip(REASONS,rows[0]))
    probe.disclosed=dict(zip(REASONS,rows[1]))
    probe.notice_pair=rows[2]
    checks=[dict(code=c["id"],difference=str(c["actual"]-c["expected"]),ok=c["ok"])
            for c in probe.validate() if int(c["id"][1:])>=22]
    return dict(mask=mask,amount=amount,rows=[dict(doc=d,page=p,title=t,caption=c,eligible=i<3,
        values=[str(x) for x in rows[i]],total=str(sum(rows[i]))) for i,(d,p,t,c) in enumerate(SOURCES)],
        checks=checks,failed=[r["code"] for r in checks if not r["ok"]])

def sweep(case,amount="10000"):
    results=[perturb(case,i,amount) for i in range(8)]
    return [dict(mask=x["mask"],pages=[SOURCES[i][1] for i in range(3) if x["mask"]&(1<<i)],
        two=any(k in x["failed"] for k in ("C22","C23")),three=bool(x["failed"]),failed=x["failed"]) for x in results]
