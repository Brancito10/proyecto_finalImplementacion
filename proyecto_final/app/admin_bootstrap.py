"""Crea o restablece un administrador desde variables de entorno.

Sirve para recuperar el acceso cuando nadie conoce la contrasena del admin y
no hay acceso directo a la base (por ejemplo, Azure SQL detras de Render).

Uso: definir ADMIN_RESET_USERNAME y ADMIN_RESET_PASSWORD en Render, desplegar,
iniciar sesion y luego BORRAR esas variables. Mientras existan, cada arranque
vuelve a poner esa contrasena.
"""

import logging
import os

from sqlalchemy import func

from app.database import db
from app.models.user import Persona, User
from app.roles import ROLE_ADMIN, role_id_by_name


logger = logging.getLogger("propat")

DEFAULT_CEDULA = "999999999"


def ensure_admin_from_env(app) -> None:
    """Si las variables ADMIN_RESET_* existen, deja ese usuario como admin activo."""

    username = (os.getenv("ADMIN_RESET_USERNAME") or "").strip()
    password = os.getenv("ADMIN_RESET_PASSWORD") or ""
    if not username or not password:
        return

    with app.app_context():
        try:
            action = _upsert_admin(username, password)
            db.session.commit()
            logger.warning(
                "Administrador '%s' %s desde ADMIN_RESET_*. Borre esas variables "
                "de entorno despues de iniciar sesion.",
                username,
                action,
            )
        except Exception:
            db.session.rollback()
            # Nunca impedir que la app arranque por esto.
            logger.exception("No se pudo crear/restablecer el administrador '%s'", username)


def _upsert_admin(username: str, password: str) -> str:
    admin_role_id = role_id_by_name(ROLE_ADMIN)

    user = User.query.filter(func.lower(User.username) == username.lower()).first()
    action = "restablecido"
    if user is None:
        cedula = (os.getenv("ADMIN_RESET_CEDULA") or DEFAULT_CEDULA).strip()
        if User.query.filter_by(cedula_persona=cedula).first() is not None:
            raise ValueError(
                f"la cedula {cedula} ya tiene otro usuario; defina ADMIN_RESET_CEDULA"
            )
        if db.session.get(Persona, cedula) is None:
            db.session.add(
                Persona(
                    cedula=cedula,
                    nombre="Administrador",
                    apellido="Sistema",
                    email=f"admin.{cedula}@propat.local",
                )
            )
            db.session.flush()
        user = User(cedula_persona=cedula, username=username)
        db.session.add(user)
        action = "creado"

    user.set_password(password)
    user.id_rol = admin_role_id
    user.activo = True
    return action
