"""Registros de errores y monitoreo basico de la aplicacion.

- Configura logs en la salida estandar (Render y Docker los muestran en su panel).
- Registra cada peticion con metodo, ruta, codigo y duracion.
- Registra con traza completa cualquier error no controlado.
- Expone /health (la app responde) y /health/db (la base de datos responde)
  para el health check de Render y las pruebas del despliegue.
- Expone /health/detalle con estadisticas y, para Administrador o Empleado,
  las ultimas peticiones y errores (los usa la pagina /estado).

Nota: las estadisticas viven en memoria del proceso; se reinician cuando
Render reinicia o vuelve a publicar la aplicacion.
"""

import logging
import os
import platform
import sys
import threading
import time
import uuid
from collections import deque
from datetime import datetime, timezone

from flask import Blueprint, Flask, g, jsonify, request, session
from sqlalchemy import text
from werkzeug.exceptions import HTTPException

from app.database import db


logger = logging.getLogger("propat")

health_bp = Blueprint("health", __name__)

# Roles que pueden ver peticiones y errores recientes (Administrador, Empleado).
STAFF_ROLES = {1, 2}

STARTED_AT = datetime.now(timezone.utc)
_stats_lock = threading.Lock()
_stats = {"peticiones": 0, "errores_cliente": 0, "errores_servidor": 0}
_recent_requests: deque = deque(maxlen=30)
_recent_errors: deque = deque(maxlen=20)


def _now_iso() -> str:
    return datetime.now(timezone.utc).isoformat(timespec="seconds")


def _record_request(method: str, path: str, status: int, elapsed_ms: float) -> None:
    with _stats_lock:
        _stats["peticiones"] += 1
        if 400 <= status < 500:
            _stats["errores_cliente"] += 1
        elif status >= 500:
            _stats["errores_servidor"] += 1
    _recent_requests.appendleft({
        "fecha": _now_iso(),
        "request_id": g.get("request_id"),
        "metodo": method,
        "ruta": path,
        "codigo": status,
        "ms": elapsed_ms,
    })


def _record_error(error: Exception) -> None:
    _recent_errors.appendleft({
        "fecha": _now_iso(),
        "request_id": g.get("request_id"),
        "metodo": request.method,
        "ruta": request.path,
        "tipo": type(error).__name__,
        "mensaje": str(error)[:300],
    })


def _check_database() -> dict:
    started = time.perf_counter()
    try:
        db.session.execute(text("SELECT 1"))
    except Exception:
        logger.exception("health check de base de datos fallo")
        db.session.rollback()
        return {"status": "error", "latency_ms": None}
    return {"status": "ok", "latency_ms": round((time.perf_counter() - started) * 1000, 1)}


def app_version() -> str:
    """Version desplegada: APP_VERSION o el commit que Render publica."""

    version = os.getenv("APP_VERSION") or os.getenv("RENDER_GIT_COMMIT") or "local"
    return version[:12]


@health_bp.get("/health")
def health():
    """Liveness: confirma que el proceso responde, sin tocar la base de datos."""

    return jsonify({"status": "ok", "version": app_version()}), 200


@health_bp.get("/health/db")
def health_db():
    """Readiness: confirma que la base de datos acepta consultas."""

    result = _check_database()
    if result["status"] != "ok":
        return jsonify({"status": "error", "database": "unreachable", "version": app_version()}), 503

    return jsonify({
        "status": "ok",
        "database": "ok",
        "latency_ms": result["latency_ms"],
        "version": app_version(),
    }), 200


@health_bp.get("/health/detalle")
def health_detail():
    """Resumen para la pagina /estado. Los logs solo se muestran al personal."""

    database = _check_database()
    with _stats_lock:
        stats = dict(_stats)

    user = session.get("user") or {}
    is_staff = user.get("id_rol") in STAFF_ROLES

    body = {
        "status": "ok" if database["status"] == "ok" else "degradado",
        "version": app_version(),
        "iniciada": STARTED_AT.isoformat(timespec="seconds"),
        "activa_segundos": int((datetime.now(timezone.utc) - STARTED_AT).total_seconds()),
        "python": platform.python_version(),
        "base_de_datos": database,
        "estadisticas": stats,
        "es_personal": is_staff,
        "peticiones_recientes": list(_recent_requests) if is_staff else None,
        "errores_recientes": list(_recent_errors) if is_staff else None,
    }
    return jsonify(body), 200


def _configure_logging(app: Flask) -> None:
    level_name = os.getenv("LOG_LEVEL", "INFO").upper()
    level = getattr(logging, level_name, logging.INFO)

    if not logger.handlers:
        handler = logging.StreamHandler(sys.stdout)
        handler.setFormatter(logging.Formatter(
            "%(asctime)s %(levelname)s [%(name)s] %(message)s"
        ))
        logger.addHandler(handler)
    logger.setLevel(level)
    logger.propagate = False
    app.logger.setLevel(level)


def _register_request_logging(app: Flask) -> None:
    @app.before_request
    def _start_timer():
        g.request_started = time.perf_counter()
        g.request_id = request.headers.get("X-Request-ID") or uuid.uuid4().hex[:12]

    @app.after_request
    def _log_request(response):
        response.headers["X-Request-ID"] = g.get("request_id", "")
        # Los archivos estaticos y los health checks solo generarian ruido.
        if request.path.startswith("/static") or request.path.startswith("/health"):
            return response

        started = g.get("request_started")
        elapsed_ms = round((time.perf_counter() - started) * 1000, 1) if started else -1
        _record_request(request.method, request.path, response.status_code, elapsed_ms)
        log = logger.warning if response.status_code >= 400 else logger.info
        log(
            "request_id=%s %s %s -> %s (%sms)",
            g.get("request_id"), request.method, request.path,
            response.status_code, elapsed_ms,
        )
        return response


def _register_error_handlers(app: Flask) -> None:
    @app.errorhandler(Exception)
    def _handle_unexpected_error(error):
        # Los errores HTTP normales (404, 405...) se responden como siempre.
        if isinstance(error, HTTPException):
            return error

        _record_error(error)
        logger.exception(
            "error no controlado request_id=%s %s %s",
            g.get("request_id"), request.method, request.path,
        )
        try:
            db.session.rollback()
        except Exception:
            pass

        body = {"error": "error interno del servidor", "request_id": g.get("request_id")}
        return jsonify(body), 500


def init_monitoring(app: Flask) -> None:
    """Activa logs, manejo de errores y rutas de salud en la aplicacion."""

    _configure_logging(app)
    _register_request_logging(app)
    _register_error_handlers(app)
    app.register_blueprint(health_bp)
    logger.info("aplicacion iniciada version=%s", app_version())
