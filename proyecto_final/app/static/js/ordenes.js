/* ProPat — ordenes.js */
const canManageOrders = [1, 2].includes(window.ppUserRole);

/* ── Toggle formulario nueva orden ──────────────────────────── */
document.getElementById('btnToggleForm').addEventListener('click', () => {
  document.getElementById('orderFormBox').classList.add('open');
});

document.getElementById('btnCancelForm').addEventListener('click', () => {
  document.getElementById('orderFormBox').classList.remove('open');
});

/* ── Cargar selects del formulario ───────────────────────────── */
async function loadOrderFormSelects() {
  try {
    const [clients, products] = await Promise.all([
      ppFetch('/api/v1/clientes'),
      ppFetch('/api/v1/productos'),
    ]);

    const cSel = document.getElementById('orderClientSelect');
    cSel.innerHTML = '';
    (clients || []).forEach(c =>
      cSel.insertAdjacentHTML('beforeend',
        `<option value="${c.id_cliente}">${c.nombre_completo}</option>`));

    const pSel = document.getElementById('orderProductSelect');
    pSel.innerHTML = '';
    (products || []).forEach(p =>
      pSel.insertAdjacentHTML('beforeend',
        `<option value="${p.id_producto}">${p.nombre} (stock: ${p.stock})</option>`));
  } catch (error) {
    ppAlert('#orderAlert', 'danger', error.message || 'No fue posible cargar los datos');
  }
}

/* ── Tabla de órdenes ────────────────────────────────────────── */
async function loadOrders() {
  const body = document.getElementById('ordersTable');
  try {
    const data = await ppFetch('/api/v1/ordenes');
    body.innerHTML = '';

    if (!data || !data.length) {
      body.innerHTML = '<tr><td colspan="7" class="table-empty">Sin órdenes registradas</td></tr>';
      return;
    }

    data.forEach(o => {
      const tr = document.createElement('tr');
      tr.innerHTML = `
        <td class="text-mono text-muted">${o.id_orden}</td>
        <td>${o.nombre_cliente || o.id_cliente}</td>
        <td class="text-muted text-small">${o.username_usuario || '—'}</td>
        <td class="text-small text-muted">${ppDate(o.fecha_orden)}</td>
        <td>${ppOrderBadge(o.estado)}</td>
        <td class="text-strong">${ppPrice(o.total)}</td>
      `;
      tr.appendChild(createOrderActions(o));
      body.appendChild(tr);
    });
  } catch (error) {
    body.innerHTML = '<tr><td colspan="7" class="table-empty"></td></tr>';
    body.querySelector('.table-empty').textContent = error.message;
    ppAlert('#ordenePageAlert', 'danger', error.message || 'No fue posible cargar órdenes');
  }
}

function createOrderActions(order) {
  const cell = document.createElement('td');
  if (!canManageOrders) return cell;

  const container = document.createElement('div');
  container.className = 'order-action-controls';

  const payButton = document.createElement('button');
  payButton.className = 'btn-pp btn-pp-ghost btn-pp-sm';
  payButton.dataset.action = 'pay';
  payButton.dataset.id = order.id_orden;
  payButton.textContent = 'Pagos';
  container.appendChild(payButton);

  const availableTransitions = Array.isArray(order.available_transitions)
    ? order.available_transitions
    : [];
  const selectableTransitions = availableTransitions.filter(state => state !== 'Cancelado');
  if (selectableTransitions.length) {
    const select = document.createElement('select');
    select.className = 'form-select form-select-sm';
    select.dataset.action = 'change-state';
    select.dataset.id = order.id_orden;
    select.setAttribute('aria-label', `Cambiar estado de la orden ${order.id_orden}`);

    const placeholder = document.createElement('option');
    placeholder.value = '';
    placeholder.textContent = 'Cambiar estado';
    select.appendChild(placeholder);

    selectableTransitions.forEach(state => {
      const option = document.createElement('option');
      option.value = state;
      option.textContent = state;
      select.appendChild(option);
    });
    container.appendChild(select);
  }

  if (availableTransitions.includes('Cancelado')) {
    const cancelButton = document.createElement('button');
    cancelButton.className = 'btn-pp btn-pp-danger btn-pp-sm';
    cancelButton.dataset.action = 'cancel';
    cancelButton.dataset.id = order.id_orden;
    cancelButton.textContent = 'Cancelar';
    container.appendChild(cancelButton);
  }

  cell.appendChild(container);
  return cell;
}

/* ── Crear orden ─────────────────────────────────────────────── */
document.getElementById('orderForm').addEventListener('submit', async (e) => {
  e.preventDefault();
  const f = e.target;

  const payload = {
    id_cliente: Number(document.getElementById('orderClientSelect').value),
    detalles: [{
      id_producto: Number(document.getElementById('orderProductSelect').value),
      cantidad:    Number(f.querySelector('[name="cantidad"]').value),
    }],
    estado: 'En preparacion',
  };

  let data;
  try {
    data = await ppFetch('/api/v1/ordenes', {
      method:  'POST',
      headers: { 'Content-Type': 'application/json' },
      body:    JSON.stringify(payload),
    });
  } catch (error) {
    ppAlert('#orderAlert', 'danger', error.message || 'No fue posible crear la orden');
    return;
  }

  ppAlert('#orderAlert', 'success', `Orden #${data.id_orden} creada`);
  document.getElementById('payOrderId').value = data.id_orden;
  document.getElementById('orderFormBox').classList.remove('open');
  loadOrders();
  loadOrderFormSelects();   // refresca stock en el select
});

/* ── Tabla de pagos ──────────────────────────────────────────── */
async function loadPayments(orderId) {
  const body = document.getElementById('paymentsTable');
  try {
    const data = await ppFetch(`/api/v1/ordenes/${orderId}/pagos`);
    body.innerHTML = '';

    if (!data || !data.length) {
      body.innerHTML = '<tr><td colspan="4" class="table-empty">Sin pagos para esta orden</td></tr>';
      return;
    }

    data.forEach(p => {
      const stateMap = {
        Completado: 'pp-badge-green',
        Pendiente:  'pp-badge-yellow',
      };
      const cls = stateMap[p.estado] || 'pp-badge-gray';
      const tr  = document.createElement('tr');
      tr.innerHTML = `
        <td class="text-mono">${p.id_pago}</td>
        <td class="text-small" style="max-width:120px;overflow:hidden;text-overflow:ellipsis;">
          ${p.referencia_externa || '—'}
        </td>
        <td><span class="pp-badge ${cls}">${p.estado}</span></td>
        <td>$${Number(p.monto).toFixed(2)}</td>
      `;
      body.appendChild(tr);
    });
  } catch (error) {
    body.innerHTML = '<tr><td colspan="4" class="table-empty"></td></tr>';
    body.querySelector('.table-empty').textContent = error.message;
    ppAlert('#paymentAlert', 'danger', error.message || 'No fue posible cargar los pagos');
  }
}

/* ── Event delegation: click en fila → autocompletar ID ──────── */
document.getElementById('ordersTable').addEventListener('click', async (e) => {
  const btn = e.target.closest('[data-action]');
  if (!btn) return;

  if (btn.dataset.action === 'pay') {
    document.getElementById('payOrderId').value = btn.dataset.id;
    loadPayments(btn.dataset.id);
    document.querySelector('.payments-grid').scrollIntoView({ behavior: 'smooth' });
    return;
  }

  if (btn.dataset.action === 'cancel') {
    const orderId = btn.dataset.id;
    if (!window.confirm(`¿Cancelar la orden #${orderId}?`)) return;

    try {
      const data = await ppFetch(`/api/v1/ordenes/${orderId}/cancelar`, { method: 'POST' });
      ppAlert('#ordenePageAlert', 'success', data.message || `Orden #${orderId} cancelada`);
    } catch (error) {
      ppAlert('#ordenePageAlert', 'danger', error.message || 'No fue posible cancelar la orden');
    }
    await loadOrders();
  }
});

document.getElementById('ordersTable').addEventListener('change', async (e) => {
  const select = e.target.closest('[data-action="change-state"]');
  if (!select || !select.value) return;

  const orderId = select.dataset.id;
  const estado = select.value;
  select.disabled = true;
  try {
    await ppFetch(`/api/v1/ordenes/${orderId}`, {
      method: 'PUT',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ estado }),
    });
    ppAlert('#ordenePageAlert', 'success', `Estado de la orden #${orderId} actualizado`);
  } catch (error) {
    ppAlert('#ordenePageAlert', 'danger', error.message || 'No fue posible cambiar el estado');
  }
  await loadOrders();
});

/* ── Crear orden PayPal ──────────────────────────────────────── */
document.getElementById('btnCreatePaypal').addEventListener('click', async () => {
  const orderId = document.getElementById('payOrderId').value;
  if (!orderId) { ppAlert('#paymentAlert', 'warning', 'Indica un ID de orden'); return; }

  let data;
  try {
    data = await ppFetch(`/api/v1/ordenes/${orderId}/pagos/paypal/crear-orden`,
      { method: 'POST' });
  } catch (error) {
    ppAlert('#paymentAlert', 'danger', error.message || 'Error al crear orden PayPal');
    return;
  }

  ppAlert('#paymentAlert', 'success',
    `Pago #${data.payment.id_pago} creado. Apruébalo antes de capturar.`);
  document.getElementById('payPaymentId').value = data.payment.id_pago;

  if (data.approve_url) {
    document.getElementById('approveLink').href = data.approve_url;
    document.getElementById('approveBox').classList.add('open');
  }

  loadPayments(orderId);
});

/* ── Ver pagos ───────────────────────────────────────────────── */
document.getElementById('btnLoadPayments').addEventListener('click', () => {
  const id = document.getElementById('payOrderId').value;
  if (!id) { ppAlert('#paymentAlert', 'warning', 'Indica un ID de orden'); return; }
  loadPayments(id);
});

/* ── Capturar pago ───────────────────────────────────────────── */
document.getElementById('btnCapture').addEventListener('click', async () => {
  const payId   = document.getElementById('payPaymentId').value;
  const orderId = document.getElementById('payOrderId').value;
  if (!payId) { ppAlert('#paymentAlert', 'warning', 'Indica un ID de pago'); return; }

  try {
    await ppFetch(`/api/v1/pagos/${payId}/capturar`, { method: 'POST' });
  } catch (error) {
    ppAlert('#paymentAlert', 'danger', error.message || 'Error al capturar');
    return;
  }

  ppAlert('#paymentAlert', 'success', `Pago #${payId} capturado correctamente`, 3000);
  if (orderId) loadPayments(orderId);
});

/* ── Reload ──────────────────────────────────────────────────── */
document.getElementById('reloadOrders').addEventListener('click', loadOrders);

/* ── Init ────────────────────────────────────────────────────── */
loadOrderFormSelects();
loadOrders();