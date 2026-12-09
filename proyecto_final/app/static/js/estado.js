/* ============================================================
   ProPat — estado.js
   Página de estado: app, base de datos, GitHub Actions y versiones
   ============================================================ */

(function () {
  const root = document.getElementById('estado');
  if (!root) return;

  const repo = root.dataset.githubRepo;
  const GITHUB_API = `https://api.github.com/repos/${repo}`;
  const REFRESH_MS = 30000;

  const $ = (id) => document.getElementById(id);

  document.getElementById('linkActions').href = `https://github.com/${repo}/actions`;
  document.getElementById('linkReleases').href = `https://github.com/${repo}/releases`;

  // ── Utilidades ────────────────────────────────────────────
  function escapeHtml(value) {
    return String(value ?? '').replace(/[&<>"']/g, (c) => ({
      '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;',
    }[c]));
  }

  function formatDate(iso) {
    if (!iso) return '';
    return new Date(iso).toLocaleString('es-CR', {
      day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit',
    });
  }

  function timeAgo(iso) {
    const seconds = Math.max(0, Math.round((Date.now() - new Date(iso)) / 1000));
    if (seconds < 60) return 'hace unos segundos';
    const minutes = Math.round(seconds / 60);
    if (minutes < 60) return `hace ${minutes} min`;
    const hours = Math.round(minutes / 60);
    if (hours < 48) return `hace ${hours} h`;
    return `hace ${Math.round(hours / 24)} días`;
  }

  function formatUptime(totalSeconds) {
    const d = Math.floor(totalSeconds / 86400);
    const h = Math.floor((totalSeconds % 86400) / 3600);
    const m = Math.floor((totalSeconds % 3600) / 60);
    if (d > 0) return `${d} d ${h} h`;
    if (h > 0) return `${h} h ${m} min`;
    return `${m} min`;
  }

  function setBanner(kind, text) {
    const banner = $('estadoBanner');
    banner.className = `estado-banner estado-banner-${kind}`;
    $('estadoBannerTexto').textContent = text;
  }

  function setTile(id, text, cssClass, sub) {
    const el = $(id);
    el.textContent = text;
    el.classList.remove('estado-ok', 'estado-error', 'estado-warn');
    if (cssClass) el.classList.add(cssClass);
    if (sub !== undefined) $(`${id}Sub`).textContent = sub;
  }

  function statusBadge(code) {
    if (code >= 500) return 'pp-badge-red';
    if (code >= 400) return 'pp-badge-yellow';
    if (code >= 300) return 'pp-badge-blue';
    return 'pp-badge-green';
  }

  // ── Aplicación y base de datos ────────────────────────────
  const RETRY_MS = 10000;
  const MAX_RETRIES = 6;
  let retries = 0;
  let retryTimer = null;

  async function fetchJson(url, timeoutMs) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    try {
      const response = await fetch(url, { cache: 'no-store', signal: controller.signal });
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      return await response.json();
    } finally {
      clearTimeout(timer);
    }
  }

  let inFlight = false;

  function scheduleRetry() {
    clearTimeout(retryTimer);
    retryTimer = null;
    if (retries >= MAX_RETRIES) return false;
    retries += 1;
    retryTimer = setTimeout(() => { retryTimer = null; loadHealth(); }, RETRY_MS);
    return true;
  }

  // La actualizacion periodica no se suma a una consulta o reintento en curso,
  // para no saturar al servidor ni contar intentos de mas.
  function periodicRefresh() {
    if (inFlight || retryTimer) return;
    loadHealth();
  }

  async function loadHealth() {
    if (inFlight) return;
    inFlight = true;
    try {
      await loadHealthOnce();
    } finally {
      inFlight = false;
    }
  }

  async function loadHealthOnce() {
    let data;
    try {
      data = await fetchJson('/health/detalle', 90000);
    } catch (error) {
      // El detalle consulta la base de datos. Si fallo, se revisa /health
      // (que no usa la base) para saber si la app esta viva.
      let appAlive = false;
      try {
        await fetchJson('/health', 30000);
        appAlive = true;
      } catch (ignored) { /* la app tampoco responde */ }

      const retrying = scheduleRetry();
      const suffix = retrying ? ` Reintentando (${retries}/${MAX_RETRIES})…` : '';
      if (appAlive) {
        setBanner('warning', `La aplicación funciona; conectando con la base de datos.${suffix}`);
        setTile('tileApp', 'En línea', 'estado-ok', '');
        setTile('tileDb', 'Conectando…', 'estado-warn',
          'Puede tardar hasta 1 minuto');
      } else {
        setBanner(retrying ? 'warning' : 'error',
          retrying ? `Cargando la aplicación.${suffix}` : 'La aplicación no responde');
        setTile('tileApp', retrying ? 'Cargando…' : 'Sin respuesta',
          retrying ? 'estado-warn' : 'estado-error', '');
      }
      $('estadoActualizado').textContent = `Último intento ${new Date().toLocaleTimeString('es-CR')}`;
      return;
    }
    const dbOk = data.base_de_datos.status === 'ok';
    if (dbOk) {
      retries = 0;
      clearTimeout(retryTimer);
      retryTimer = null;
      setBanner('ok', 'Todos los sistemas funcionan correctamente');
    } else {
      // La app responde pero la base no: lo normal es que Azure este despertando.
      const retrying = scheduleRetry();
      setBanner('warning', retrying
        ? `La aplicación funciona; conectando con la base de datos. Reintentando (${retries}/${MAX_RETRIES})…`
        : 'La aplicación funciona, pero la base de datos no responde');
    }

    setTile('tileApp', 'En línea', 'estado-ok',
      `Encendida hace ${formatUptime(data.activa_segundos)} · Python ${data.python}`);
    if (dbOk) {
      setTile('tileDb', 'Conectada', 'estado-ok', `Responde en ${data.base_de_datos.latency_ms} ms`);
    } else if (retryTimer) {
      setTile('tileDb', 'Conectando…', 'estado-warn', 'Puede tardar hasta 1 minuto');
    } else {
      setTile('tileDb', 'Sin conexión', 'estado-error', 'Revisar Render → Logs');
    }
    setTile('tileVersion', data.version, null, 'Commit publicado en Render');

    const stats = data.estadisticas;
    setTile('tilePeticiones', stats.peticiones.toLocaleString('es-CR'), null,
      `${stats.errores_servidor} ${stats.errores_servidor === 1 ? 'error' : 'errores'} del servidor · ` +
      `${stats.errores_cliente} ${stats.errores_cliente === 1 ? 'rechazada' : 'rechazadas'}`);

    renderLogs(data);
    $('estadoActualizado').textContent = `Actualizado ${new Date().toLocaleTimeString('es-CR')}`;
  }

  function renderLogs(data) {
    if (!data.es_personal) {
      $('logsBloqueados').hidden = false;
      $('logsContenido').hidden = true;
      return;
    }
    $('logsBloqueados').hidden = true;
    $('logsContenido').hidden = false;

    const errors = data.errores_recientes || [];
    const counter = $('contadorErrores');
    counter.textContent = errors.length;
    counter.className = `pp-badge ${errors.length ? 'pp-badge-red' : 'pp-badge-green'}`;

    $('tablaErrores').innerHTML = errors.length
      ? errors.map((e) => `
          <tr>
            <td>${escapeHtml(formatDate(e.fecha))}</td>
            <td class="text-mono">${escapeHtml(e.metodo)} ${escapeHtml(e.ruta)}</td>
            <td><strong>${escapeHtml(e.tipo)}</strong><br>${escapeHtml(e.mensaje)}</td>
            <td class="text-mono">${escapeHtml(e.request_id)}</td>
          </tr>`).join('')
      : '<tr><td colspan="4" class="text-muted-pp">Sin errores desde que se publicó la versión 🎉</td></tr>';

    const requests = data.peticiones_recientes || [];
    $('tablaPeticiones').innerHTML = requests.length
      ? requests.map((r) => `
          <tr>
            <td>${escapeHtml(formatDate(r.fecha))}</td>
            <td class="text-mono">${escapeHtml(r.metodo)}</td>
            <td class="text-mono">${escapeHtml(r.ruta)}</td>
            <td><span class="pp-badge ${statusBadge(r.codigo)}">${escapeHtml(r.codigo)}</span></td>
            <td>${escapeHtml(r.ms)} ms</td>
          </tr>`).join('')
      : '<tr><td colspan="5" class="text-muted-pp">Aún no hay peticiones registradas.</td></tr>';
  }

  // ── GitHub ────────────────────────────────────────────────
  function runIcon(run) {
    if (run.status !== 'completed') return '⏳';
    if (run.conclusion === 'success') return '✅';
    if (run.conclusion === 'cancelled' || run.conclusion === 'skipped') return '⚪';
    return '❌';
  }

  async function loadActions() {
    const list = $('listaActions');
    try {
      const response = await fetch(`${GITHUB_API}/actions/runs?per_page=8`);
      if (!response.ok) throw new Error(response.status);
      const data = await response.json();
      const runs = data.workflow_runs || [];
      list.innerHTML = runs.length
        ? runs.map((run) => `
            <li>
              <span class="estado-icon">${runIcon(run)}</span>
              <a href="${escapeHtml(run.html_url)}" target="_blank" rel="noopener">
                <span class="estado-item-title">${escapeHtml(run.name)} · ${escapeHtml(run.display_title)}</span>
                <span class="estado-item-meta">${escapeHtml(run.head_branch)} · ${escapeHtml(timeAgo(run.created_at))}</span>
              </a>
            </li>`).join('')
        : '<li class="text-muted-pp">Todavía no hay ejecuciones.</li>';
    } catch (error) {
      list.innerHTML = '<li class="text-muted-pp">No se pudo consultar GitHub en este momento.</li>';
    }
  }

  async function loadReleases() {
    const list = $('listaReleases');
    try {
      const response = await fetch(`${GITHUB_API}/releases?per_page=5`);
      if (!response.ok) throw new Error(response.status);
      const releases = await response.json();
      list.innerHTML = releases.length
        ? releases.map((release, index) => `
            <li>
              <span class="estado-icon">🏷️</span>
              <a href="${escapeHtml(release.html_url)}" target="_blank" rel="noopener">
                <span class="estado-item-title">${escapeHtml(release.tag_name)}
                  ${index === 0 ? '<span class="pp-badge pp-badge-green">Última</span>' : ''}</span>
                <span class="estado-item-meta">${escapeHtml(formatDate(release.published_at))}</span>
              </a>
            </li>`).join('')
        : '<li class="text-muted-pp">Todavía no hay versiones publicadas.</li>';
    } catch (error) {
      list.innerHTML = '<li class="text-muted-pp">No se pudo consultar GitHub en este momento.</li>';
    }
  }

  function loadAll() {
    loadHealth();
    loadActions();
    loadReleases();
  }

  $('estadoRecargar').addEventListener('click', () => {
    retries = 0;
    loadAll();
  });
  loadAll();
  setInterval(periodicRefresh, REFRESH_MS);
})();
