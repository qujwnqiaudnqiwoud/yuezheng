"""Fetch only known, fingerprinted filings. No client-supplied URLs or paths."""
from functools import lru_cache
from threading import Lock
import json
from fetch_data import obtain, records, DATA
from sample_extract import spec

FILES = {item["file"]:item for item in records()+[spec()["full"]]}
LOCKS = {name:Lock() for name in FILES}
CATL = json.loads((DATA/"columns4.json").read_text(encoding="utf-8"))["annual"]
@lru_cache(maxsize=10)
def ensure(name):
    item=FILES[name]
    with LOCKS[name]:
        obtain([item],DATA)

def ensure_documents(path,sources):
    docs=[]
    if path == "/reports/sf":
        docs=[spec()["full"]]
    elif path == "/reports/catl":
        docs=[CATL]
    elif path == "/api/timeline" or path.startswith("/series/"):
        docs=[sources[k] for k in ("original","corrected","fy24","fy25")]
    elif path == "/api/reconciliation":
        docs=[sources[k] for k in ("original","corrected","notice")]
    elif path.startswith(("/documents/","/evidence/")):
        key=path.split("/")[2]
        if key in sources:docs=[sources[key]]
    for item in docs:ensure(item["file"])

