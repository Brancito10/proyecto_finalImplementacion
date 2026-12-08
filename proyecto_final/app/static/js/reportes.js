function showReportAlert(element, message) {
  element.textContent = message;
  element.classList.remove('d-none');
}

function clearReportAlert(element) {
  element.textContent = '';
  element.classList.add('d-none');
}

function setReportLoading(body, columnCount, rowCount = 3) {
  body.replaceChildren();
  body.setAttribute('aria-busy', 'true');

  for (let rowIndex = 0; rowIndex < rowCount; rowIndex += 1) {
    const row = document.createElement('tr');
    for (let columnIndex = 0; columnIndex < columnCount; columnIndex += 1) {
      const cell = document.createElement('td');
      const skeleton = document.createElement('span');
      skeleton.className = `report-skeleton${columnIndex % 2 ? ' short' : ''}`;
      skeleton.setAttribute('aria-hidden', 'true');
      cell.appendChild(skeleton);
      row.appendChild(cell);
    }
    body.appendChild(row);
  }
}

function setReportMessage(body, columnCount, message) {
  body.replaceChildren();
  body.setAttribute('aria-busy', 'false');
  const row = document.createElement('tr');
  const cell = document.createElement('td');
  cell.colSpan = columnCount;
  cell.className = 'report-empty-state';
  cell.textContent = message;
  row.appendChild(cell);
  body.appendChild(row);
}

function reportErrorMessage(status, payload) {
  let detail = '';
  if (payload && typeof payload.error === 'string') {
    detail = payload.error;
  } else if (payload && typeof payload.message === 'string') {
    detail = payload.message;
  }
  const permissionMessage = ppPermissionMessage(status, detail);
  if (status === 401 || status === 403 || permissionMessage !== detail) {
    return permissionMessage;
  }
  const statusMessages = {
    400: detail || 'Solicitud inválida (400). Revisa los filtros.',
    500: 'Error interno del servidor (500). Inténtalo más tarde.',
  };
  const message = statusMessages[status] || `Error HTTP ${status}.`;
  if (status === 400) return message;
  return detail ? `${message} ${detail}` : message;
}

function reportRequestError(error) {
  if (error instanceof TypeError) {
    return 'No se pudo conectar con el servicio de reportes. Inténtalo de nuevo.';
  }
  return error.message || 'No fue posible consultar el reporte.';
}

async function fetchReport(url) {
  const response = await fetch(url, {
    headers: { Accept: 'application/json' },
    credentials: 'same-origin',
  });

  let payload = null;
  try {
    payload = await response.json();
  } catch {
    payload = null;
  }

  if (!response.ok) {
    throw new Error(reportErrorMessage(response.status, payload));
  }
  if (!payload || typeof payload !== 'object' || Array.isArray(payload)) {
    throw new Error('La respuesta del servicio no tiene el formato esperado.');
  }
  return payload;
}

function formatReportNumber(value) {
  return Number(value).toLocaleString('es-CR');
}

function formatReportCurrency(value, currency = 'CRC') {
  return new Intl.NumberFormat('es-CR', {
    style: 'currency',
    currency,
  }).format(Number(value));
}

function addReportCell(row, value, className = '') {
  const cell = document.createElement('td');
  cell.textContent = value == null ? '—' : String(value);
  if (className) cell.className = className;
  row.appendChild(cell);
  return cell;
}

function localDateValue(date) {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

function setSalesDefaultDates() {
  const today = new Date();
  const firstDay = new Date(today.getFullYear(), today.getMonth(), 1);
  document.getElementById('salesStartDate').value = localDateValue(firstDay);
  document.getElementById('salesEndDate').value = localDateValue(today);
}

async function loadSalesReport(form) {
  const start = document.getElementById('salesStartDate');
  const end = document.getElementById('salesEndDate');
  const startError = document.getElementById('salesDateError');
  const submit = document.getElementById('salesReportSubmit');
  const alert = document.getElementById('salesReportAlert');
  const noData = document.getElementById('salesNoData');
  const kpiCount = document.getElementById('salesKpiCount');
  const kpiAmount = document.getElementById('salesKpiAmount');
  const kpiUnits = document.getElementById('salesKpiUnits');

  startError.textContent = '';
  start.removeAttribute('aria-invalid');
  if (!form.reportValidity()) return;
  if (start.value > end.value) {
    startError.textContent = 'La fecha de inicio debe ser anterior o igual a la fecha de fin.';
    start.setAttribute('aria-invalid', 'true');
    start.focus();
    return;
  }

  clearReportAlert(alert);
  noData.classList.add('d-none');
  kpiCount.textContent = '—';
  kpiAmount.textContent = '—';
  kpiUnits.textContent = '—';
  submit.disabled = true;

  try {
    const query = new URLSearchParams({
      fecha_inicio: start.value,
      fecha_fin: end.value,
    });
    const report = await fetchReport(`/api/v1/reportes/ventas?${query}`);
    if (
      report.cantidad_ventas == null ||
      report.total_ventas == null ||
      report.unidades_vendidas == null ||
      typeof report.moneda !== 'string'
    ) {
      throw new Error('La respuesta no incluye el resumen esperado.');
    }

    kpiCount.textContent = formatReportNumber(report.cantidad_ventas);
    kpiAmount.textContent = formatReportCurrency(report.total_ventas, report.moneda);
    kpiUnits.textContent = formatReportNumber(report.unidades_vendidas);
    if (Number(report.cantidad_ventas) === 0) noData.classList.remove('d-none');
  } catch (error) {
    showReportAlert(alert, reportRequestError(error));
  } finally {
    submit.disabled = false;
  }
}

async function loadProductsReport(form) {
  const nameInput = document.getElementById('productsName');
  const stateInput = document.getElementById('productsState');
  const submit = document.getElementById('productsReportSubmit');
  const alert = document.getElementById('productsReportAlert');
  const rows = document.getElementById('productsReportRows');
  const kpiCount = document.getElementById('productsKpiCount');
  const kpiUnits = document.getElementById('productsKpiUnits');
  const kpiLowStock = document.getElementById('productsKpiLowStock');
  const kpiOutOfStock = document.getElementById('productsKpiOutOfStock');
  const kpiValue = document.getElementById('productsKpiValue');

  if (!form.reportValidity()) return;

  clearReportAlert(alert);
  kpiCount.textContent = '—';
  kpiUnits.textContent = '—';
  kpiLowStock.textContent = '—';
  kpiOutOfStock.textContent = '—';
  kpiValue.textContent = '—';
  setReportLoading(rows, 5);
  submit.disabled = true;

  try {
    const query = new URLSearchParams();
    const name = nameInput.value.trim();
    const state = stateInput.value;
    if (name) query.set('nombre', name);
    if (state && state !== 'Todos') query.set('estado', state);

    const queryString = query.toString();
    const report = await fetchReport(
      `/api/v1/reportes/inventario${queryString ? `?${queryString}` : ''}`,
    );
    if (
      report.cantidad_productos == null ||
      report.total_unidades == null ||
      report.productos_agotados == null ||
      report.productos_stock_bajo == null ||
      report.productos_disponibles == null ||
      report.valor_inventario == null ||
      !Array.isArray(report.productos)
    ) {
      throw new Error('La respuesta no incluye el resumen de inventario esperado.');
    }

    kpiCount.textContent = formatReportNumber(report.cantidad_productos);
    kpiUnits.textContent = formatReportNumber(report.total_unidades);
    kpiLowStock.textContent = formatReportNumber(report.productos_stock_bajo);
    kpiOutOfStock.textContent = formatReportNumber(report.productos_agotados);
    kpiValue.textContent = formatReportCurrency(report.valor_inventario);

    if (report.productos.length === 0) {
      setReportMessage(rows, 5, 'Sin datos');
      return;
    }

    rows.replaceChildren();
    rows.setAttribute('aria-busy', 'false');
    report.productos.forEach((item) => {
      const row = document.createElement('tr');
      addReportCell(row, item.nombre);
      addReportCell(row, formatReportNumber(item.stock), 'report-numeric');
      addReportCell(row, formatReportCurrency(item.precio_actual), 'report-numeric');
      addReportCell(row, formatReportNumber(item.unidades_vendidas), 'report-numeric');
      const stateCell = document.createElement('td');
      const badge = document.createElement('span');
      badge.className = 'report-state-badge';
      if (item.estado === 'Stock bajo' || item.estado === 'Agotado') {
        badge.classList.add('report-state-danger');
      }
      badge.textContent = item.estado == null ? '—' : String(item.estado);
      stateCell.appendChild(badge);
      row.appendChild(stateCell);
      rows.appendChild(row);
    });
  } catch (error) {
    setReportMessage(rows, 5, 'No fue posible cargar el inventario.');
    showReportAlert(alert, reportRequestError(error));
  } finally {
    submit.disabled = false;
  }
}

const salesReportForm = document.getElementById('salesReportForm');
if (salesReportForm) {
  setSalesDefaultDates();
  salesReportForm.addEventListener('submit', (event) => {
    event.preventDefault();
    loadSalesReport(salesReportForm);
  });
  document.getElementById('salesClearFilters').addEventListener('click', () => {
    setSalesDefaultDates();
    loadSalesReport(salesReportForm);
  });
  loadSalesReport(salesReportForm);
}

const productsReportForm = document.getElementById('productsReportForm');
if (productsReportForm) {
  productsReportForm.addEventListener('submit', (event) => {
    event.preventDefault();
    loadProductsReport(productsReportForm);
  });
  document.getElementById('productsClearFilters').addEventListener('click', () => {
    document.getElementById('productsName').value = '';
    document.getElementById('productsState').value = 'Todos';
    loadProductsReport(productsReportForm);
  });
  loadProductsReport(productsReportForm);
}
