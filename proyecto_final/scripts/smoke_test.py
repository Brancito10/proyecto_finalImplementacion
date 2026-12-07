"""Prueba de humo del despliegue publicado.

Revisa que la aplicacion publicada responda en sus paginas principales y en
las rutas de salud. No necesita dependencias externas (solo la libreria
estandar), asi que corre igual en GitHub Actions que en una computadora.

Uso:
    python scripts/smoke_test.py https://proyecto-finalimplementacion.onrender.com
    python scripts/smoke_test.py URL --expect-version 667eb5138b24

Codigo de salida 0 = todo bien, 1 = el despliegue tiene fallas.
"""

import argparse
import json
import sys
import time
import urllib.error
import urllib.request


# Render (plan gratuito) apaga la app sin uso; despertar puede tardar ~1 minuto.
WAKE_UP_ATTEMPTS = 8
WAKE_UP_WAIT_SECONDS = 15
# Azure SQL serverless se pausa sin uso; la primera consulta falla mientras
# la base se reanuda (puede tardar hasta ~1 minuto).
DB_WAKE_UP_ATTEMPTS = 6
DB_WAKE_UP_WAIT_SECONDS = 15
REQUEST_TIMEOUT_SECONDS = 60

PAGES = ["/", "/login", "/registro", "/productos", "/consulta-pedido"]


def fetch(url: str) -> tuple[int, str]:
    request = urllib.request.Request(url, headers={"User-Agent": "smoke-test"})
    try:
        with urllib.request.urlopen(request, timeout=REQUEST_TIMEOUT_SECONDS) as response:
            return response.status, response.read().decode("utf-8", errors="replace")
    except urllib.error.HTTPError as error:
        return error.code, error.read().decode("utf-8", errors="replace")
    except (urllib.error.URLError, TimeoutError, ConnectionError) as error:
        return 0, str(error)


def wait_until_awake(base_url: str) -> bool:
    for attempt in range(1, WAKE_UP_ATTEMPTS + 1):
        status, _ = fetch(base_url + "/")
        if status == 200:
            return True
        print(f"  intento {attempt}/{WAKE_UP_ATTEMPTS}: respondio {status or 'sin conexion'}, esperando...")
        time.sleep(WAKE_UP_WAIT_SECONDS)
    return False


def main() -> int:
    parser = argparse.ArgumentParser(description="Prueba de humo del despliegue")
    parser.add_argument("base_url", help="URL publica de la aplicacion")
    parser.add_argument(
        "--expect-version",
        help="Commit o version que deberia estar publicada (se compara el inicio)",
    )
    parser.add_argument(
        "--require-health",
        action="store_true",
        help="Falla si /health no existe (por defecto solo advierte)",
    )
    args = parser.parse_args()
    base_url = args.base_url.rstrip("/")
    failures: list[str] = []
    warnings: list[str] = []

    print(f"Probando {base_url}")
    if not wait_until_awake(base_url):
        print("FALLA: la aplicacion no respondio en la pagina de inicio")
        return 1

    for path in PAGES:
        status, _ = fetch(base_url + path)
        mark = "OK " if status == 200 else "FALLA"
        print(f"  [{mark}] {path} -> {status}")
        if status != 200:
            failures.append(f"{path} respondio {status}")

    status, body = fetch(base_url + "/health")
    if status == 404 and not args.require_health:
        warnings.append("/health no existe: la version publicada aun no incluye el monitoreo")
        print("  [AVISO] /health -> 404")
    elif status != 200:
        failures.append(f"/health respondio {status}")
        print(f"  [FALLA] /health -> {status}")
    else:
        version = json.loads(body).get("version", "")
        print(f"  [OK ] /health -> 200 (version {version})")
        if args.expect_version and not (
            version.startswith(args.expect_version) or args.expect_version.startswith(version)
        ):
            failures.append(f"version publicada {version}, se esperaba {args.expect_version}")

        for attempt in range(1, DB_WAKE_UP_ATTEMPTS + 1):
            status, body = fetch(base_url + "/health/db")
            if status == 200 or attempt == DB_WAKE_UP_ATTEMPTS:
                break
            print(f"  base de datos intento {attempt}/{DB_WAKE_UP_ATTEMPTS}: respondio {status or 'sin conexion'}, esperando a que despierte...")
            time.sleep(DB_WAKE_UP_WAIT_SECONDS)
        if status == 200:
            latency = json.loads(body).get("latency_ms")
            print(f"  [OK ] /health/db -> 200 ({latency} ms)")
        else:
            failures.append(f"/health/db respondio {status}: la base de datos no responde")
            print(f"  [FALLA] /health/db -> {status}")

    for warning in warnings:
        print(f"AVISO: {warning}")
    if failures:
        print("RESULTADO: el despliegue tiene fallas")
        for failure in failures:
            print(f"  - {failure}")
        return 1

    print("RESULTADO: despliegue correcto")
    return 0


if __name__ == "__main__":
    sys.exit(main())
