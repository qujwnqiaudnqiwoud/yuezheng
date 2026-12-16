"""从五个清单下载九份指定的公开原件，另按第六份清单校验并生成主表和附注节选。仅允许巨潮资讯网的 HTTPS 公告地址。"""
import argparse
import hashlib
import json
import os
from pathlib import Path
import re
import ssl
from tempfile import NamedTemporaryFile
import time
import urllib.error
import urllib.request

DATA=Path(__file__).resolve().parent/'data'
MAX=40*1024*1024
URL=re.compile(r'https://static\.cninfo\.com\.cn/finalpage/\d{4}-\d{2}-\d{2}/[0-9]+\.(?:pdf|PDF)')

def records():
    items=[]
    for name in ['sources','transfer','followup','column','columns4']:
        doc=json.loads((DATA/(name+'.json')).read_text(encoding='utf-8'))
        items.extend([doc] if 'url' in doc else doc.values())
    if len(items)!=9 or len({x['file']for x in items})!=9:
        raise ValueError('需要九份不同的公开文件')
    for r in items:
        f=r['file']
        if Path(f).name!=f or '/' in f or '\\' in f or not re.fullmatch(r'0[1-9]_.+\.pdf',f):
            raise ValueError('请检查本地文件名')
        if not URL.fullmatch(r['url']) or not re.fullmatch(r'[a-f0-9]{64}',r['sha256']):
            raise ValueError('不支持此来源或指纹')
    return sorted(items,key=lambda v:v['file'])

class Direct(urllib.request.HTTPRedirectHandler):
    def redirect_request(self,*args,**kwargs):return None

def get(opener,item):
    req=urllib.request.Request(item['url'],headers={'User-Agent':'YueZheng-public-report-research/1.0','Accept':'application/pdf'})
    with opener.open(req,timeout=35) as conn:
        raw=conn.read(MAX+1)
    if not raw.startswith(b'%PDF-') or len(raw)>MAX or hashlib.sha256(raw).hexdigest()!=item['sha256']:
        raise ValueError('下载文件与原件不符，请核对版本。不会改写清单。')
    return raw

def obtain(items,directory,check=False):
    ctx=ssl.create_default_context()
    if Path('/etc/ssl/cert.pem').is_file():ctx.load_verify_locations('/etc/ssl/cert.pem')
    api=urllib.request.build_opener(Direct(),urllib.request.HTTPSHandler(context=ctx))
    for r in items:
        dest=directory/r['file']
        if dest.is_symlink():raise ValueError('请使用普通文件')
        if dest.exists():
            with dest.open('rb') as h:
                if hashlib.file_digest(h,'sha256').hexdigest()!=r['sha256']:
                    raise ValueError('当前文件指纹不一致，已保留原件。'+r['file'])
            print('文件已核对',r['file'],flush=True)
            continue
        if check:raise FileNotFoundError(r['file']+' 不存在')
        for n in range(3):
            try:
                content=get(api,r)
                break
            except (OSError,urllib.error.URLError,TimeoutError):
                if n==2:raise
                time.sleep(n+1)
        with NamedTemporaryFile(dir=directory,delete=False) as buf:
            partial=Path(buf.name)
            buf.write(content)
        try:
            if dest.exists():raise FileExistsError(dest)
            os.replace(partial,dest)
        finally:partial.unlink(missing_ok=True)
        print('已取得并核对',r['file'],r['sha256'][:12],flush=True)

def main(check=False):
    obtain(records(),DATA,check)
    from sample_extract import prepare,checked,spec
    obtain([spec()["full"]],DATA,check)
    if check:checked();checked(True)
    else:prepare()

if __name__=='__main__':
    arg=argparse.ArgumentParser(description=__doc__)
    arg.add_argument('--check',action='store_true',help='只比对磁盘中的原件，不下载')
    main(arg.parse_args().check)
