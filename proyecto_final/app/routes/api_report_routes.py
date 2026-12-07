from flask import request
from app.controllers.sales_report_controller import SalesReportController
from app.controllers.inventory_report_controller import InventoryReportController
from app.routes.api_authz import ROLE_ADMIN, ROLE_EMPLEADO, roles_required


def register_report_routes(bp):

    @bp.get("/reportes/ventas")
    @roles_required(ROLE_ADMIN, ROLE_EMPLEADO)
    def get_sales_report():

        fecha_inicio = request.args.get("fecha_inicio")
        fecha_fin = request.args.get("fecha_fin")

        resultado = SalesReportController.get_sales_report(fecha_inicio, fecha_fin)

        if "error" in resultado:
            return resultado, 400

        return resultado, 200


    @bp.get("/reportes/inventario")
    @roles_required(ROLE_ADMIN, ROLE_EMPLEADO)
    def get_inventory_report():

        nombre = request.args.get("nombre")
        estado = request.args.get("estado")

        resultado = InventoryReportController.get_inventory_report(nombre, estado)

        if "error" in resultado:
            return resultado, 400

        return resultado, 200