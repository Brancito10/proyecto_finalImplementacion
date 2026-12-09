from decimal import Decimal
import os
import sys
from pathlib import Path

import pytest
from flask import Flask
from werkzeug.security import generate_password_hash

PROJECT_ROOT = Path(__file__).resolve().parents[1]
if str(PROJECT_ROOT) not in sys.path:
    sys.path.insert(0, str(PROJECT_ROOT))

# app.config exige estas variables al importarse. Las pruebas usan SQLite,
# asi que se definen valores ficticios para poder correr sin SQL Server
# (por ejemplo en GitHub Actions). setdefault respeta valores reales si existen.
for _name, _value in {
    "SECRET_KEY": "test-secret-key",
    "MSSQL_HOST": "localhost",
    "MSSQL_PORT": "1433",
    "MSSQL_DB": "test",
    "MSSQL_USER": "test",
    "MSSQL_PASSWORD": "test",
    "MSSQL_DRIVER": "ODBC Driver 18 for SQL Server",
    "TIPO_CAMBIO_USD": "446.40",
}.items():
    os.environ.setdefault(_name, _value)

from app.database import db
from app.models.catalog import Canton, Distrito, Provincia, Role
from app.models.user import Persona, User
from app.routes.api_v1 import api_v1_bp
from app.routes.frontend import frontend_bp
from app.monitoring import init_monitoring


@pytest.fixture()
def app(tmp_path: Path):
    db_path = tmp_path / "test_proyecto_final.db"

    app = Flask(
        __name__,
        template_folder=str(PROJECT_ROOT / "app" / "views" / "templates"),
        static_folder=str(PROJECT_ROOT / "app" / "static"),
    )
    app.config.update(
        TESTING=True,
        SECRET_KEY="test-secret-key",
        TIPO_CAMBIO_USD=Decimal("446.40"),
        SQLALCHEMY_DATABASE_URI=f"sqlite:///{db_path.as_posix()}",
        SQLALCHEMY_TRACK_MODIFICATIONS=False,
    )

    db.init_app(app)
    init_monitoring(app)
    app.register_blueprint(api_v1_bp)
    # Los pagos PayPal construyen return_url/cancel_url con rutas del frontend.
    app.register_blueprint(frontend_bp)

    with app.app_context():
        db.create_all()

        db.session.add_all(
            [
                # Ids distintos de 1/2/3 a proposito: en Azure los IDENTITY pueden
                # quedar con otros valores y la autorizacion debe usar el nombre.
                Role(id_rol=11, nombre_rol="Administrador"),
                Role(id_rol=12, nombre_rol="Empleado"),
                Role(id_rol=13, nombre_rol="Cliente"),
                Provincia(id_provincia=1, nombre="San Jose"),
                Canton(id_canton=101, id_provincia=1, nombre="Central"),
                Distrito(id_distrito=10101, id_canton=101, nombre="Catedral"),
                Persona(
                    cedula="101010101",
                    nombre="Admin",
                    apellido="Equipo5",
                    email="admin@test.local",
                    telefono="88880000",
                    id_distrito=10101,
                ),
                User(
                    cedula_persona="101010101",
                    username="admin",
                    password_hash=generate_password_hash("admin123"),
                    id_rol=11,
                    activo=True,
                ),
            ]
        )
        db.session.commit()

    yield app

    with app.app_context():
        db.session.remove()
        db.drop_all()


@pytest.fixture()
def client(app):
    return app.test_client()
