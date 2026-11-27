# -*- coding: utf-8 -*-
"""
Entrypoint — launch with:
    uvicorn main:app --reload --host 0.0.0.0 --port 8000

This file simply imports the FastAPI app from api/server.py so that
you can launch from the project root without `api.` prefix.
"""
import sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent
sys.path.insert(0, str(ROOT))

# Import the app object from api/server.py
from api.server import app  # noqa: F401

if __name__ == "__main__":
    import uvicorn
    uvicorn.run("main:app", host="0.0.0.0", port=8000, reload=True)