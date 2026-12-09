"""Flask + Flask-SocketIO entrypoint for AI Guardian."""

from __future__ import annotations

import atexit
import os
import sys
from pathlib import Path

from flask import Flask, jsonify
from flask_cors import CORS
from flask_socketio import SocketIO

# Allow running either via `python -m backend.app` or `python backend/app.py`
ROOT_DIR = Path(__file__).resolve().parent.parent
if str(ROOT_DIR) not in sys.path:
    sys.path.insert(0, str(ROOT_DIR))

from backend.ai_engine import AIEngine
from backend.database import Database
from backend.routes.api import api_bp


socketio = SocketIO(cors_allowed_origins="*", async_mode="threading")


def create_app() -> Flask:
    app = Flask(__name__)
    CORS(app, resources={r"/api/*": {"origins": "*"}})

    db = Database()
    engine = AIEngine(db=db, socketio=socketio)

    app.config["DB"] = db
    app.config["AI_ENGINE"] = engine

    app.register_blueprint(api_bp)
    socketio.init_app(app)

    @app.get("/")
    def root_health():
        return jsonify(
            {
                "service": "AI Guardian Backend",
                "status": "running",
                "api_base": "/api",
            }
        )

    @socketio.on("connect")
    def handle_connect():
        socketio.emit("status_update", engine.get_status())

    def shutdown_cleanup():
        try:
            if engine.is_monitoring():
                engine.stop_monitoring()
        finally:
            engine.camera.release()

    atexit.register(shutdown_cleanup)
    return app


app = create_app()


if __name__ == "__main__":
    port = int(os.environ.get("PORT", "5000"))
    print(f"Starting AI Guardian Backend on http://127.0.0.1:{port}")
    socketio.run(
        app,
        host="0.0.0.0",
        port=port,
        debug=False,
        allow_unsafe_werkzeug=True,
    )
