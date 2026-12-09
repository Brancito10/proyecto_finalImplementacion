"""Roles del sistema identificados por nombre.

Los ids de la tabla ``rol`` son IDENTITY y pueden variar entre bases (por
ejemplo, Azure SQL frente a la base local), asi que la autorizacion compara el
``nombre_rol`` y nunca un id fijo.
"""

from app.database import db
from app.models.catalog import Role


ROLE_ADMIN = "Administrador"
ROLE_EMPLEADO = "Empleado"
ROLE_CLIENTE = "Cliente"
STAFF_ROLES = frozenset({ROLE_ADMIN, ROLE_EMPLEADO})


def session_role(user: dict | None) -> str | None:
    """Devuelve el nombre del rol del usuario en sesion.

    Las sesiones nuevas guardan ``rol``; las creadas antes de este cambio solo
    tienen ``id_rol``, asi que en ese caso se busca el nombre en la base.
    """

    if not user:
        return None
    if user.get("rol"):
        return user["rol"]
    id_rol = user.get("id_rol")
    if id_rol is None:
        return None
    role = db.session.get(Role, id_rol)
    return role.nombre_rol if role else None


def is_staff_role(user: dict | None) -> bool:
    """Indica si el usuario en sesion es Administrador o Empleado."""

    return session_role(user) in STAFF_ROLES


def role_id_by_name(nombre_rol: str) -> int:
    """Busca el id real de un rol por su nombre en la base actual."""

    role = Role.query.filter_by(nombre_rol=nombre_rol).first()
    if role is None:
        raise LookupError(f"No existe el rol '{nombre_rol}' en la base de datos")
    return role.id_rol
