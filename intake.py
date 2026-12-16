"""用户端和独立复测工具共用的读取、定位及任务排序接口。"""
from flask import Response,request,jsonify,abort
from pathlib import Path
from urllib.parse import urlsplit
import threading
from audit import ROOT
from models import prioritize
from sample_extract import spec
EXCERPT=spec()

def register(app, enrich, worker_file="uploads.py"):
    """解析结束后只附加当前入口需要的原文信息。"""
    @app.before_request
    def upload_size():
        if request.path in ("/api/upload","/api/page"):
            request.max_content_length = 41 * 1024 * 1024

    @app.errorhandler(413)
    def too_large(_):
        return jsonify(error="文件过大，单份 PDF 上限 40 MB。"), 413

    upload_slots = threading.BoundedSemaphore(2)

    def stream_report(data, filename):
        import json, subprocess, sys
        from tempfile import TemporaryFile

        def events():
            if not upload_slots.acquire(blocking=False):
                yield json.dumps({"error":"正在处理其他年报，请稍后重试。"}) + "\n"
                return
            try:
                yield '{"stage":"open"}\n'
                with TemporaryFile() as source:
                    source.write(data)
                    source.seek(0)
                    with subprocess.Popen([sys.executable, str(ROOT/worker_file), "--progress"],
                                          stdin=source, stdout=subprocess.PIPE) as worker:
                        timeout = threading.Timer(50, worker.kill)
                        timeout.start()
                        try:
                            for line in worker.stdout:
                                event = json.loads(line)
                                if "result" in event:
                                    event["result"]["name"] = filename
                                    if event["result"].get("fingerprint")==EXCERPT["short"]["sha256"]:
                                        event["result"]["original"]={"pages":EXCERPT["pages"],"url":EXCERPT["full"]["url"],"sha256":EXCERPT["full"]["sha256"]}
                                        event["result"]["limitations"].append("此为顺丰控股2024年年报中独立提取的两页，节选第 1、2 页分别对应全文的 PDF 第 133、134 页。")
                                    enrich(event["result"])
                                yield json.dumps(event) + "\n"
                                if "result" in event or "error" in event:
                                    return
                            yield json.dumps({"error":"解析中断或超时，请重新上传财务报表分册。"}) + "\n"
                        finally:
                            timeout.cancel()
                            if worker.poll() is None:
                                worker.kill()
            finally:
                upload_slots.release()
        return Response(events(), mimetype="application/x-ndjson", headers={"X-Accel-Buffering":"no"})

    @app.post("/api/page")
    @app.post("/api/upload")
    def upload():
        import json, subprocess, sys
        origin=request.headers.get("Origin")
        if origin and urlsplit(origin).netloc!=request.host:abort(403)
        f=request.files.get("file")
        filename=Path(f.filename).name[:200] if f and f.filename else EXCERPT["full"]["file"]
        if not f and ((request.path=="/api/page" and request.form.get("publicDigest")==EXCERPT["full"]["sha256"]) or
                      (request.path=="/api/upload" and request.form.get("publicId")=="sf")):
            # 仅允许已登记的公开原件，用户自己的 PDF 永不按文件名查找或缓存。
            from sample_extract import checked_full
            from public_data import ensure
            try:
                ensure(EXCERPT["full"]["file"])
                data=checked_full()
            except (OSError,ValueError):return jsonify(error="暂时无法从巨潮资讯网取得对应版本，请重试或直接上传顺丰控股 2024 年报全文。"),422
        else:
            if not f or not f.filename:return jsonify(error="请选择一份年报 PDF。"),400
            data=f.read(40*1024*1024+1)
        if len(data)>40*1024*1024:return too_large(None)
        if b"%PDF-" not in data[:1024]:return jsonify(error="文件内容不是 PDF。"),400
        if request.path=="/api/page":
            import re
            number=request.form.get("page","")
            value=request.form.get("value","")
            excerpt=request.form.get("excerpt","")
            heading=request.form.get("heading","")
            side=request.form.get("side","value")
            if side not in ("value","comparison") or (side=="comparison" and (heading or not value or not excerpt)):
                return jsonify(error="请从同一条双期原行选取金额列。"),400
            if heading and (value or excerpt or not re.fullmatch(r"(?:合并|母公司|公司)(?:利润表|损益表|资产负债表|财务状况表|现金流量表|所有者权益变动表)",heading)):
                return jsonify(error="无法确认所选表头。"),400
            if len(excerpt)>230 or "\0" in excerpt:
                return jsonify(error="请使用当前提取行定位金额。"),400
            if not re.fullmatch(r"[1-9][0-9]{0,2}",number) or int(number)>900:
                return jsonify(error="请输入 1 至 900 的页码。"),400
            if value and not re.fullmatch(r"-?\d{1,24}(?:\.\d{1,8})?",value):
                return jsonify(error="金额格式无法定位。"),400
            if not upload_slots.acquire(timeout=2.5):return jsonify(error="其他原件正在读取，请稍后重试。"),429
            try:
                query=json.dumps([int(number),value,excerpt,heading,side]).encode("ascii")
                proc=subprocess.run([sys.executable,str(ROOT/"uploads.py"),"--preview"],
                                    input=query+b"\n"+data,capture_output=True,timeout=12)
                if proc.returncode:return jsonify(error="原页无法预览，请在新窗口打开 PDF。"),422
                mark,content=proc.stdout.split(b"\n",1)
                # Some hosting proxies remove custom headers. Keep the page and its
                # normalized box together for clients requesting the binary envelope.
                if request.form.get("previewFormat")=="box-webp-v1":
                    return Response(proc.stdout,mimetype="application/octet-stream")
                return Response(content,mimetype="image/webp",headers={"X-Amount-Box":mark.decode("ascii")})
            except subprocess.TimeoutExpired:
                return jsonify(error="原页读取超时，请在新窗口打开 PDF。"),422
            finally:
                upload_slots.release()
        if request.headers.get("Accept") == "application/x-ndjson":
            return stream_report(data, filename)
        if not upload_slots.acquire(blocking=False):return jsonify(error="正在处理其他年报，请稍后重试。"),429
        try:
            try:
                proc=subprocess.run([sys.executable,str(ROOT/worker_file)],input=data,capture_output=True,timeout=50)
                if proc.returncode:return jsonify(error="解析未完成，请检查文件是否损坏或尝试财务报表分册。"),422
                result=json.loads(proc.stdout)
            except subprocess.TimeoutExpired:return jsonify(error="解析超时，请上传财务报表所在的 PDF 分册。"),422
            if "error" in result:return jsonify(result),422
            enrich(result)
            return jsonify(result | {"name": filename})
        finally:upload_slots.release()

    @app.post("/api/prioritize")
    def prioritize_upload():
        origin=request.headers.get("Origin")
        if origin and urlsplit(origin).netloc!=request.host:abort(403)
        data=request.get_json()
        if not isinstance(data,dict):abort(400)
        try:return jsonify(prioritize(data))
        except (RuntimeError,ValueError) as e:return jsonify(error=str(e)),422

