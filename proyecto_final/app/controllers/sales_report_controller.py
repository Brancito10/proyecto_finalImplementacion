from datetime import datetime
from app.models.order import Payment
from decimal import Decimal


class SalesReportController:

    @staticmethod
    def get_sales_report(fecha_inicio=None, fecha_fin=None):

        # Validar el formato de las fechas
        try:
            if fecha_inicio:
                inicio = datetime.strptime(fecha_inicio, "%Y-%m-%d")

            if fecha_fin:
                fin = datetime.strptime(fecha_fin, "%Y-%m-%d")

        except ValueError:
            return {"error": "El formato de las fechas debe ser YYYY-MM-DD"}

        # Validar el rango de fechas
        if fecha_inicio and fecha_fin:
            if inicio > fin:
                return {"error": "La fecha inicial no puede ser mayor a la fecha final"}

        # Obtener todos los pagos
        pagos = Payment.query.all()

        total_ventas = Decimal("0.00")
        cantidad_ventas = 0
        unidades_vendidas = 0
        ordenes_contadas = []

        # Recorrer cada pago
        for pago in pagos:

            # Verificar que el pago esté confirmado
            if pago.estado != "Aprobado" and pago.estado != "Completado":
                continue

            # Verificar que exista una fecha de confirmacion
            if pago.fecha_confirmacion is None:
                continue

            # Verificar la fecha inicial
            if fecha_inicio:
                if pago.fecha_confirmacion.date() < inicio.date():
                    continue

            # Verificar la fecha final
            if fecha_fin:
                if pago.fecha_confirmacion.date() > fin.date():
                    continue

            # Evitar contar la misma orden dos veces
            if pago.id_orden in ordenes_contadas:
                continue

            # Contar una venta
            cantidad_ventas += 1

            # Calcular las unidades vendidas y el total de ventas
            for detalle in pago.orden.detalles:
                unidades_vendidas += detalle.cantidad
                total_ventas += detalle.precio_venta * detalle.cantidad

            # Guardar la orden que ya contamos
            ordenes_contadas.append(pago.id_orden)

        return {
            "cantidad_ventas": cantidad_ventas,
            "total_ventas": float(round(total_ventas, 2)),
            "unidades_vendidas": unidades_vendidas,
            "moneda": "CRC"
        }