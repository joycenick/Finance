const STORAGE_KEY = 'cartao_grana_state_v1';
const MONTHS = ['Jan', 'Fev', 'Mar', 'Abr', 'Mai', 'Jun', 'Jul', 'Ago', 'Set', 'Out', 'Nov', 'Dez'];

function currentMonthKey() {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
}

function defaultState() {
  return {
    activeTab: 'home',
    viewMonth: currentMonthKey(),
    closingDay: 10,
    people: [{ id: 'eu', name: 'Eu' }],
    transactions: []
  };
}

let state = loadState();

function loadState() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    return raw ? { ...defaultState(), ...JSON.parse(raw) } : defaultState();
  } catch {
    return defaultState();
  }
}

function saveState() {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
}

function formatBRL(value) {
  return Number(value || 0).toLocaleString('pt-BR', { style: 'currency', currency: 'BRL' });
}

function shiftMonth(delta) {
  const [y, m] = state.viewMonth.split('-').map(Number);
  const d = new Date(y, m - 1 + delta, 1);
  state.viewMonth = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
  saveState();
  renderAll();
}

function monthTransactions() {
  return state.transactions.filter((t) => t.month === state.viewMonth);
}

function renderHome() {
  const el = document.getElementById('view-home');
  const txs = monthTransactions();
  const income = txs.filter((t) => t.type === 'income').reduce((s, t) => s + t.amount, 0);
  const expense = txs.filter((t) => t.type === 'expense').reduce((s, t) => s + t.amount, 0);

  el.innerHTML = `
    <div class="card">
      <div class="muted">Saldo pessoal do mês</div>
      <h2>${formatBRL(income - expense)}</h2>
      <div class="grid-2">
        <div><span class="muted">Entradas:</span> <strong>${formatBRL(income)}</strong></div>
        <div><span class="muted">Saídas:</span> <strong>${formatBRL(expense)}</strong></div>
      </div>
    </div>
    <div class="grid-2">
      <div class="card"><div class="muted">Gasto no cartão</div><strong>${formatBRL(expense)}</strong></div>
      <div class="card"><div class="muted">Lançamentos</div><strong>${txs.length}</strong></div>
    </div>
    <div class="panel">
      <h3>Lançamentos</h3>
      ${txs.length ? txs.map((t) => `
        <div class="row">
          <div>
            <strong>${escapeHtml(t.title)}</strong>
            <div class="muted">${escapeHtml(personName(t.personId))}</div>
          </div>
          <strong>${t.type === 'income' ? '+' : '-'}${formatBRL(t.amount)}</strong>
        </div>
      `).join('') : '<p class="muted">Nenhum lançamento neste mês. Use o botão +.</p>'}
    </div>
  `;
}

function renderMetrics() {
  const el = document.getElementById('view-metrics');
  const txs = monthTransactions();
  const byPerson = state.people.map((p) => {
    const total = txs
      .filter((t) => t.personId === p.id && t.type === 'expense')
      .reduce((s, t) => s + t.amount, 0);
    return { name: p.name, total };
  });

  el.innerHTML = `
    <div class="panel">
      <h3>Métricas do mês</h3>
      ${byPerson.map((item) => `
        <div class="row">
          <span>${escapeHtml(item.name)}</span>
          <strong>${formatBRL(item.total)}</strong>
        </div>
      `).join('')}
    </div>
  `;
}

function renderPeople() {
  const el = document.getElementById('view-people');
  el.innerHTML = `
    <div class="panel">
      <h3>Pessoas</h3>
      <form id="addPersonForm" class="row" style="border-bottom:0;padding-top:0">
        <input type="text" id="personNameInput" placeholder="Nome da pessoa" required style="flex:1;padding:10px;border-radius:10px;border:1px solid var(--border);background:var(--bg);color:var(--text)" />
        <button type="submit" class="btn primary">Adicionar</button>
      </form>
      ${state.people.map((p) => `
        <div class="row">
          <span>${escapeHtml(p.name)}</span>
          ${p.id !== 'eu' ? `<button type="button" class="btn" data-remove-person="${p.id}">Remover</button>` : '<span class="muted">Principal</span>'}
        </div>
      `).join('')}
    </div>
  `;

  document.getElementById('addPersonForm').addEventListener('submit', (e) => {
    e.preventDefault();
    const input = document.getElementById('personNameInput');
    const name = input.value.trim();
    if (!name) return;
    state.people.push({ id: `p_${Date.now()}`, name });
    saveState();
    renderAll();
  });

  el.querySelectorAll('[data-remove-person]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const id = btn.dataset.removePerson;
      state.people = state.people.filter((p) => p.id !== id);
      saveState();
      renderAll();
    });
  });
}

function renderSettings() {
  const el = document.getElementById('view-settings');
  el.innerHTML = `
    <div class="panel">
      <h3>Ajustes</h3>
      <div class="row">
        <label for="closingDayInput">Dia de fecho do cartão</label>
        <input type="number" id="closingDayInput" min="1" max="31" value="${state.closingDay}" style="width:84px;padding:8px;border-radius:8px;border:1px solid var(--border);background:var(--bg);color:var(--text)" />
      </div>
      <div class="row" style="border-bottom:0;flex-wrap:wrap;justify-content:flex-start">
        <button type="button" class="btn primary" id="exportJsonBtn">Exportar JSON</button>
        <label class="btn">
          Importar JSON
          <input type="file" id="importJsonInput" accept="application/json" hidden />
        </label>
        <button type="button" class="btn" id="resetDataBtn">Limpar tudo</button>
      </div>
    </div>
  `;

  document.getElementById('closingDayInput').addEventListener('change', (e) => {
    state.closingDay = Math.min(31, Math.max(1, Number(e.target.value) || 10));
    saveState();
  });

  document.getElementById('exportJsonBtn').addEventListener('click', () => {
    const blob = new Blob([JSON.stringify(state, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `finance-backup-${state.viewMonth}.json`;
    a.click();
    URL.revokeObjectURL(url);
  });

  document.getElementById('importJsonInput').addEventListener('change', async (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const parsed = JSON.parse(await file.text());
      state = { ...defaultState(), ...parsed };
      saveState();
      renderAll();
    } catch {
      alert('Ficheiro JSON inválido.');
    }
  });

  document.getElementById('resetDataBtn').addEventListener('click', () => {
    if (!confirm('Apagar todos os dados locais?')) return;
    state = defaultState();
    saveState();
    renderAll();
  });
}

function personName(id) {
  return state.people.find((p) => p.id === id)?.name || 'Eu';
}

function escapeHtml(str) {
  return String(str).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}

function setActiveTab(tab) {
  state.activeTab = tab;
  document.querySelectorAll('.nav-btn').forEach((btn) => {
    btn.classList.toggle('active', btn.dataset.tab === tab);
  });
  document.querySelectorAll('.view').forEach((view) => {
    view.classList.toggle('active', view.dataset.view === tab);
  });
}

function syncPeopleSelect() {
  const select = document.getElementById('txPersonSelect');
  if (!select) return;
  select.innerHTML = state.people.map((p) => `<option value="${p.id}">${escapeHtml(p.name)}</option>`).join('');
}

function renderAll() {
  const [y, m] = state.viewMonth.split('-').map(Number);
  document.getElementById('monthLabel').textContent = `${MONTHS[(m - 1 + 12) % 12]}/${y}`;
  syncPeopleSelect();
  renderHome();
  renderMetrics();
  renderPeople();
  renderSettings();
  setActiveTab(state.activeTab);
}

document.querySelectorAll('.nav-btn').forEach((btn) => {
  btn.addEventListener('click', () => setActiveTab(btn.dataset.tab));
});

document.getElementById('prevMonth').addEventListener('click', () => shiftMonth(-1));
document.getElementById('nextMonth').addEventListener('click', () => shiftMonth(1));

const dialog = document.getElementById('txDialog');
document.getElementById('fabAdd').addEventListener('click', () => {
  syncPeopleSelect();
  dialog.showModal();
});
document.getElementById('closeDialog').addEventListener('click', () => dialog.close());

document.getElementById('txForm').addEventListener('submit', (e) => {
  e.preventDefault();
  const data = new FormData(e.target);
  state.transactions.unshift({
    id: `tx_${Date.now()}`,
    month: state.viewMonth,
    title: String(data.get('title') || '').trim(),
    amount: Number(data.get('amount') || 0),
    type: String(data.get('type') || 'expense'),
    personId: String(data.get('personId') || 'eu')
  });
  saveState();
  e.target.reset();
  dialog.close();
  renderAll();
});

renderAll();
