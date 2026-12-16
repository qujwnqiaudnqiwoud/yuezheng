"""阅证。只登记年报读取、实披金额对照、原文和用户主动发起的服务。"""
import os, hashlib, json
from pathlib import Path
from io import BytesIO
from urllib.parse import urlsplit
from flask import Flask, request, jsonify, send_file, send_from_directory, abort
from audit import ROOT, DOCS, PDF_LOCK, image_for, check_source
import boundary, sample_extract, intake, note_source
from public_records import reconciliation, queue

app=Flask(__name__, static_folder=None)
app.config["MAX_CONTENT_LENGTH"]=16384
from public_data import ensure_documents
from collections import deque
from time import monotonic
from threading import Lock
app.config.update(MAX_FORM_MEMORY_SIZE=300000,MAX_FORM_PARTS=12)
limits={"/api/upload":20,"/api/page":150,"/api/prioritize":30}
events={path:deque() for path in limits}
guard=Lock()

@app.before_request
def public_access():
    if request.method=="POST":
        origin=request.headers.get("Origin","")
        if not origin or urlsplit(origin).netloc!=request.host or urlsplit(origin).scheme not in ("https","http"):
            abort(403)
        if request.path in limits:
            with guard:
                now=monotonic()
                q=events[request.path]
                while q and q[0]<now-60:q.popleft()
                if len(q)>=limits[request.path]:return jsonify(error="访问较多，请稍后再试。"),429
                q.append(now)
    try:ensure_documents(request.path,boundary.SOURCES)
    except (OSError,ValueError,TimeoutError):
        return jsonify(error="公开来源暂时无法下载或原件版本有变化。可直接上传公开年报复核。"),503

def add_evidence(r):
    """上传内容只与同指纹的原件比对。不从文件名推断身份。"""
    fingerprint=r.get("fingerprint")
    info=next((x for x in boundary.SOURCES.values() if x["sha256"]==fingerprint),None)
    if info:
        r["sourceURL"]=info["url"]
        r["disclosed"]=info.get("date","")
    if fingerprint==intake.EXCERPT["full"]["sha256"]:
        r["sourceURL"]=intake.EXCERPT["full"]["url"]
        r["disclosed"]=intake.EXCERPT["full"]["date"]
        r["publicFull"]=True
    if fingerprint==intake.EXCERPT["short"]["sha256"]:
        r["original"]={k:intake.EXCERPT["full"][k] for k in ("url","sha256")}
        r["original"]["pages"]=intake.EXCERPT["pages"]
        try:
            with PDF_LOCK:proof=note_source.read()
            end=r["flow"]["rows"][6]
            if not end or end["unit"]!=proof["unit"] or end["scope"]!="合并" or end["comparison"] is None:
                raise ValueError("期末数口径不同。")
            from decimal import Decimal
            proof["gaps"]=[str(Decimal(c)-Decimal(end[k])) for c,k in zip(proof["computed"],("value","comparison"))]
            r["supplement"]=proof
        except (OSError,ValueError,KeyError,IndexError):
            r["limitations"].append("附注原文未能核准，暂不比较。")
    for k in ("corrected","original"):
        if fingerprint==boundary.SOURCES[k]["sha256"]:
            r["edition"]=k
    r["actions"]=queue(r)

intake.register(app,add_evidence,"peer_analysis.py")
@app.after_request
def headers(r):
    r.headers["Cache-Control"]="no-store"
    r.headers["X-Content-Type-Options"]="nosniff"
    r.headers["Referrer-Policy"]="no-referrer"
    r.headers["Content-Security-Policy"]="default-src 'self'; img-src 'self' blob: data:; style-src 'self' 'unsafe-inline'; script-src 'self'; connect-src 'self' blob:; object-src 'none'; base-uri 'none'"
    r.headers["Permissions-Policy"]="camera=(), microphone=(), geolocation=()"
    return r

@app.get("/review")
def home():return send_from_directory(ROOT/"web","index.html")

@app.get("/<path:name>")
def static_file(name):
    files={p.name for p in (ROOT/"web").iterdir() if p.suffix in {".js",".css",".svg"} and p.is_file() and not p.is_symlink()}
    if name=="assets/paper.webp":return send_from_directory(ROOT/"web","paper.webp")
    if name not in files:abort(404)
    return send_from_directory(ROOT/"web",name)

@app.get("/api/timeline")
def timeline():
    try:return jsonify(boundary.timeline())
    except (OSError, ValueError):return jsonify(error="跨年资料不一致，已停止绘图。请核验原件。"),422

@app.get("/api/reconciliation")
def revision():
    try:return jsonify(reconciliation())
    except (OSError,ValueError,KeyError,IndexError):return jsonify(error="两版年报与公告未能核实，暂不生成版本对照。"),422

@app.get("/reports/sf")
def sf():
    try:return send_file(BytesIO(sample_extract.checked_full()),download_name=intake.EXCERPT["full"]["file"],mimetype="application/pdf")
    except (OSError,ValueError):abort(404)

@app.get("/reports/note")
def sf_note():
    try:return send_file(BytesIO(sample_extract.checked(True)),mimetype="application/pdf",download_name=sample_extract.spec(True)["short"]["file"])
    except (OSError,ValueError):abort(404)

@app.get("/reports/catl")
def catl():
    info=json.loads((ROOT/"data"/"columns4.json").read_text(encoding="utf-8"))["annual"]
    data=(ROOT/"data"/info["file"]).read_bytes()
    if hashlib.sha256(data).hexdigest()!=info["sha256"]:abort(404)
    return send_file(BytesIO(data),mimetype="application/pdf",download_name=info["file"])

@app.get("/series/<doc>/<int:year>/<metric>")
def series(doc,year,metric):
    try:
        point=boundary.series_point(metric,doc,year)
        if point is None:abort(404)
        return send_file(BytesIO(boundary.point_image(metric,doc,year)),mimetype="image/webp")
    except (ValueError, FileNotFoundError):
        return jsonify(error="无法定位指定表行，请查看整页。"),422

@app.get("/documents/<doc>")
@app.get("/evidence/<doc>/<int:p>")
@app.get("/evidence/<doc>/<int:p>/detail")
def evidence(doc,p=None):
    if doc in {"fy24","fy25","sample","sample25"}:
        if p is None:return send_file(BytesIO(boundary.checked(doc)),download_name=boundary.FILES[doc].name,mimetype="application/pdf")
        if p not in {"fy24":{89,98,99,101,126,129},"fy25":{94,103,104,106},"sample":{58,68,69,117},"sample25":{116}}[doc]:
            abort(404)
        detail=request.path.endswith("detail")
        if detail and (doc,p) not in {(k,n) for k,n,*_ in boundary.BLANKS}:abort(404)
        return send_file(BytesIO(boundary.report_image(doc,p,detail)),mimetype="image/webp")
    if doc not in DOCS:abort(404)
    if p is None:return send_file(check_source(doc))
    if p not in ([2,3,21,22,41] if doc=="notice" else [32,78,80,86,87,88,117,155,156]):abort(404)
    return send_file(BytesIO(image_for(doc,p,request.path.endswith("detail"))),mimetype="image/webp")
if __name__=="__main__":
    from waitress import serve
    if os.environ.get("HOST","127.0.0.1") in ("127.0.0.1", "localhost", "::1") and (ROOT/"launch.py").is_file():
        from launch import local_views
        local_views(app)
    serve(app,host=os.environ.get("HOST","127.0.0.1"),port=int(os.environ.get("PORT","8765")))
