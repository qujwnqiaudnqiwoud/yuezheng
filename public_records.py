"""公开年报对照与复核分流。没有上传内容或原文凭据时不生成财务判断。"""
from decimal import Decimal
from pocketflow import Flow, Node
from audit import Case,MANIFEST,check_source

def reconciliation():
    """逐次核对来源。期间按文件披露日期分开，未经授权不跨文件写入用户的工作底稿。"""
    case=Case()
    def capture(label,a,b,old_page,new_page,notice=None,old_heading=None,new_heading=None):
        return dict(label=label,old=str(a),new=str(b),change=str(b-a),oldPage=old_page,newPage=new_page,
                    notice=notice,oldHeading=old_heading,newHeading=new_heading)
    compare=[]
    for scope,title in (("group","合并"),("parent","母公司")):
        a=case.old.statements[scope];b=case.new.statements[scope]
        group=scope=="group"
        balance=78 if group else 80
        end=87 if group else 88
        compare.append(capture(title+"货币资金",a.money,b.money,balance,balance,2 if group else 3))
        compare.append(capture(title+"期末现金",a.cash,b.cash,end,end,3,86 if group else 88,86 if group else 87))
    gap=case.new.statements['group'].cash-case.new.statements['parent'].cash
    restriction=capture('受限货币资金',case.old.restricted,case.new.restricted,155,156)
    # C01 至 C25 位于对应的报表或附注。合并更正行跨第 2、3 页，不能只按文字抽取顺序判范围。
    def proof(i):
        if i<=8:
            doc="original" if i<5 else "corrected"
            group=([78,117],[86,87,155],[155,156],[78,87,155,156])[(i-1)%4]
            return [[doc,n] for n in group]
        if i<=20:
            field=(i-9)//3
            page=(78,87,80,88)[field]
            header=[["corrected",86]] if page==87 else [["corrected",87]] if page==88 else []
            return header+[["original",page],["corrected",page]]+[["notice",n] for n in ([2,3] if field<2 else [3])]
        if i==21:return [[k,n]for k in ("original","corrected")for n in (78,87,155,156)]
        if i<=23:return [["corrected",156],["corrected",32]]
        return [["corrected",32],["notice",21],["notice",22]]
    rows=[dict(**x,pages=proof(i)) for i,x in enumerate(case.checks,1)]
    return dict(versions=MANIFEST,compare=compare,difference=str(gap),restriction=restriction,
                changes=case.flow_bridge()["rows"],checks=rows,parts=[dict(label=k,value=str(v))for k,v in case.new.items])

class ReadScope(Node):
    def post(self,ctx,prep,res):
        r=ctx["report"]
        ctx["tasks"]=[]
        if not r["items"]:return "read"
        if not any(item and item["scope"]=="合并" for item in r["flow"]["rows"]):
            return "scope"
        return "flow"

def add(ctx,kind,action,what,why,where="",**extra):
    ctx["tasks"].append(dict(kind=kind,action=action,title=what,reason=why,where=where,**extra))

class ReadManually(Node):
    def post(self,ctx,prep,res):
        r=ctx["report"]
        add(ctx,"缺数据","manual","暂时没有读到可核对的金额",
            "保留原文空白，在现金流量表逐项录入表头、页码和两期金额。" if r["hasText"] else
            "这份文件读不到文字。请按扫描件填写，或上传可复制文字的年报。","原件")

class NoCashTable(Node):
    def post(self,ctx,prep,res):
        add(ctx,"缺报表","manual","未找到唯一的合并现金流量表",
            "核对报表范围与币种。当前已识别的项目可以逐笔查阅，暂时无法核对现金收支。","原件")
        return "check"

class CheckCash(Node):
    def post(self,ctx,prep,res):
        r=ctx["report"]
        tests=r["flow"]["tests"]
        groups=[t for t in tests if t["ok"] is False]
        for t in groups:
            amount=Decimal(t["gap"])
            title=("本期净增加额","本期期末余额","上年现金净增加额","上年末余额","年初与上年末余额")[int(t["code"][1:])-1]
            add(ctx,"有差额","formula",title+"相差 "+f"{abs(amount):,} "+t["unit"],
                ("本年初比上年末" if t["code"]=="U05" else "计算结果比年报")+
                ("多" if amount>0 else "少")+"。请核对正负号、年份和金额单位。"+
                ("舍入区间仅供核对，原差额保留。" if t.get("precision") else ""),
                "、".join(str(n) for n in t["pages"])+" 页",code=t["code"])
        missing=[t for t in tests if t["ok"] is None]
        if missing:
            issues=list(dict.fromkeys(x for t in missing for x in t.get("faults",[])))
            summary="、".join(issues[:2])
            if len(issues)>2:summary+="等 "+str(len(issues))+" 处"
            if all(t.get("three") for t in missing):
                add(ctx,"汇率","formula","现金来源核对","汇率栏未读全。先看经营、投资、筹资的合计与年报相差多少。","看计算",code=missing[0]["code"])
            else:
                add(ctx,"缺数据","formula",str(len(missing))+" 项暂时无法核对",summary+"。空白不按零计算。","查看原因",code=missing[0]["code"])
        return "check"

class TraceScope(Node):
    def post(self,ctx,prep,res):
        r=ctx["report"]
        if r.get("edition"):
            add(ctx,"版本","revision","核对同一年度的更正范围",
                "按原版、更正版及对应公告核对调整额。分开查看合并与母公司期末余额。","2022 年报")
        if r.get("matrices"):
            end=r.get("companyCheck",{}).get("endDelta")
            where="、".join(str(x["page"])for x in r["matrices"])+" 页"
            msg="看清每列的年份，再看是集团还是公司。"
            if end is not None:msg=f"合并减公司期末数为 {Decimal(end):,} "+r["flow"]["rows"][6]["unit"]+"。"+msg
            add(ctx,"分清列","matrix","分清并列的合并与公司金额",msg,where)
        if r.get("supplement"):
            q=r["supplement"]
            add(ctx,"附注","note","核对现金构成的四个分项",
                "附注加总减合并期末余额，本期 "+q["gaps"][0]+" 千元，比较期 "+q["gaps"][1]+" 千元。","138、209 页")
        if r.get("cashScope"):
            q=r["cashScope"]
            add(ctx,"存款","basis","分开核实两笔受限存款",
                "货币资金项下列报 "+f'{Decimal(q["reserve"]):,}'+" 元，拆出资金项下另列 "+
                f'{Decimal(q["fixed"]):,}'+" 元。请逐笔查阅分类。","86、103 页")
        elif not r.get("edition"):
            def group(k):
                cols=[x for x in r["items"]if x["scope"]=="合并" and x["label"]==k]
                return cols[0] if len(cols)==1 and cols[0]["unit"]!="待确认" else None
            money=group("货币资金")
            cash=group("期末现金及现金等价物余额")
            if money and cash and money["unit"]==cash["unit"] and (gap:=Decimal(money["value"])-Decimal(cash["value"])):
                add(ctx,"差额","bridge","为什么货币资金和期末现金不同？",
                    "货币资金减期末现金及现金等价物为 "+f'{gap:,} '+cash["unit"]+"。差额不能直接认定为受限资金。",
                    f'{money["page"]}、{cash["page"]} 页')
        z=r.get("scopeReview") or {}
        if z.get("same"):
            add(ctx,"表头","scope","合并与母公司有 "+str(z["same"])+" 对金额相同的科目",
                "其中 "+str(z["sameBoth"])+" 对两期均相同。需核对科目上方的表题和报告范围。","同名科目")
        if all(t["ok"] for t in r["flow"]["tests"]):
            add(ctx,"相符","formula","现金流量表的 5 项计算都能对上",
                "两年的现金增减和年末余额都能对上，本年初也等于上年末。还需核对表名和年份。","查看计算过程",code="U01")

read,manual,scope,flow,trace=ReadScope(),ReadManually(),NoCashTable(),CheckCash(),TraceScope()
read.next(manual,"read")
read.next(scope,"scope")
read.next(flow,"flow")
scope.next(trace,"check")
flow.next(trace,"check")
graph=Flow(start=read)

def queue(report):
    ctx={"report":report}
    graph.run(ctx)
    return ctx["tasks"]
