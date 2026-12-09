"""Rutas HTML del frontend renderizado por Flask."""

import os

from flask import Blueprint, redirect, render_template, session, url_for

from app.roles import is_staff_role, session_role


frontend_bp = Blueprint("frontend", __name__)


@frontend_bp.app_context_processor
def inject_user_role():
    """Expone el rol (por nombre) a todas las plantillas."""

    user = session.get("user")
    return {"user_role": session_role(user), "is_staff_user": is_staff_role(user)}


def _render_staff_page(template_name, **context):
    user = session.get("user")
    if user is None:
        return redirect(url_for("frontend.login_page"))
    if not is_staff_role(user):
        return render_template("acceso_denegado.html"), 403
    return render_template(template_name, **context)


@frontend_bp.get("/")
def home():
    """Muestra la pagina de inicio publica."""

    return render_template("index.html")


@frontend_bp.get("/login")
def login_page():
    """Muestra la pagina de inicio de sesion."""

    return render_template("login.html")


@frontend_bp.get("/registro")
def register_page():
    """Muestra el formulario de registro publico."""

    return render_template("registro.html")


@frontend_bp.get("/principal")
def principal_page():
    """Muestra el panel principal solo a usuarios autenticados."""

    return _render_staff_page("principal.html")


@frontend_bp.get("/productos")
def products_page():
    """Muestra la pantalla del catalogo de productos."""

    return render_template("productos.html")


@frontend_bp.get("/ordenes")
def orders_page():
    """Muestra la pantalla de gestion de ordenes."""

    return _render_staff_page("ordenes.html")


@frontend_bp.get("/reportes/ventas")
def sales_report_page():
    """Muestra el reporte de ventas solo a usuarios autenticados."""

    return _render_staff_page("reporte_ventas.html")


@frontend_bp.get("/reportes/inventario")
def inventory_report_page():
    """Muestra el reporte de inventario solo a usuarios autenticados."""

    return _render_staff_page("reporte_productos.html")


@frontend_bp.get("/consulta-pedido")
def order_status_page():
    """Muestra la pantalla publica de consulta de pedidos."""

    return render_template("consulta_pedido.html")


@frontend_bp.get("/paypal/retorno")
def paypal_return_page():
    """Pantalla de retorno luego de aprobar un pago en PayPal."""

    # The frontend captures the PayPal token after redirect and shows the result.
    return _render_staff_page("paypal_result.html", flow_state="approved")


@frontend_bp.get("/paypal/cancelado")
def paypal_cancel_page():
    """Pantalla de retorno cuando el usuario cancela el flujo PayPal."""

    return _render_staff_page("paypal_result.html", flow_state="cancelled")


@frontend_bp.get("/logout")
def logout_page():
    """Limpia la sesion y redirige al login."""

    session.clear()
    return redirect(url_for("frontend.login_page"))

@frontend_bp.get("/clientes")
def clients_page():
    """Muestra la pantalla de gestion de clientes."""

    return _render_staff_page("clientes.html")

@frontend_bp.get("/personas")
def personas_page():
    """Muestra la pantalla de gestion de personas."""

    return _render_staff_page("personas.html")


@frontend_bp.get("/estado")
def status_page():
    """Muestra el estado del sistema: app, base de datos, pruebas y versiones."""

    user = session.get("user")
    if user is not None and not is_staff_role(user):
        return render_template("acceso_denegado.html"), 403
    github_repo = os.getenv("GITHUB_REPO", "Brancito10/proyecto_finalImplementacion")
    return render_template("estado.html", github_repo=github_repo)
