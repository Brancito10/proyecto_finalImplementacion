"""Pruebas de las rutas de salud, los registros y el manejo de errores."""

import logging


def test_health_responde_ok(client):
    response = client.get("/health")

    assert response.status_code == 200
    body = response.get_json()
    assert body["status"] == "ok"
    assert "version" in body


def test_health_db_confirma_base_de_datos(client):
    response = client.get("/health/db")

    assert response.status_code == 200
    body = response.get_json()
    assert body["database"] == "ok"
    assert body["latency_ms"] >= 0


def test_health_db_reporta_503_si_la_base_falla(client, monkeypatch):
    from app.database import db

    def failing_execute(*args, **kwargs):
        raise RuntimeError("base de datos caida")

    monkeypatch.setattr(db.session, "execute", failing_execute)

    response = client.get("/health/db")

    assert response.status_code == 503
    assert response.get_json()["database"] == "unreachable"


def test_cada_respuesta_incluye_request_id(client):
    response = client.get("/health", headers={"X-Request-ID": "prueba-123"})

    assert response.headers["X-Request-ID"] == "prueba-123"


def test_peticiones_quedan_registradas(client, caplog):
    logger = logging.getLogger("propat")
    logger.propagate = True
    try:
        with caplog.at_level(logging.INFO, logger="propat"):
            client.get("/api/v1/menu/principal")
    finally:
        logger.propagate = False

    assert any("/api/v1/menu/principal" in record.getMessage() for record in caplog.records)


def test_error_no_controlado_devuelve_500_y_queda_registrado(app, client, caplog):
    @app.get("/prueba-error")
    def ruta_con_error():
        raise ValueError("fallo inesperado")

    logger = logging.getLogger("propat")
    logger.propagate = True
    try:
        with caplog.at_level(logging.ERROR, logger="propat"):
            response = client.get("/prueba-error")
    finally:
        logger.propagate = False

    assert response.status_code == 500
    body = response.get_json()
    assert body["error"] == "error interno del servidor"
    assert body["request_id"]
    assert any("error no controlado" in record.getMessage() for record in caplog.records)


def test_ruta_inexistente_sigue_devolviendo_404(client):
    response = client.get("/no-existe")

    assert response.status_code == 404
