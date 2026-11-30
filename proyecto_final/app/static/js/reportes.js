/* Reportes de ventas y productos de ProPat. */

function showReportAlert(element, type, message) {
  element.className = `alert alert-${type} mb-3`;
  element.textContent = message;
}

function showReportTableMessage(body, columnCount, message) {
  body.replaceChildren();
  const row = document.createElement('tr');
  const cell = document.createElement('td');
  cell.colSpan = columnCount;
  cell.className = 'text-center text-muted';
  cell.textContent = message;
  row.appendChild(cell);
  body.appendChild(row);
}

function reportErrorMessage(status, payload) {
  const detail = payload && typeof payload.error === 'string' ? payload.error : '';
  const messages = {
    400: 'Solicitud inválida. Revisa los filtros.',
    401: 'No autorizado. Inicia sesión y verifica tus permisos.',
    500: 'Error interno del servidor. Inténtalo más tarde.',
  };
  const message = messages[status] || `Error HTTP ${status}.`;
  return detail ? `${message} ${detail}` : message;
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
  if (!payload || !Array.isArray(payload.datos)) {
    throw new Error('La respuesta del servidor no tiene el formato esperado.');
  }
  return payload;
}

function formatReportNumber(value) {
  return Number(value).toLocaleString('es-CR');
}

function formatReportCurrency(value) {
  return window.ppPrice(value);
}

function addReportCell(row, value, className = '') {
  const cell = document.createElement('td');
  cell.textContent = value == null ? '—' : String(value);
  if (className) cell.className = className;
  row.appendChild(cell);
}

function localDateValue(date) {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

async function loadSalesReport(form) {
  const start = document.getElementById('salesStartDate');
  const end = document.getElementById('salesEndDate');
  const submit = document.getElementById('salesReportSubmit');
  const alert = document.getElementById('salesReportAlert');
  const rows = document.getElementById('salesReportRows');
  const totalOrders = document.getElementById('salesTotalOrders');
  const totalAmount = document.getElementById('salesTotalAmount');

  if (!form.reportValidity()) return;
  if (start.value > end.value) {
    showReportAlert(alert, 'warning', 'La fecha de inicio no puede ser posterior a la fecha de fin.');
    start.focus();
    return;
  }

  alert.className = 'alert d-none';
  totalOrders.textContent = '—';
  totalAmount.textContent = '—';
  showReportTableMessage(rows, 4, 'Cargando...');
  submit.disabled = true;

  try {
    const query = new URLSearchParams({ inicio: start.value, fin: end.value });
    const report = await fetchReport(`/api/v1/reportes/ventas?${query}`);
    const summary = report.resumen;
    if (!summary || summary.total_ordenes == null || summary.total_vendido == null) {
      throw new Error('La respuesta del servidor no incluye el resumen esperado.');
    }

    rows.replaceChildren();
    if (report.datos.length === 0) {
      showReportTableMessage(rows, 4, 'Sin datos para el período seleccionado.');
    } else {
      report.datos.forEach((item) => {
        const row = document.createElement('tr');
        addReportCell(row, item.id_cliente);
        addReportCell(row, item.cliente);
        addReportCell(row, formatReportNumber(item.total_ordenes), 'text-end');
        addReportCell(row, formatReportCurrency(item.total_vendido), 'text-end');
        rows.appendChild(row);
      });
    }

    totalOrders.textContent = formatReportNumber(summary.total_ordenes);
    totalAmount.textContent = formatReportCurrency(summary.total_vendido);
  } catch (error) {
    showReportTableMessage(rows, 4, 'No fue posible cargar el reporte.');
    showReportAlert(alert, 'danger', error.message || 'Error al consultar el reporte.');
  } finally {
    submit.disabled = false;
  }
}

async function loadProductsReport(form) {
  const limitInput = document.getElementById('productsLimit');
  const submit = document.getElementById('productsReportSubmit');
  const alert = document.getElementById('productsReportAlert');
  const rows = document.getElementById('productsReportRows');

  if (!form.reportValidity()) return;
  const limit = Number(limitInput.value);
  if (!Number.isInteger(limit) || limit < 1) {
    showReportAlert(alert, 'warning', 'El límite debe ser un número entero mayor que cero.');
    limitInput.focus();
    return;
  }

  alert.className = 'alert d-none';
  showReportTableMessage(rows, 5, 'Cargando...');
  submit.disabled = true;

  try {
    const query = new URLSearchParams({ limite: String(limit) });
    const report = await fetchReport(`/api/v1/reportes/productos?${query}`);

    rows.replaceChildren();
    if (report.datos.length === 0) {
      showReportTableMessage(rows, 5, 'Sin datos de productos.');
      return;
    }

    report.datos.forEach((item) => {
      const row = document.createElement('tr');
      const stock = Number(item.stock);
      addReportCell(row, item.id_producto);
      addReportCell(row, item.nombre);

      const stockCell = document.createElement('td');
      stockCell.className = 'text-end';
      const stockBadge = document.createElement('span');
      stockBadge.className = stock <= 5 ? 'badge text-bg-danger' : 'badge text-bg-success';
      stockBadge.textContent = formatReportNumber(stock);
      stockCell.appendChild(stockBadge);
      row.appendChild(stockCell);

      addReportCell(row, formatReportNumber(item.unidades_vendidas), 'text-end');
      addReportCell(row, formatReportCurrency(item.ingreso), 'text-end');
      if (stock <= 5) row.classList.add('table-warning');
      rows.appendChild(row);
    });
  } catch (error) {
    showReportTableMessage(rows, 5, 'No fue posible cargar el reporte.');
    showReportAlert(alert, 'danger', error.message || 'Error al consultar el reporte.');
  } finally {
    submit.disabled = false;
  }
}

const salesReportForm = document.getElementById('salesReportForm');
if (salesReportForm) {
  const today = new Date();
  const firstDay = new Date(today.getFullYear(), today.getMonth(), 1);
  document.getElementById('salesStartDate').value = localDateValue(firstDay);
  document.getElementById('salesEndDate').value = localDateValue(today);
  salesReportForm.addEventListener('submit', (event) => {
    event.preventDefault();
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
  loadProductsReport(productsReportForm);
}
