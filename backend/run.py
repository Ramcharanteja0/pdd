"""Development entry point for the CrowdIQ Python backend.

Usage:
    python run.py
    # or
    uvicorn app.main:socketio_app --port 4000
"""
from __future__ import annotations

import uvicorn

from app.config import settings

if __name__ == "__main__":
    uvicorn.run(
        "app.main:socketio_app",
        host="0.0.0.0",
        port=settings.port,
        reload=False,
    )