from urllib.parse import urlsplit
import streamlit as st

st.set_page_config(page_title="阅证 · 资金复核工作台", page_icon="📑", layout="wide", initial_sidebar_state="collapsed")
st.html("""<style>
.stApp, .stMain { background: #f8f7f1; }
.stMainBlockContainer { padding:0!important; max-width:none!important; }
.stMain iframe { height:100dvh!important; display:block; border:none; }
.stMain [data-testid="stIFrame"] { height:100dvh!important; }
header[data-testid="stHeader"] { height:0;visibility:hidden; }
</style>""")
# Community Cloud forwards application traffic under /~/+/.
hostname = urlsplit(st.context.url or "").hostname or ""
source = "/~/+/review" if hostname.endswith(".streamlit.app") else "/review"
st.iframe(source, height="stretch", alt="阅证 · 上传年报、核对表头与现金流、导出复核单")
