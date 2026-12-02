from functools import wraps
from threading import RLock, local
from app.database import db

# Bloqueo compartido por las operaciones de ordenes y pagos.
_bloqueo = RLock()
_contexto = local()


def operacion_protegida(funcion):
    @wraps(funcion)
    def ejecutar(*args, **kwargs):
        with _bloqueo:
            externa = not getattr(_contexto, "activa", False)
            if externa:
                _contexto.activa = True
            try:
                if externa:
                    # Descartar lecturas anteriores al bloqueo.
                    db.session.expire_all()
                return funcion(*args, **kwargs)
            except Exception:
                if externa:
                    db.session.rollback()
                raise
            finally:
                if externa:
                    _contexto.activa = False
    return ejecutar
