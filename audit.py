"""观典防务2022年度：基于披露原件的确定性提取与复核。"""
from copy import deepcopy
from dataclasses import dataclass
from decimal import Decimal as D
from functools import lru_cache
import hashlib
import io
import json
from pathlib import Path
import re
import threading

import pypdfium2 as pdf
from PIL import ImageDraw
from openpyxl import Workbook
from openpyxl.styles import Font, Alignment, Border, Side
from openpyxl.utils import get_column_letter
from openpyxl.worksheet.page import PageMargins

ROOT = Path(__file__).resolve().parent
MANIFEST = json.loads((ROOT / "data/sources.json").read_text())
DOCS = {k: ROOT / "data" / v["file"] for k, v in MANIFEST.items()}
LABELS = {"original": "原版年报", "corrected": "更正后年报", "notice": "更正公告"}
VALUES = r"-?(?:\d{1,3}(?:,\d{3})+|\d+)\.\d{2}"
PDF_LOCK = threading.Lock()

def amt(raw):
    return D(raw.replace(",", ""))

def compact(raw):
    return re.sub(r"\s+", "", raw)

def capture(raw, pattern, name):
    match = re.search(pattern, raw)
    if not match:
        raise ValueError(f"无法定位{name}，请复核报表版本、表段和页码。")
    return match

def cell(raw, label):
    return amt(capture(compact(raw), re.escape(label) + f"({VALUES})", label)[1])

def require(text, fragments):
    for fragment in fragments:
        if fragment not in compact(text):
            raise ValueError("缺少表头或口径依据：" + fragment)

def read_pages(doc, pages):
    return {n: doc[n-1].get_textpage().get_text_bounded() for n in pages}

@dataclass(frozen=True)
class Statement:
    scope: str
    money: D
    cash: D

@dataclass
class Annual:
    statements: dict
    note_money: D
    note_cash: D
    restricted: D
    items: list

def read_annual(doc):
    pages = read_pages(doc, [78, 80, 86, 87, 88, 117, 155, 156])
    flow = compact("".join(pages[i] for i in (86, 87, 88)))
    group, parent = flow.split("母公司现金流量表", 1)
    statements = {}
    for scope, page, section, title in (("group",78,group,"合并"),("parent",80,parent,"母公司")):
        balance = compact(pages[page]).split(title + "资产负债表", 1)[1]
        require(balance, ["观典防务技术股份有限公司","币种:人民币" if "币种:人民币" in balance else "币种：人民币","2022年12月31日2021年12月31日"])
        require(section, ["2022年度", "2021年度"])
        m = capture(balance, "货币资金(?:七、1)?(" + VALUES + ")", "期末货币资金")
        statements[scope] = Statement(scope, amt(m[1]), cell(section, "六、期末现金及现金等价物余额"))
    note = compact(pages[117]).split("1、货币资金", 1)[1].split("2、", 1)[0]
    detail = compact(pages[155] + pages[156]).split("81、所有权或使用权受到限制的资产", 1)[1].split("82、", 1)[0]
    items = [(reason, amt(number)) for number,reason in re.findall("货币资金("+VALUES+r")([^\d/]+?)(?=货币资金|合计|2022年年度报告)", detail)]
    if not items: raise ValueError("未找到受限货币资金明细")
    return Annual(statements, cell(note,"合计"),cell(pages[155],"三、期末现金及现金等价物余额"),cell(detail,"合计"),items)

def read_notice(doc):
    first=doc[1].get_textpage().get_text_bounded()
    pg=doc[2]; text=pg.get_textpage()
    found=text.search("母公司财务报表调整情况").get_next()
    if not found: raise ValueError("公告缺少合并与母公司表段边界")
    left,bottom,right,top=text.get_charbox(found[0])
    above=text.get_text_bounded(0,top+1,pg.get_width(),pg.get_height())
    below=text.get_text_bounded(0,0,pg.get_width(),bottom-1).split("2023 年第一季报调整情况")[0]
    require(first,["合并财务报表调整情况","2022年","调整前金额","调整金额","调整后金额"])
    tables={}
    for scope,block in (("group",first+above),("parent",below)):
        for field, name in (("money","货币资金"),("cash","期末现金及现金等价物余额")):
            match=capture(block,re.escape(name)+r"\s+("+VALUES+r")\s+("+VALUES+r")\s+("+VALUES+")",name)
            tables[(scope,field)]=tuple(amt(s) for s in match.groups())
    return tables

def check_source(doc_id):
    path=DOCS[doc_id]
    with path.open("rb") as f: digest=hashlib.file_digest(f,"sha256").hexdigest()
    if digest!=MANIFEST[doc_id]["sha256"]: raise ValueError(LABELS[doc_id]+"指纹与已核原件不符")
    return path

class Case:
    def __init__(self):
        with PDF_LOCK:
            for k in DOCS:check_source(k)
            with pdf.PdfDocument(DOCS["original"]) as d:self.old=read_annual(d)
            with pdf.PdfDocument(DOCS["corrected"]) as d:
                self.new=read_annual(d)
                # 管理层讨论与分析中的分项表和报表附注分开取数。
                overview=d[31].get_textpage().get_text_bounded()
                self.disclosed={}
                for reason in ("保函保证金及授信保证金","定期存单违规担保"):
                    matches=re.findall(r"货币资金\s+("+VALUES+r")\s+"+reason,overview)
                    if len(matches)!=1:
                        raise ValueError("第32页受限资金类别缺失或重复。")
                    self.disclosed[reason]=amt(matches[0])

            with pdf.PdfDocument(DOCS["notice"]) as d:
                from triangulate import notice_sections
                self.notice=read_notice(d)
                self.notice_pair,self.parent_pair=notice_sections(d)
            from uploads import extract
            self.flows=[extract(DOCS[d].read_bytes())["flow"] for d in ("original","corrected")]
        self.checks=self.validate()
    def adjustments(self,scope):
        a=self.old.statements[scope]; b=self.new.statements[scope]
        m=b.money-a.money; c=b.cash-a.cash
        return [dict(label=k,value=f"{v:,.2f}") for k,v in (("货币资金调整额",m),("现金及现金等价物调整额",c),("两项调整额之差",m-c))]
    def validate(self):
        rows=[]
        def check(name,actual,expected,source):
            rows.append({"id":f"C{len(rows)+1:02d}","name":name,"actual":actual,"expected":expected,"ok":actual==expected,"source":source})
        for key,ann in (("原版",self.old),("更正版",self.new)):
            g=ann.statements["group"]
            check(key+" 主表与货币资金附注",g.money,ann.note_money,key+"年报 P78 / P117")
            check(key+" 现金流量表与构成附注",g.cash,ann.note_cash,key+"年报 P87 / P155")
            check(key+" 受限项目加总",sum(v for _,v in ann.items),ann.restricted,key+"年报 P155–156")
            check(key+" 期末现金调节",g.money-ann.restricted,g.cash,key+"年报 P78 / P87 / P155–156")
        for scope in ("group","parent"):
            for field in ("money","cash"):
                a=getattr(self.old.statements[scope],field); b=getattr(self.new.statements[scope],field)
                for label,v,other in zip(["前值","变动","后值"],(a,b-a,b),self.notice[scope,field]):
                    check(("合并" if scope=="group" else "母公司")+("货币资金" if field=="money" else "现金及现金等价物")+label,v,other,"两版年报与公告 P2–3")
        old,new=self.old.statements["group"],self.new.statements["group"]
        check("版本间期末现金调节",(new.money-old.money)-(self.new.restricted-self.old.restricted),new.cash-old.cash,"两版年报 P78 / P87 / P155–156")
        for reason,expected in self.disclosed.items():
            amount=sum((v for k,v in self.new.items if k==reason),D(0))
            check("更正版 "+reason,amount,expected,"更正版 P156 / P32")
        from triangulate import add_checks
        add_checks(self,check)
        return rows
    def flow_bridge(self):
        rows=[]
        for before,after in zip(*(flow["rows"] for flow in self.flows)):
            if not before or not after or before["unit"]!="元" or after["unit"]!="元":
                raise ValueError("缺少同口径现金流量项目")
            rows.append(dict(label=before["label"],old=before["value"],new=after["value"],
                             change=str(D(after["value"])-D(before["value"])),page=after["page"]))
        gap=sum(D(r["change"]) for r in rows[:5])-D(self.bridge()["cashChange"])
        return dict(rows=rows,flows=self.flows,residual=str(gap),
                    valid=not gap and all(t["ok"] for f in self.flows for t in f["tests"]))

    def result(self,scope):
        if not all(row["ok"] for row in self.validate()): raise ValueError("披露对照存在差异，底稿已转人工复核。")
        item=self.new.statements[scope]; target=self.new.statements["group"]
        valid=item.scope==target.scope and item.cash==target.cash
        return {"status":"可采信" if valid else "退回复核","candidate":f"{item.cash:,.2f}","target":f"{target.cash:,.2f}","difference":f"{item.cash-target.cash:,.2f}","pages":[86,87]+([] if valid else [88])}
    def experiments(self):
        # 故障仅注入副本，重跑同一个 validate，保留全部未通过的编号。
        trials=[]
        for name in ("原始对照","货币资金附注缩小一万倍","误取上期现金","用原版替换更正版",
                     "漏取全部受限明细","重复计入附注合计","明细间挪移一万元","两页同时同向错分"):
            probe=deepcopy(self)
            new=probe.new
            if name=="货币资金附注缩小一万倍":
                new.note_money/=D(10000)
            elif name=="误取上期现金":
                new.note_cash=D("377140668.86")
            elif name=="用原版替换更正版":
                probe.new=probe.old
            elif name=="漏取全部受限明细":
                new.items.clear()
            elif name=="重复计入附注合计":
                new.items.append(("重复合计",new.restricted))
            elif name in ("明细间挪移一万元","两页同时同向错分"):
                (a,x),(b,y)=new.items
                new.items=[(a,x+D(10000)),(b,y-D(10000))]
                if name=="两页同时同向错分":
                    probe.disclosed[a]+=D(10000)
                    probe.disclosed[b]-=D(10000)
            failed=[row["id"] for row in probe.validate() if not row["ok"]]
            baseline=[key for key in failed if int(key[1:])<=21]
            previous=[key for key in failed if int(key[1:])<=23]
            trials.append(dict(name=name,failed=failed,previous=previous,baseline=baseline,mutated=name!="原始对照"))
        return trials

    def bridge(self):
        """本案限定的期末调节。保留所有原始金额与单项遗漏时的差额。"""
        group = self.new.statements["group"]
        gap = group.money - group.cash
        rows = []
        for reason, value in self.new.items:
            rows.append({"reason": reason, "amount": str(value),
                         "share": str(value / group.money),
                         "residual": str(gap - (self.new.restricted - value))})
        return {"items": rows, "residual": str(gap - self.new.restricted),
                "cashShare":str(group.cash / group.money),
                "moneyChange":str(group.money-self.old.statements["group"].money),
                "restrictedChange":str(self.new.restricted-self.old.restricted),
                "cashChange":str(group.cash-self.old.statements["group"].cash)}

    def analysis(self):
        def box(title,detail,*refs):
            return dict(title=title,detail=detail,refs=[dict(doc=d,page=p) for d,p in refs])
        g=self.new.statements["group"]; r=self.new.restricted
        ok=sum(x["ok"] for x in self.checks)
        return {"reliability":[box("披露一致性",f"本案例完成 {len(self.checks)} 项确定性对照，其中 {ok} 项相符。结论限于已检查的披露金额。",("notice",2),("notice",3)),box("主表与附注互证",f"更正版货币资金 {g.money:,.2f} 元，附注同项 {self.new.note_money:,.2f} 元。期末现金及现金等价物为 {g.cash:,.2f} 元。",("corrected",78),("corrected",117),("corrected",87),("corrected",155))],
        "safety":[box("使用受限的货币资金",f"受限金额 {r:,.2f} 元，占合并货币资金 {g.money:,.2f} 元的 {r/g.money:.2%}。分子、分母均为更正版2022年末余额。",("corrected",78),("corrected",156)),*[box(reason,f"期末金额 {v:,.2f} 元。后续解除情况需查合同、保证金或担保解除凭证。",("corrected",156)) for reason,v in self.new.items]],
        "risk":[box("取数风险 · 跨页表段", "公告第3页上方延续合并表，下方开始母公司表。核对上一页表名，再核期末余额。",("notice",2),("notice",3)),box("披露事项 · 担保和保证金",f"受限货币资金披露额较原版增加 {r-self.old.restricted:,.2f} 元。可追查担保合同、履约期限和解除证明；报表披露无法单独证明资金实际存在。",("original",155),("original",156),("corrected",156))]}
    def export(self,scope,letter,trace=(),ballot=None,exposure="离线复算",history=()):
        w=Workbook(); summary=w.active;summary.title="复核意见";r=self.result(scope)
        summary.append(["观典防务2022年合并口径","复核结果"]);summary.append(["候选底稿",letter]);summary.append(["结论",r["status"]])
        for k,n in (("candidate","候选期末余额"),("target","合并期末余额"),("difference","候选减合并")):summary.append([n,amt(r[k])])
        summary.append(["使用范围","仅判断候选余额能否用于本次合并底稿"])
        summary.append(["取证前人工初判",ballot or "未记录"])
        summary.append(["资料开放方式",exposure])
        summary.append(["签字前核实","第86页合并表头与第87页期末行。第88页属于母公司。"])
        trail=w.create_sheet("取证过程")
        trail.append(["候选底稿","取证前初判","资料开放方式","节点","执行方式","输入字段","执行动作","复核含义","本步暂停次数","最近暂停来源","最近未执行的答复"])
        frames=history or [dict(letter=letter,trace=trace,ballot=ballot,exposure=exposure)]
        messages={"accept":"表头与余额均相符","return":"口径或金额不符，退回","request_cash_statement":"先取表头与期末行"}
        for item in frames:
            base=[item["letter"],item["ballot"] or "未记录",item["exposure"]]
            def attempt(entry):
                stop=entry.get("stopped")
                if not stop:return [0,None,None]
                label={"accept":"采信","return":"退回","request_cash_statement":"索证"}.get(stop.get("observed"),"未取得有效动作")
                return [stop["count"],stop["source"],label]
            for row in item["trace"]:
                trail.append(base+[row["rule"],row["mode"],"、".join(row["fields"]),row["action"],messages[row["action"]]]+attempt(row))
            if item.get("stopped"):
                trail.append(base+[item["stopped"]["rule"],"已暂停",None,None,"未执行"]+attempt(item))
            elif not item["trace"] and item["ballot"]:trail.append(base+["尚未开始复核"])
        if len(frames)>1:summary.append(["取证记录","本页的结论仅对应所选底稿。两份底稿的初判、资料开放方式与动作请见取证过程。"])
        a=w.create_sheet("两版取数");a.append(["版本","范围","货币资金（元）","期末现金及现金等价物（元）","来源页"])
        for k,ann in (("原版",self.old),("更正版",self.new)):
            for scope_name,stmt in ann.statements.items():a.append([k,"合并" if scope_name=="group" else "母公司",stmt.money,stmt.cash,"78、87" if scope_name=="group" else "80、88"])
            for reason,v in ann.items:a.append([k,reason,v,None,"受限资产附注 155–156"])
        d=w.create_sheet("版本差异");d.append(["项目","原版（元）","更正版（元）","差额（元）"])
        for k,x,y in (("货币资金",self.old.statements["group"].money,self.new.statements["group"].money),("期末现金及现金等价物",self.old.statements["group"].cash,self.new.statements["group"].cash),("受限货币资金",self.old.restricted,self.new.restricted)):d.append([k,x,y,y-x])
        c=w.create_sheet("规则核对");c.append(["编号","检查点","复算数","披露对照数","相符","证据位置"])
        for x in self.checks:c.append(list(x.values()))
        lab=w.create_sheet("模拟错误对照")
        lab.append(["抽取层实验","植入错误","原21项未通过","23项未通过","25项未通过","结果"])
        for trial in self.experiments():
            lab.append([trial["name"], trial["mutated"], "、".join(trial["baseline"]), "、".join(trial["previous"]), "、".join(trial["failed"]),
                        "检出" if trial["failed"] else "漏检" if trial["mutated"] else "正常"])
        t=w.create_sheet("待复核");t.append(["事项","下一步"])
        if r["status"]=="退回复核":t.append(["底稿口径错配","用合并现金流量表第86–87页重新取数"])
        t.append(["证据范围","必要时另行函证，并核实资金期后解除限制情况。"])
        s=w.create_sheet("来源");s.append(["文件","披露日","原文地址","SHA-256"])
        for k,v in MANIFEST.items():s.append([LABELS[k],v["date"],v["url"],v["sha256"]])
        t.append(["分类错分","逐笔核实保证金和担保存单，必要时取得银行回函"])
        from triangulate import perturb, sweep
        h=w.create_sheet("表头筛选")
        h.append(["文件","页码","位置","表头依据","保证金（元）","担保存单（元）","使用方式"])
        for row in perturb(self,0,"10000")["rows"]:
            h.append([LABELS[row["doc"]],row["page"],row["title"],row["caption"],*map(D,row["values"]),
                      "核对披露" if row["eligible"] else "排除母公司表段"])
        ex=w.create_sheet("位置穷举")
        ex.append(["模拟从存单转至保证金（元）","更正版156页","更正版32页","公告22页","两处检出","三处检出","差异编号","判定"])
        for amount in ("0.01","-0.01","10000","-10000","187000000","-65964500"):
            for item in sweep(self,amount):
                ex.append([D(amount),*["改变" if n in item["pages"] else "原值" for n in (156,32,22)],
                    item["two"],item["three"],"、".join(item["failed"]),
                    "原始对照" if not item["mask"] else "检出" if item["three"] else "漏检，需外证"])
        flow=w.create_sheet("现金流量复算")
        flow.append(["合并项目","原版（元）","更正版（元）","更正减原版（元）","两版页码"])
        for row in self.flow_bridge()["rows"]:
            flow.append([row["label"],D(row["old"]),D(row["new"]),D(row["change"]),row["page"]])
        flow.append(["核对编号","关系","原版差额（元）","更正版差额（元）","页码"])
        for before,after in zip(*(f["tests"] for f in self.flows)):
            flow.append([before["code"],before["title"],D(before["gap"]) if before["ok"] is not None else "待核实",
                D(after["gap"]) if after["ok"] is not None else "待核实","、".join(map(str,after["pages"]))])
        widths={
            "复核意见":[32,62],"取证过程":[9,13,18,9,23,27,22,18,11,22,16],
            "两版取数":[14,28,22,28,23],"版本差异":[26,24,24,24],
            "规则核对":[11,34,22,22,12,36],"模拟错误对照":[26,12,27,27,27,12],
            "待复核":[22,62],"来源":[18,16,51,41],
            "表头筛选":[17,10,22,34,22,22,22],"位置穷举":[25,15,15,14,14,14,24,20],
            "现金流量复算":[30,35,24,24,17]}
        edge=Side(style="thin",color="000000")
        border=Border(left=edge,right=edge,top=edge,bottom=edge)
        for sheet in w:
            sheet.freeze_panes="B2" if sheet.max_column>4 else "A2"
            sheet.sheet_view.showGridLines=False
            sheet.sheet_properties.pageSetUpPr.fitToPage=True
            sheet.page_setup.paperSize=sheet.PAPERSIZE_A4
            sheet.page_setup.orientation="landscape" if sum(widths[sheet.title])>108 else "portrait"
            sheet.page_setup.fitToWidth=1
            sheet.page_setup.fitToHeight=0 if sheet.max_row>32 else 1
            sheet.page_margins=PageMargins(left=.28,right=.28,top=.55,bottom=.52,header=.22,footer=.21)
            sheet.print_options.horizontalCentered=True
            sheet.print_title_rows="1:1"
            sheet.print_area=sheet.dimensions
            sheet.oddHeader.left.text="阅证　/　观典防务 2022 年度"
            sheet.oddHeader.right.text=sheet.title
            sheet.oddFooter.center.text="第 &P 页"
            if sheet.max_row>4 and sheet.title not in ("复核意见","现金流量复算","取证过程"):
                sheet.auto_filter.ref=sheet.dimensions
            for i,width in enumerate(widths[sheet.title],1):
                sheet.column_dimensions[get_column_letter(i)].width=width
            for n,row in enumerate(sheet,1):
                heading=n==1 or sheet.title=="现金流量复算" and n==9
                lines=1
                for j,cell in enumerate(row):
                    value=cell.value
                    if isinstance(value,str):
                        cell.data_type="s"
                        span=len(value.encode("gb18030",errors="replace"))
                        usable=max(4,widths[sheet.title][j]-(5 if n==1 and sheet.auto_filter.ref else 3))
                        lines=max(lines,(span+usable-1)//usable)
                    number=isinstance(value,(D,float,int)) and not isinstance(value,bool)
                    if isinstance(value,D):cell.number_format='#,##0.00;-#,##0.00;0.00'
                    cell.border=border
                    cell.font=Font(name="黑体" if heading else "宋体",size=11,bold=heading,color="000000")
                    cell.alignment=Alignment(wrap_text=not number,vertical="center",horizontal="center" if heading else "right" if number else "left",indent=0 if heading else 1)
                sheet.row_dimensions[n].height=max(34 if heading else 24,18*lines+9)
        buf=io.BytesIO();w.save(buf);return buf.getvalue()

@lru_cache(maxsize=80)
def image_for(doc_id,n,detail=False):
    needles={21:"截至报告期末主要资产受限情况",22:"定期存单违规担保",41:"母公司财务报表主要项目注释",32:"定期存单违规担保",78:"货币资金",80:"货币资金",86:"合并现金流量表",87:"期末现金及现金等价物",88:"期末现金及现金等价物余额",117:"货币资金",155:"期末现金及现金等价物余额",156:"合计",2:"货币资金",3:"期末现金及现金等价物余额"}
    with PDF_LOCK, pdf.PdfDocument(DOCS[doc_id]) as d:
        pg=d[n-1]; page_text=pg.get_textpage()
        found=page_text.search(needles[n]).get_next()
        # 公告续行位于母公司表头上方；按纵坐标取最高一处。
        if doc_id=="notice" and n==3:
            hits=page_text.search(needles[n]); found=max(iter(hits.get_next,None),key=lambda h:page_text.get_charbox(h[0])[1])
        if not found:raise ValueError("缺少定位锚点")
        _,y,_,top=page_text.get_charbox(found[0]);scale=2
        image=pg.render(scale=scale).to_pil().convert("RGB")
        yp=(pg.get_height()-top)*scale; yb=(pg.get_height()-y)*scale
        if detail:
            draw=ImageDraw.Draw(image,"RGBA");draw.rectangle((100,yp-3,image.width-100,yb+5),fill=(252,186,62,82))
            image=image.crop((66,max(0,int(yp)-125),image.width-66,min(image.height,int(yb)+115)))
        else:image.thumbnail((920,1350))
        out=io.BytesIO();image.save(out,"WEBP",quality=88);return out.getvalue()
