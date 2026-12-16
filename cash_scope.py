"""贵州茅台 2024 年度。只对清单中原件比较两种列报口径，不据差额推定受限余额。"""
from pathlib import Path
from decimal import Decimal as D
import re
import json

SAMPLE=json.loads((Path(__file__).parent/'data'/'transfer.json').read_text(encoding='utf-8'))["sha256"]
_MONEY=r"([0-9]{1,3}(?:,[0-9]{3})*\.\d{2})"

def one(raw,title):
    found=re.findall(re.escape(title)+_MONEY,raw)
    if len(found)!=1:raise ValueError("未能唯一定位附注中的"+title)
    return D(found[0].replace(",",""))

def diagnose(fingerprint,doc,items):
    if fingerprint!=SAMPLE:return None
    def read(n):
        p=doc[n-1];layer=p.get_textpage()
        try:
            s=re.sub(r"\s+","",layer.get_text_bounded())
            if "贵州茅台酒股份有限公司2024年年度报告"not in s or "单位：元币种：人民币"not in s:
                raise ValueError("无法确定附注年度或单位。")
            return s
        finally:layer.close();p.close()
    def amount(label,n):
        rows=[x for x in items if x["label"]==label and x["scope"]=="合并"]
        if len(rows)!=1 or rows[0]["unit"]!="元" or rows[0]["page"]!=n:
            raise ValueError("合并口径有歧义。")
        return D(rows[0]["value"])
    money=amount("货币资金",58)
    end=amount("期末现金及现金等价物余额",68)
    p86,p103,p117=map(read,[86,103,117])
    if "七、合并财务报表项目注释1、货币资金"not in p86 or "24、所有权或使用权受限资产"not in p103:
        raise ValueError("没有找到合并附注表头。")
    a,b=p86.split("2、拆出资金",1)
    payable=p117.split("(4).现金和现金等价物的构成",1)
    if len(payable)!=2:raise ValueError("未找到现金构成表。")
    cash_part=payable[1].split("(5).",1)[0]
    restrictions=p103.split("24、所有权或使用权受限资产",1)[1].split("25、应付账款",1)[0]
    cash=one(cash_part,"一、现金")
    peers=one(cash_part,"存放同业款项")
    equiv=one(cash_part,"二、现金等价物")
    reserve=one(a,"存放中央银行法定存款准备金")
    fixed=one(b,"不能随时支取的同业存款")
    restricted=one(restrictions,"合计")
    if not (one(a,"合计")==money and
            one(cash_part,"三、期末现金及现金等价物余额")==cash+equiv==end and
            one(cash_part,"买入返售金融资产")==equiv and
            reserve==one(restrictions,"货币资金")==one(p117,"法定存款准备金") and
            fixed==one(restrictions,"拆出资金") and restricted==fixed+reserve):
        raise ValueError("附注分项与主表不符，暂停专用比较。")
    return dict(unit="元",pages=[58,68,86,103,117],money=str(money),end=str(end),cash=str(cash),
                peers=str(peers),equiv=str(equiv),reserve=str(reserve),fixed=str(fixed),restricted=str(restricted),
                endLessMoney=str(end-money))
