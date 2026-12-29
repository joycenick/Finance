const STORAGE_KEY = 'cartao_e_grana_state_v1';

const EXPENSE_CATEGORIES = [
  'Mercado',
  'Alimentação / Delivery',
  'Transporte',
  'Farmácia / Saúde',
  'Roupas / Compras',
  'Lazer',
  'Contas da Casa',
  'Educação',
  'Outros'
];

const COLORS = ['#10b981', '#38bdf8', '#f59e0b', '#f472b6', '#a78bfa', '#fb7185', '#34d399', '#60a5fa'];

const MONTHS_SHORT = ['Jan', 'Fev', 'Mar', 'Abr', 'Mai', 'Jun', 'Jul', 'Ago', 'Set', 'Out', 'Nov', 'Dez'];

function createDefaultState() {
  return {
    settings: {
      closingDay: 2
    },
    people: [
      { id: 'self', name: 'Meus Gastos', color: '#10b981', isSelf: true }
    ],
    transactions: [],
    paidStatus: {} // chave: "YYYY-MM|personId" -> true/false
  };
}

let state = loadState();
let viewMonth = getCurrentMonthKey();
let currentTxType = 'expense';
let selectedColor = COLORS[1];

function loadState() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return createDefaultState();
    const parsed = JSON.parse(raw);
    return {
      settings: { closingDay: Number(parsed?.settings?.closingDay) || 2 },
      people: Array.isArray(parsed?.people) && parsed.people.length ? parsed.people : createDefaultState().people,
      transactions: Array.isArray(parsed?.transactions) ? parsed.transactions : [],
      paidStatus: parsed?.paidStatus && typeof parsed.paidStatus === 'object' ? parsed.paidStatus : {}
    };
  } catch {
    return createDefaultState();
  }
}

function saveState() {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
}

function formatBRL(value) {
  return Number(value || 0).toLocaleString('pt-BR', {
    style: 'currency',
    currency: 'BRL'
  });
}

function pad(n) {
  return String(n).padStart(2, '0');
}

function getTodayISO() {
  const now = new Date();
  return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
}

function getCurrentMonthKey() {
  const now = new Date();
  const closingDay = state?.settings?.closingDay || 2;
  let y = now.getFullYear();
  let m = now.getMonth() + 1;
  // Se já passou ou chegou no dia de fechamento, a fatura ativa já é a do próximo mês
  if (now.getDate() >= closingDay) {
    m += 1;
    if (m > 12) { m = 1; y += 1; }
  }
  return `${y}-${pad(m)}`;
}

function shiftMonth(monthKey, delta) {
  const [y, m] = monthKey.split('-').map(Number);
  const d = new Date(y, m - 1 + delta, 1);
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}`;
}

function formatMonthLabel(monthKey) {
  const [y, m] = monthKey.split('-').map(Number);
  return `${MONTHS_SHORT[m - 1]}/${y}`;
}

// Regra central: Cartão respeita o dia de fechamento; Pix/Fixa/Entrada ficam no mês da data
function computeTargetMonth(dateISO, paymentMethod, txType) {
  const [y, m, d] = dateISO.split('-').map(Number);
  if (txType === 'expense' && paymentMethod === 'card') {
    if (d >= state.settings.closingDay) {
      return shiftMonth(`${y}-${pad(m)}`, 1);
    }
  }
  return `${y}-${pad(m)}`;
}

function getPaymentLabel(method) {
  if (method === 'card') return 'Cartão';
  if (method === 'pix') return 'Pix/Débito';
  if (method === 'fixed') return 'Conta Fixa';
  return '';
}

function showToast(msg) {
  const el = document.getElementById('toast');
  el.textContent = msg;
  el.classList.remove('hidden');
  clearTimeout(showToast._timer);
  showToast._timer = setTimeout(() => el.classList.add('hidden'), 2400);
}

function getPerson(id) {
  return state.people.find((p) => p.id === id);
}

function getTransactionsForMonth(monthKey) {
  return state.transactions.filter((tx) => tx.billingMonth === monthKey);
}

function renderAll() {
  document.getElementById('currentMonthLabel').textContent = formatMonthLabel(viewMonth);
  document.getElementById('closingInfoLabel').textContent = `Fecha dia ${state.settings.closingDay}`;
  document.getElementById('closingDayInput').value = state.settings.closingDay;

  renderHome();
  renderMetrics();
  renderPeopleTab();
  syncSelects();
}

function renderHome() {
  const monthTxs = getTransactionsForMonth(viewMonth);
  const selfIds = new Set(state.people.filter((p) => p.isSelf).map((p) => p.id));

  let personalIncome = 0;
  let personalExpense = 0;
  let totalCard = 0;
  let thirdPartyTotal = 0;
  let thirdPartyPaid = 0;

  const totalsByPerson = {};
  state.people.forEach((p) => { totalsByPerson[p.id] = 0; });

  monthTxs.forEach((tx) => {
    const isSelf = selfIds.has(tx.personId);
    if (tx.type === 'income') {
      if (isSelf) personalIncome += tx.amount;
    } else {
      if (tx.paymentMethod === 'card') totalCard += tx.amount;
      if (isSelf) {
        personalExpense += tx.amount;
        totalsByPerson[tx.personId] = (totalsByPerson[tx.personId] || 0) + tx.amount;
      } else {
        totalsByPerson[tx.personId] = (totalsByPerson[tx.personId] || 0) + tx.amount;
      }
    }
  });

  state.people.forEach((p) => {
    if (!p.isSelf) {
      const val = totalsByPerson[p.id] || 0;
      thirdPartyTotal += val;
      if (state.paidStatus[`${viewMonth}|${p.id}`]) {
        thirdPartyPaid += val;
      }
    }
  });

  const balance = personalIncome - personalExpense;
  const balanceEl = document.getElementById('homePersonalBalance');
  balanceEl.textContent = formatBRL(balance);
  balanceEl.className = `hero-value ${balance < 0 ? 'text-red' : 'text-green'}`;

  document.getElementById('homePersonalIncome').textContent = formatBRL(personalIncome);
  document.getElementById('homePersonalExpense').textContent = formatBRL(personalExpense);
  document.getElementById('homeTotalCard').textContent = formatBRL(totalCard);
  document.getElementById('homeThirdPartyPending').textContent = formatBRL(thirdPartyTotal - thirdPartyPaid);
  document.getElementById('homeThirdPartyPaid').textContent = `Pago: ${formatBRL(thirdPartyPaid)}`;

  const prevM = shiftMonth(viewMonth, -1);
  document.getElementById('homeCardCycleHint').textContent =
    `De ${pad(state.settings.closingDay)}/${prevM.slice(5)} a ${pad(state.settings.closingDay - 1 || 1)}/${viewMonth.slice(5)}`;

  // Lista de pessoas
  const peopleEl = document.getElementById('homePeopleList');
  peopleEl.innerHTML = '';
  state.people.forEach((p) => {
    const val = totalsByPerson[p.id] || 0;
    const isPaid = Boolean(state.paidStatus[`${viewMonth}|${p.id}`]);
    const card = document.createElement('div');
    card.className = 'person-card';
    card.innerHTML = `
      <div class="person-info">
        <div class="person-avatar" style="background:${p.color}">${escapeHtml(p.name.charAt(0).toUpperCase())}</div>
        <div class="person-meta">
          <strong>${escapeHtml(p.name)} ${p.isSelf ? '<span class="badge">Pessoal</span>' : ''}</strong>
          <small>${p.isSelf ? 'Entradas e saídas do mês' : 'Gastos no cartão'}</small>
        </div>
      </div>
      <div class="person-right">
        <span class="person-total">${formatBRL(val)}</span>
        ${!p.isSelf && val > 0 ? `
          <button class="pay-toggle ${isPaid ? 'paid' : ''}" data-toggle-pay="${p.id}" type="button">
            ${isPaid ? '✓ Pago' : 'Marcar pago'}
          </button>
        ` : ''}
      </div>
    `;
    peopleEl.appendChild(card);
  });

  // Lista de lançamentos
  const filterVal = document.getElementById('homeFilterPerson').value || 'all';
  const filtered = monthTxs
    .filter((tx) => filterVal === 'all' || tx.personId === filterVal)
    .sort((a, b) => b.date.localeCompare(a.date));

  const txListEl = document.getElementById('homeTransactionsList');
  if (!filtered.length) {
    txListEl.innerHTML = `<div class="empty-state">Nenhum lançamento em ${formatMonthLabel(viewMonth)}.<br/>Toque no botão <b>+</b> para adicionar.</div>`;
    return;
  }

  txListEl.innerHTML = '';
  filtered.forEach((tx) => {
    const person = getPerson(tx.personId);
    const [y, m, d] = tx.date.split('-');
    const isIncome = tx.type === 'income';
    const item = document.createElement('div');
    item.className = 'tx-item';
    item.innerHTML = `
      <div class="tx-left">
        <div class="tx-title">${escapeHtml(tx.description)}</div>
        <div class="tx-sub">
          ${person ? escapeHtml(person.name) : '—'} • ${d}/${m}/${y} • ${escapeHtml(tx.category)}
          ${!isIncome ? ` • ${getPaymentLabel(tx.paymentMethod)}` : ''}
          ${tx.installmentLabel ? ` • ${tx.installmentLabel}` : ''}
        </div>
      </div>
      <div class="tx-right">
        <span class="tx-amount ${isIncome ? 'text-green' : ''}">
          ${isIncome ? '+' : '-'} ${formatBRL(tx.amount)}
        </span>
        <div class="tx-actions">
          <button type="button" data-edit-tx="${tx.id}">Editar</button>
          <button type="button" class="del" data-del-tx="${tx.id}">Excluir</button>
        </div>
      </div>
    `;
    txListEl.appendChild(item);
  });
}

function renderMetrics() {
  const selfIds = new Set(state.people.filter((p) => p.isSelf).map((p) => p.id));
  const curTxs = getTransactionsForMonth(viewMonth);
  const prevTxs = getTransactionsForMonth(shiftMonth(viewMonth, -1));

  const curPersonal = curTxs.filter((t) => t.type === 'expense' && selfIds.has(t.personId));
  const prevPersonal = prevTxs.filter((t) => t.type === 'expense' && selfIds.has(t.personId));

  const totalSpent = curPersonal.reduce((s, t) => s + t.amount, 0);
  document.getElementById('metricsTotalSpent').textContent = formatBRL(totalSpent);

  // Ranking por categoria
  const byCat = {};
  curPersonal.forEach((t) => {
    byCat[t.category] = (byCat[t.category] || 0) + t.amount;
  });
  const sortedCats = Object.entries(byCat).sort((a, b) => b[1] - a[1]);

  const barsEl = document.getElementById('categoryBars');
  if (!sortedCats.length) {
    barsEl.innerHTML = `<div class="empty-state">Sem gastos pessoais em ${formatMonthLabel(viewMonth)}.</div>`;
  } else {
    barsEl.innerHTML = sortedCats.map(([cat, val]) => {
      const pct = totalSpent > 0 ? Math.round((val / totalSpent) * 100) : 0;
      return `
        <div>
          <div class="bar-row-head">
            <span>${escapeHtml(cat)}</span>
            <strong>${formatBRL(val)} (${pct}%)</strong>
          </div>
          <div class="bar-track"><div class="bar-fill" style="width:${pct}%"></div></div>
        </div>
      `;
    }).join('');
  }

  // Comparativo mês anterior
  const prevByCat = {};
  prevPersonal.forEach((t) => {
    prevByCat[t.category] = (prevByCat[t.category] || 0) + t.amount;
  });
  const allCats = Array.from(new Set([...Object.keys(byCat), ...Object.keys(prevByCat)]));
  const compEl = document.getElementById('monthComparisonList');
  if (!allCats.length) {
    compEl.innerHTML = `<div class="empty-state">Ainda não há dados para comparar com ${formatMonthLabel(shiftMonth(viewMonth, -1))}.</div>`;
  } else {
    compEl.innerHTML = allCats.map((cat) => {
      const cur = byCat[cat] || 0;
      const prev = prevByCat[cat] || 0;
      const diff = cur - prev;
      const cls = diff > 0 ? 'text-red' : diff < 0 ? 'text-green' : 'muted';
      const arrow = diff > 0 ? '↑' : diff < 0 ? '↓' : '•';
      return `
        <div class="comp-item">
          <span>${escapeHtml(cat)}</span>
          <strong class="${cls}">${arrow} ${formatBRL(Math.abs(diff))}</strong>
        </div>
      `;
    }).join('');
  }

  // Por forma de pagamento
  const byMethod = { card: 0, pix: 0, fixed: 0 };
  curPersonal.forEach((t) => {
    byMethod[t.paymentMethod] = (byMethod[t.paymentMethod] || 0) + t.amount;
  });
  document.getElementById('paymentMethodBars').innerHTML = Object.entries(byMethod).map(([m, val]) => {
    const pct = totalSpent > 0 ? Math.round((val / totalSpent) * 100) : 0;
    return `
      <div>
        <div class="bar-row-head">
          <span>${getPaymentLabel(m)}</span>
          <strong>${formatBRL(val)} (${pct}%)</strong>
        </div>
        <div class="bar-track"><div class="bar-fill" style="width:${pct}%; background: ${m === 'card' ? '#38bdf8' : m === 'pix' ? '#10b981' : '#f59e0b'}"></div></div>
      </div>
    `;
  }).join('');

  // Terceiros
  let tpTotal = 0;
  let tpPaid = 0;
  state.people.filter((p) => !p.isSelf).forEach((p) => {
    const val = curTxs
      .filter((t) => t.type === 'expense' && t.personId === p.id)
      .reduce((s, t) => s + t.amount, 0);
    tpTotal += val;
    if (state.paidStatus[`${viewMonth}|${p.id}`]) tpPaid += val;
  });
  document.getElementById('thirdPartyMetrics').innerHTML = `
    <div class="tp-box"><small>Total</small><strong>${formatBRL(tpTotal)}</strong></div>
    <div class="tp-box"><small>Pago</small><strong class="text-green">${formatBRL(tpPaid)}</strong></div>
    <div class="tp-box"><small>Pendente</small><strong class="text-amber">${formatBRL(tpTotal - tpPaid)}</strong></div>
  `;
}

function renderPeopleTab() {
  const listEl = document.getElementById('managePeopleList');
  listEl.innerHTML = '';
  state.people.forEach((p) => {
    const card = document.createElement('div');
    card.className = 'person-card';
    card.innerHTML = `
      <div class="person-info">
        <div class="person-avatar" style="background:${p.color}">${escapeHtml(p.name.charAt(0).toUpperCase())}</div>
        <div class="person-meta">
          <strong>${escapeHtml(p.name)} ${p.isSelf ? '<span class="badge">Pessoal</span>' : ''}</strong>
          <small>${p.isSelf ? 'Entradas, Pix, fixas e cartão' : 'Controle de gastos no cartão'}</small>
        </div>
      </div>
      <div class="tx-actions">
        <button type="button" data-edit-person="${p.id}">Editar</button>
        ${state.people.length > 1 ? `<button type="button" class="del" data-del-person="${p.id}">Excluir</button>` : ''}
      </div>
    `;
    listEl.appendChild(card);
  });
}

function syncSelects() {
  const filterSel = document.getElementById('homeFilterPerson');
  const prevFilter = filterSel.value || 'all';
  filterSel.innerHTML = `<option value="all">Todas as pessoas</option>` +
    state.people.map((p) => `<option value="${p.id}">${escapeHtml(p.name)}</option>`).join('');
  filterSel.value = state.people.some((p) => p.id === prevFilter) ? prevFilter : 'all';

  const txPersonSel = document.getElementById('txPerson');
  txPersonSel.innerHTML = state.people.map((p) => `<option value="${p.id}">${escapeHtml(p.name)}</option>`).join('');

  const txCatSel = document.getElementById('txCategory');
  if (!txCatSel.options.length) {
    txCatSel.innerHTML = EXPENSE_CATEGORIES.map((c) => `<option value="${c}">${c}</option>`).join('');
  }
}

function updateTxFormVisibility() {
  const person = getPerson(document.getElementById('txPerson').value);
  const isSelf = Boolean(person?.isSelf);
  const isExpense = currentTxType === 'expense';

  document.getElementById('txPaymentWrapper').classList.toggle('hidden', !(isExpense && isSelf));
  document.getElementById('txInstallmentsWrapper').classList.toggle('hidden', !isExpense);
  document.getElementById('txCategoryIncomeWrapper').classList.toggle('hidden', isExpense);

  if (!isSelf) {
    document.getElementById('txPaymentMethod').value = 'card';
  }
  updateCyclePreview();
}

function updateCyclePreview() {
  const dateISO = document.getElementById('txDate').value || getTodayISO();
  const method = document.getElementById('txPaymentMethod').value;
  const target = computeTargetMonth(dateISO, method, currentTxType);
  const preview = document.getElementById('txCyclePreview');
  if (currentTxType === 'income') {
    preview.textContent = `Esta entrada será somada no mês de ${formatMonthLabel(target)}.`;
  } else if (method === 'card') {
    preview.textContent = `Regra de fechamento (dia ${state.settings.closingDay}): cai na fatura de ${formatMonthLabel(target)}.`;
  } else {
    preview.textContent = `Sai do seu saldo do mês de ${formatMonthLabel(target)}.`;
  }
}

function openTxModal(tx = null) {
  syncSelects();
  document.getElementById('txForm').reset();
  document.getElementById('txId').value = tx ? tx.id : '';
  document.getElementById('txModalTitle').textContent = tx ? 'Editar Lançamento' : 'Novo Lançamento';

  currentTxType = tx ? tx.type : 'expense';
  document.querySelectorAll('.seg-btn').forEach((b) => {
    b.classList.toggle('active', b.dataset.txType === currentTxType);
  });

  document.getElementById('txPerson').value = tx ? tx.personId : state.people[0].id;
  document.getElementById('txAmount').value = tx ? tx.amount : '';
  document.getElementById('txDate').value = tx ? tx.date : getTodayISO();
  document.getElementById('txPaymentMethod').value = tx ? (tx.paymentMethod || 'card') : 'card';
  document.getElementById('txInstallments').value = 1;
  document.getElementById('txInstallments').disabled = Boolean(tx);
  document.getElementById('txDescription').value = tx ? tx.description : '';
  if (tx) {
    if (tx.type === 'income') {
      document.getElementById('txIncomeCategory').value = tx.category;
    } else {
      document.getElementById('txCategory').value = tx.category;
    }
  }

  updateTxFormVisibility();
  document.getElementById('txModal').classList.remove('hidden');
}

function openPersonModal(person = null) {
  document.getElementById('personForm').reset();
  document.getElementById('personId').value = person ? person.id : '';
  document.getElementById('personModalTitle').textContent = person ? 'Editar Pessoa' : 'Nova Pessoa';
  document.getElementById('personName').value = person ? person.name : '';
  document.getElementById('personIsSelf').checked = person ? Boolean(person.isSelf) : false;
  selectedColor = person ? person.color : COLORS[Math.floor(Math.random() * COLORS.length)];
  renderColorPicker();
  document.getElementById('personModal').classList.remove('hidden');
}

function renderColorPicker() {
  const picker = document.getElementById('colorPicker');
  picker.innerHTML = COLORS.map((c) => `
    <button type="button" class="color-dot ${c === selectedColor ? 'selected' : ''}" style="background:${c}" data-color="${c}"></button>
  `).join('');
}

function closeModal(id) {
  document.getElementById(id).classList.add('hidden');
}

function escapeHtml(str) {
  return String(str).replace(/[&<>"']/g, (m) => ({
    '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;'
  }[m]));
}

// Eventos
document.getElementById('prevMonthBtn').addEventListener('click', () => {
  viewMonth = shiftMonth(viewMonth, -1);
  renderAll();
});

document.getElementById('nextMonthBtn').addEventListener('click', () => {
  viewMonth = shiftMonth(viewMonth, 1);
  renderAll();
});

document.querySelectorAll('.nav-btn').forEach((btn) => {
  btn.addEventListener('click', () => {
    document.querySelectorAll('.nav-btn').forEach((b) => b.classList.remove('active'));
    document.querySelectorAll('.tab-panel').forEach((p) => p.classList.remove('active'));
    btn.classList.add('active');
    document.getElementById(btn.dataset.tab).classList.add('active');
    renderAll();
  });
});

document.getElementById('fabAddBtn').addEventListener('click', () => openTxModal());
document.getElementById('quickAddPersonBtn').addEventListener('click', () => openPersonModal());
document.getElementById('peopleAddBtn').addEventListener('click', () => openPersonModal());
document.getElementById('homeFilterPerson').addEventListener('change', renderHome);

document.querySelectorAll('[data-close]').forEach((el) => {
  el.addEventListener('click', () => closeModal(el.dataset.close));
});

document.querySelectorAll('.seg-btn').forEach((btn) => {
  btn.addEventListener('click', () => {
    currentTxType = btn.dataset.txType;
    document.querySelectorAll('.seg-btn').forEach((b) => b.classList.toggle('active', b === btn));
    updateTxFormVisibility();
  });
});

document.getElementById('txPerson').addEventListener('change', updateTxFormVisibility);
document.getElementById('txDate').addEventListener('change', updateCyclePreview);
document.getElementById('txPaymentMethod').addEventListener('change', updateCyclePreview);

document.getElementById('colorPicker').addEventListener('click', (e) => {
  const dot = e.target.closest('[data-color]');
  if (!dot) return;
  selectedColor = dot.dataset.color;
  renderColorPicker();
});

document.getElementById('txForm').addEventListener('submit', (e) => {
  e.preventDefault();
  const id = document.getElementById('txId').value;
  const personId = document.getElementById('txPerson').value;
  const amount = Number(document.getElementById('txAmount').value);
  const date = document.getElementById('txDate').value;
  const description = document.getElementById('txDescription').value.trim();
  const paymentMethod = currentTxType === 'income' ? null : document.getElementById('txPaymentMethod').value;
  const category = currentTxType === 'income'
    ? document.getElementById('txIncomeCategory').value
    : document.getElementById('txCategory').value;
  const installments = Math.max(1, Number(document.getElementById('txInstallments').value) || 1);

  if (id) {
    const idx = state.transactions.findIndex((t) => t.id === id);
    if (idx >= 0) {
      state.transactions[idx] = {
        ...state.transactions[idx],
        type: currentTxType,
        personId,
        amount,
        date,
        description,
        category,
        paymentMethod,
        billingMonth: computeTargetMonth(date, paymentMethod, currentTxType)
      };
    }
    showToast('Lançamento atualizado!');
  } else {
    const firstMonth = computeTargetMonth(date, paymentMethod, currentTxType);
    const count = currentTxType === 'expense' ? installments : 1;
    const eachAmount = Number((amount / count).toFixed(2));
    for (let i = 0; i < count; i++) {
      state.transactions.push({
        id: `${Date.now()}_${Math.random().toString(36).slice(2, 7)}_${i}`,
        type: currentTxType,
        personId,
        amount: eachAmount,
        date,
        description,
        category,
        paymentMethod,
        billingMonth: shiftMonth(firstMonth, i),
        installmentLabel: count > 1 ? `${i + 1}/${count}` : ''
      });
    }
    showToast(count > 1 ? `Salvo em ${count} parcelas!` : 'Lançamento salvo!');
  }

  saveState();
  closeModal('txModal');
  renderAll();
});

document.getElementById('personForm').addEventListener('submit', (e) => {
  e.preventDefault();
  const id = document.getElementById('personId').value;
  const name = document.getElementById('personName').value.trim();
  const isSelf = document.getElementById('personIsSelf').checked;

  if (id) {
    const p = getPerson(id);
    if (p) {
      p.name = name;
      p.color = selectedColor;
      p.isSelf = isSelf;
    }
    showToast('Pessoa atualizada!');
  } else {
    state.people.push({
      id: `p_${Date.now()}`,
      name,
      color: selectedColor,
      isSelf
    });
    showToast('Pessoa adicionada!');
  }

  saveState();
  closeModal('personModal');
  renderAll();
});

// Delegação de cliques em listas dinâmicas
document.body.addEventListener('click', (e) => {
  const payBtn = e.target.closest('[data-toggle-pay]');
  if (payBtn) {
    const key = `${viewMonth}|${payBtn.dataset.togglePay}`;
    state.paidStatus[key] = !state.paidStatus[key];
    saveState();
    renderAll();
    return;
  }

  const editTx = e.target.closest('[data-edit-tx]');
  if (editTx) {
    const tx = state.transactions.find((t) => t.id === editTx.dataset.editTx);
    if (tx) openTxModal(tx);
    return;
  }

  const delTx = e.target.closest('[data-del-tx]');
  if (delTx) {
    if (confirm('Excluir este lançamento?')) {
      state.transactions = state.transactions.filter((t) => t.id !== delTx.dataset.delTx);
      saveState();
      renderAll();
      showToast('Lançamento excluído.');
    }
    return;
  }

  const editP = e.target.closest('[data-edit-person]');
  if (editP) {
    const p = getPerson(editP.dataset.editPerson);
    if (p) openPersonModal(p);
    return;
  }

  const delP = e.target.closest('[data-del-person]');
  if (delP) {
    const pId = delP.dataset.delPerson;
    if (confirm('Excluir esta pessoa e todos os lançamentos dela?')) {
      state.people = state.people.filter((p) => p.id !== pId);
      state.transactions = state.transactions.filter((t) => t.personId !== pId);
      saveState();
      renderAll();
      showToast('Pessoa removida.');
    }
  }
});

// Ajustes & Backup
document.getElementById('saveSettingsBtn').addEventListener('click', () => {
  const day = Math.min(28, Math.max(1, Number(document.getElementById('closingDayInput').value) || 2));
  state.settings.closingDay = day;
  // Recalcula o mês de todos os lançamentos de cartão
  state.transactions.forEach((tx) => {
    if (tx.type === 'expense' && tx.paymentMethod === 'card' && !tx.installmentLabel) {
      tx.billingMonth = computeTargetMonth(tx.date, tx.paymentMethod, tx.type);
    }
  });
  saveState();
  renderAll();
  showToast(`Fechamento atualizado para o dia ${day}.`);
});

document.getElementById('exportJsonBtn').addEventListener('click', () => {
  const blob = new Blob([JSON.stringify(state, null, 2)], { type: 'application/json' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `backup-cartao-e-grana-${getTodayISO()}.json`;
  a.click();
  URL.revokeObjectURL(url);
  showToast('Backup exportado!');
});

document.getElementById('importJsonInput').addEventListener('change', (e) => {
  const file = e.target.files[0];
  if (!file) return;
  const reader = new FileReader();
  reader.onload = () => {
    try {
      const parsed = JSON.parse(reader.result);
      if (!Array.isArray(parsed.people) || !Array.isArray(parsed.transactions)) {
        throw new Error('Formato inválido');
      }
      state = parsed;
      saveState();
      renderAll();
      showToast('Backup importado com sucesso!');
    } catch {
      alert('Arquivo de backup inválido.');
    }
  };
  reader.readAsText(file);
  e.target.value = '';
});

document.getElementById('resetAllBtn').addEventListener('click', () => {
  if (confirm('Tem certeza? Isso apagará todos os dados salvos neste celular.')) {
    state = createDefaultState();
    saveState();
    renderAll();
    showToast('Dados resetados.');
  }
});

// Registro do Service Worker (PWA)
if ('serviceWorker' in navigator) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('./sw.js').catch(() => {});
  });
}

renderAll();
