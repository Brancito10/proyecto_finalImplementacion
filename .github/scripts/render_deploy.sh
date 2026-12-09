#!/usr/bin/env bash
# Pide a Render publicar un commit y espera a que quede en linea.
# Lo usan los flujos "Pruebas" (publicacion automatica) y "Rollback".
#
# Uso: render_deploy.sh <commit>
# Requiere las variables RENDER_API_KEY y RENDER_SERVICE_ID.
set -euo pipefail

COMMIT="${1:?Indique el commit a publicar}"

if [ -z "${RENDER_API_KEY:-}" ] || [ -z "${RENDER_SERVICE_ID:-}" ]; then
  echo "::error::Faltan los secretos RENDER_API_KEY y RENDER_SERVICE_ID."
  exit 1
fi

api="${RENDER_API_BASE:-https://api.render.com/v1}/services/$RENDER_SERVICE_ID/deploys"
response=$(curl -sS -X POST "$api" \
  -H "Authorization: Bearer $RENDER_API_KEY" \
  -H "Content-Type: application/json" \
  -d "{\"commitId\": \"$COMMIT\", \"clearCache\": \"do_not_clear\"}")
deploy_id=$(echo "$response" | jq -r '.id // empty')
if [ -z "$deploy_id" ]; then
  echo "::error::Render rechazo el despliegue: $response"
  exit 1
fi
echo "Despliegue $deploy_id iniciado para el commit $COMMIT"

# Esperar hasta 20 minutos a que Render termine.
for _ in $(seq 1 80); do
  status=$(curl -sS "$api/$deploy_id" -H "Authorization: Bearer $RENDER_API_KEY" | jq -r '.status')
  echo "Estado: $status"
  case "$status" in
    live) echo "Commit $COMMIT publicado"; exit 0 ;;
    build_failed|update_failed|canceled|deactivated)
      echo "::error::El despliegue termino en estado $status. La version anterior sigue en linea."
      exit 1 ;;
  esac
  sleep "${RENDER_POLL_SECONDS:-15}"
done

echo "::error::Render no termino el despliegue a tiempo"
exit 1
