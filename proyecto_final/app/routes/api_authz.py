"""Funciones reutilizables de autenticacion y autorizacion.

Estas utilidades se comparten entre modulos de rutas para centralizar la
validacion de sesion, roles y acceso a recursos de clientes y ordenes.
"""

from functools import wraps

from flask import session

from app.controllers.client_controller import ClientController
from app.roles import (  # noqa: F401 - se reexportan para los modulos de rutas
    ROLE_ADMIN,
    ROLE_CLIENTE,
    ROLE_EMPLEADO,
    STAFF_ROLES,
    is_staff_role,
    session_role,
)
from app.views.user_view import error_response


def login_required(fn):
    """Require an authenticated session before entering the route handler."""

    @wraps(fn)
    def wrapper(*args, **kwargs):
        if session.get("user") is None:
            return error_response("sesion no verificada", 401)
        return fn(*args, **kwargs)

    return wrapper


def roles_required(*allowed_roles):
    """Require that the current session user belongs to one of the allowed roles."""

    def decorator(fn):
        @wraps(fn)
        def wrapper(*args, **kwargs):
            user = session.get("user")
            if user is None:
                return error_response("sesion no verificada", 401)
            if session_role(user) not in allowed_roles:
                return error_response("forbidden", 403)
            return fn(*args, **kwargs)

        return wrapper

    return decorator


def current_session_user() -> dict:
    """Return the current session identity or raise if the session is missing."""

    user = session.get("user")
    if user is None:
        raise PermissionError("sesion no verificada")
    return user


def is_staff(user: dict) -> bool:
    """Staff users keep broad operational access to backoffice resources."""

    return is_staff_role(user)


def get_current_client():
    """Resolve the customer record tied to the logged-in client session."""

    user = current_session_user()
    if session_role(user) != ROLE_CLIENTE:
        return None
    client = ClientController.get_client_by_cedula(user.get("cedula_persona") or "")
    if client is None:
        raise PermissionError("forbidden")
    return client


def ensure_client_access(cliente) -> None:
    """Allow staff to inspect any client and customers only their own record."""

    user = current_session_user()
    if is_staff(user):
        return

    current_client = get_current_client()
    if current_client is None or current_client.id_cliente != cliente.id_cliente:
        raise PermissionError("forbidden")


def ensure_order_access(order) -> None:
    """Allow staff to inspect any order and customers only their own orders."""

    user = current_session_user()
    if is_staff(user):
        return

    current_client = get_current_client()
    if current_client is None or current_client.id_cliente != order.id_cliente:
        raise PermissionError("forbidden")
