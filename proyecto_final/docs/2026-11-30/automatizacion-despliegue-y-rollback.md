# Automatizacion, despliegue y rollback

Guia de la parte de automatizacion, configuracion y mantenimiento tecnico.

## 1. Pruebas automaticas (GitHub Actions)

Archivo: `.github/workflows/pruebas.yml`

- Se ejecuta solo en cada push a `main` o `azure-connection` y en cada pull request.
- Instala Python 3.11 y las dependencias, verifica la sintaxis y corre `pytest`.
- Las pruebas usan SQLite temporal: no necesitan SQL Server ni credenciales.
- El resultado se ve en la pestana **Actions** del repositorio (verde = todo bien).

Correr las pruebas en una computadora, desde la carpeta `proyecto_final`:

```powershell
python -m pytest -v
```

### Publicacion continua en Render

Cuando se sube un cambio a `main` y las pruebas pasan, el mismo flujo `Pruebas` le pide a Render
publicar ese commit (por medio de su API) y despues corre la prueba de despliegue para confirmar
que la version publicada es la nueva y que funciona. Si las pruebas fallan, no se publica nada.

- No depende del Auto-Deploy de Render.
- Usa los mismos secretos que el rollback (`RENDER_API_KEY` y `RENDER_SERVICE_ID`). Sin ellos,
  el paso se salta con una advertencia y no falla.
- Si Render no logra publicar, la version anterior sigue en linea y el flujo queda en rojo.

## 2. Registros de errores y monitoreo

Archivo: `app/monitoring.py`

| Elemento | Que hace |
|---|---|
| Registro de peticiones | Cada peticion queda en el log: metodo, ruta, codigo y duracion |
| Registro de errores | Todo error no controlado se guarda con su traza completa y el usuario recibe un `request_id` |
| `GET /health` | Confirma que la app responde y muestra la version publicada |
| `GET /health/db` | Confirma que la base de datos responde y cuanto tarda (503 si no responde) |

- **Pagina `/estado`** (enlace "Estado del sistema" al pie de todas las paginas): muestra en un solo lugar
  si la app y la base de datos responden, la version publicada, las ultimas ejecuciones de GitHub Actions
  y las versiones. Las ultimas peticiones y errores solo los ve el personal (Administrador o Empleado).
- Los logs se ven en Render: servicio > **Logs**. Para encontrar un error que reporto un usuario, buscar su `request_id`.
- El nivel de detalle se controla con la variable `LOG_LEVEL` (`INFO` por defecto, `DEBUG` para mas detalle).
- Recomendado en Render: Settings > **Health Check Path** = `/health`. Asi Render no pone en linea una version que no arranca.

## 3. Pruebas del despliegue

Archivos: `scripts/smoke_test.py` y `.github/workflows/despliegue.yml`

La prueba de humo revisa la aplicacion publicada: paginas principales, `/health` y `/health/db`.
Espera hasta ~2 minutos a que Render despierte la app (plan gratuito).

- Corre sola cada 6 horas y se puede lanzar a mano: Actions > **Verificar despliegue** > Run workflow.
- Desde una computadora:

```powershell
python scripts/smoke_test.py https://proyecto-finalimplementacion.onrender.com
```

- La URL se puede cambiar con la variable de repositorio `APP_URL`
  (Settings > Secrets and variables > Actions > Variables).

## 4. Flujo de liberacion de versiones

Archivo: `.github/workflows/version.yml`

Las versiones siguen el formato `vMAYOR.MENOR.PARCHE`:

- **PARCHE** (`v1.0.1`): correcciones de errores.
- **MENOR** (`v1.1.0`): funcionalidad nueva compatible.
- **MAYOR** (`v2.0.0`): cambios grandes o incompatibles.

Pasos para publicar una version:

1. Confirmar que las pruebas de `main` estan en verde en Actions.
2. Crear y subir la etiqueta:

```powershell
git checkout main
git pull
git tag v1.1.0
git push origin v1.1.0
```

3. GitHub Actions corre las pruebas y, si pasan, crea el **Release** con la lista de cambios.
   Si las pruebas fallan, no se crea el Release.

Tambien se puede crear la version desde la web: pestana **Releases** > Draft a new release >
escribir la etiqueta nueva (ej. `v1.1.0`) > Publish release.

## 5. Rollback ante fallos

Cuando una version publicada falla (la prueba de despliegue sale en rojo, `/health` no responde
o los usuarios reportan errores), hay tres formas de volver atras, de la mas rapida a la mas permanente.

### Opcion A: desde Render (la mas rapida, 1 minuto)

1. Entrar al servicio en Render > **Events**.
2. Buscar el ultimo despliegue que funcionaba.
3. Clic en **Rollback** junto a ese despliegue.

### Opcion B: desde GitHub Actions (volver a una version etiquetada)

1. Actions > **Rollback** > Run workflow.
2. Escribir la version a la que se quiere volver (ej. `v1.0.0`) > Run.
3. El flujo publica ese commit en Render y luego corre la prueba de despliegue
   para confirmar que quedo funcionando.

Requiere configurar una sola vez dos secretos (Settings > Secrets and variables > Actions > Secrets):

| Secreto | Donde se obtiene |
|---|---|
| `RENDER_API_KEY` | Render > Account Settings > API Keys > Create API Key |
| `RENDER_SERVICE_ID` | En la URL del servicio en Render: `https://dashboard.render.com/web/srv-XXXX` -> `srv-XXXX` |

### Opcion C: deshacer el cambio en el codigo (permanente)

Las opciones A y B devuelven la version anterior, pero el siguiente push vuelve a publicar
el codigo con el error. Para eliminar el cambio defectuoso:

```powershell
git checkout main
git pull
git log --oneline -10          # identificar el commit con el error
git revert <commit>            # crea un commit nuevo que deshace ese cambio
git push origin main
```

`git revert` no borra historial, asi que es seguro aunque otros companeros ya hayan descargado el cambio.

### Despues de un rollback

1. Confirmar que la prueba de despliegue sale en verde.
2. Revisar en los logs de Render el error (buscar `error no controlado`).
3. Corregir, correr `pytest` y publicar una version nueva (ej. `v1.0.1`).

## Nota sobre el fork

Si Render publica desde un fork, los cambios del repositorio principal llegan a Render solo
despues de sincronizar el fork (GitHub > fork > **Sync fork** > Update branch). Lo ideal es
conectar Render directamente al repositorio principal.
