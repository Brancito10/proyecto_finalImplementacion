from app.models.product import Product
from app.models.order import Payment
from decimal import Decimal


class InventoryReportController:

    @staticmethod
    def get_inventory_report(nombre=None, estado_filtro=None):

        if estado_filtro:
            if estado_filtro not in ["Disponible", "Stock bajo", "Agotado"]:
                return {"error": "Estado de inventario no valido"}

        productos = Product.query.filter_by(activo=True).all()
        pagos = Payment.query.all()

        cantidad_productos = 0
        total_unidades = 0
        productos_agotados = 0
        productos_stock_bajo = 0
        productos_disponibles = 0
        valor_inventario = Decimal("0.00")

        detalle_productos = []
        ordenes_pagadas = []

        for pago in pagos:
            if pago.estado == "Aprobado" or pago.estado == "Completado":
                ordenes_pagadas.append(pago.id_orden)

        for producto in productos:

            cantidad_productos += 1
            total_unidades += producto.stock
            valor_inventario += producto.stock * producto.precio_actual

            if producto.stock == 0:
                productos_agotados += 1
                estado = "Agotado"

            elif producto.stock <= 5:
                productos_stock_bajo += 1
                estado = "Stock bajo"

            else:
                productos_disponibles += 1
                estado = "Disponible"

            unidades_vendidas = 0

            for detalle in producto.detalles:
                if detalle.id_orden in ordenes_pagadas:
                    unidades_vendidas += detalle.cantidad

              # Filtrar por nombre
            if nombre:
                if nombre.lower() not in producto.nombre.lower():
                    continue

            # Filtrar por estado
            if estado_filtro:
                if estado != estado_filtro:
                    continue

            detalle_productos.append({
                "id_producto": producto.id_producto,
                "nombre": producto.nombre,
                "stock": producto.stock,
                "precio_actual": float(producto.precio_actual),
                "unidades_vendidas": unidades_vendidas,
                "estado": estado
            })

        return {
            "cantidad_productos": cantidad_productos,
            "total_unidades": total_unidades,
            "productos_agotados": productos_agotados,
            "productos_stock_bajo": productos_stock_bajo,
            "productos_disponibles": productos_disponibles,
            "valor_inventario": float(round(valor_inventario, 2)),
            "productos": detalle_productos
        }