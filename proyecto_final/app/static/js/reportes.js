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
  const detail = payload && typeof payload.error === 'string' ? payload.error : '';
  const statusMessages = {
    400: 'Solicitud inválida (400). Revisa los filtros.',
    401: 'No autorizado (401). Inicia sesión y verifica tus permisos.',
    500: 'Error interno del servidor (500). Inténtalo más tarde.',
  };
  const message = statusMessages[status] || `Error HTTP ${status}.`;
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
  if (!payload || !Array.isArray(payload.datos)) {
    throw new Error('La respuesta del servicio no tiene el formato esperado.');
  }
  return payload;
}

function formatReportNumber(value) {
  return Number(value).toLocaleString('es-CR');
}

function formatReportCurrency(value) {
  return new Intl.NumberFormat('es-CR', {
    style: 'currency',
    currency: 'CRC',
    minimumFractionDigits: 2,
    maximumFractionDigits: 2,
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
  const rows = document.getElementById('salesReportRows');
  const totalOrders = document.getElementById('salesTotalOrders');
  const totalAmount = document.getElementById('salesTotalAmount');
  const kpiOrders = document.getElementById('salesKpiOrders');
  const kpiAmount = document.getElementById('salesKpiAmount');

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
  totalOrders.textContent = '—';
  totalAmount.textContent = '—';
  kpiOrders.textContent = '—';
  kpiAmount.textContent = '—';
  setReportLoading(rows, 4);
  submit.disabled = true;

  try {
    const query = new URLSearchParams({ inicio: start.value, fin: end.value });
    const report = await fetchReport(`/api/v1/reportes/ventas?${query}`);
    const summary = report.resumen;
    if (!summary || summary.total_ordenes == null || summary.total_vendido == null) {
      throw new Error('La respuesta no incluye el resumen esperado.');
    }

    if (report.datos.length === 0) {
      setReportMessage(rows, 4, 'Sin datos para el período seleccionado.');
    } else {
      rows.replaceChildren();
      rows.setAttribute('aria-busy', 'false');
      report.datos.forEach((item) => {
        const row = document.createElement('tr');
        addReportCell(row, item.id_cliente);
        addReportCell(row, item.cliente);
        addReportCell(row, formatReportNumber(item.total_ordenes), 'report-numeric');
        addReportCell(row, formatReportCurrency(item.total_vendido), 'report-numeric');
        rows.appendChild(row);
      });
    }

    totalOrders.textContent = formatReportNumber(summary.total_ordenes);
    totalAmount.textContent = formatReportCurrency(summary.total_vendido);
    kpiOrders.textContent = formatReportNumber(summary.total_ordenes);
    kpiAmount.textContent = formatReportCurrency(summary.total_vendido);
  } catch (error) {
    setReportMessage(rows, 4, 'No fue posible cargar el reporte.');
    showReportAlert(alert, reportRequestError(error));
  } finally {
    submit.disabled = false;
  }
}

async function loadProductsReport(form) {
  const limitInput = document.getElementById('productsLimit');
  const submit = document.getElementById('productsReportSubmit');
  const alert = document.getElementById('productsReportAlert');
  const rows = document.getElementById('productsReportRows');
  const kpiListed = document.getElementById('productsKpiListed');
  const kpiLowStock = document.getElementById('productsKpiLowStock');
  const totalStock = document.getElementById('productsTotalStock');
  const totalUnits = document.getElementById('productsTotalUnits');
  const totalIncome = document.getElementById('productsTotalIncome');

  if (!form.reportValidity()) return;
  const limit = Number(limitInput.value);
  if (!Number.isInteger(limit) || limit < 1) {
    limitInput.focus();
    return;
  }

  clearReportAlert(alert);
  kpiListed.textContent = '—';
  kpiLowStock.textContent = '—';
  totalStock.textContent = '—';
  totalUnits.textContent = '—';
  totalIncome.textContent = '—';
  setReportLoading(rows, 5);
  submit.disabled = true;

  try {
    const query = new URLSearchParams({ limite: String(limit) });
    const report = await fetchReport(`/api/v1/reportes/productos?${query}`);
    const lowStockCount = report.datos.filter((item) => Number(item.stock) <= 5).length;
    const stockSum = report.datos.reduce((sum, item) => sum + Number(item.stock), 0);
    const unitsSum = report.datos.reduce((sum, item) => sum + Number(item.unidades_vendidas), 0);
    const incomeSum = report.datos.reduce((sum, item) => sum + Number(item.ingreso), 0);

    kpiListed.textContent = formatReportNumber(report.datos.length);
    kpiLowStock.textContent = formatReportNumber(lowStockCount);
    totalStock.textContent = formatReportNumber(stockSum);
    totalUnits.textContent = formatReportNumber(unitsSum);
    totalIncome.textContent = formatReportCurrency(incomeSum);

    if (report.datos.length === 0) {
      setReportMessage(rows, 5, 'Sin datos de productos.');
      return;
    }

    rows.replaceChildren();
    rows.setAttribute('aria-busy', 'false');
    report.datos.forEach((item) => {
      const row = document.createElement('tr');
      const stock = Number(item.stock);
      addReportCell(row, item.id_producto);
      addReportCell(row, item.nombre);

      const stockCell = addReportCell(row, formatReportNumber(stock), 'report-numeric');
      if (stock <= 5) {
        const badge = document.createElement('span');
        badge.className = 'report-low-stock ms-2';
        badge.textContent = 'Stock bajo';
        stockCell.appendChild(badge);
      }

      addReportCell(row, formatReportNumber(item.unidades_vendidas), 'report-numeric');
      addReportCell(row, formatReportCurrency(item.ingreso), 'report-numeric');
      rows.appendChild(row);
    });
  } catch (error) {
    setReportMessage(rows, 5, 'No fue posible cargar el reporte.');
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
    document.getElementById('productsLimit').value = '10';
    loadProductsReport(productsReportForm);
  });
  loadProductsReport(productsReportForm);
}
