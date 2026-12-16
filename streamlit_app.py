"""Streamlit Community Cloud entry. Keep the UI and PDF API on one origin."""
import streamlit as st
from a2wsgi import WSGIMiddleware
from starlette.routing import Route
from server import app as workspace

handler = WSGIMiddleware(workspace, workers=5)
paths = ("/review", "/api/{path:path}", "/reports/{path:path}",
         "/documents/{path:path}", "/evidence/{path:path}", "/series/{path:path}",
         "/assets/paper.webp", "/{name}.js", "/{name}.svg", "/{name}.css")
app = st.App("workspace.py", routes=[
    Route(path, handler, methods=["GET", "POST"] if path.startswith("/api/") else ["GET"])
    for path in paths
])

