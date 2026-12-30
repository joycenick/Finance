const STORAGE_KEY = 'cartao_grana_state_v1';
const MONTHS = ['Jan', 'Fev', 'Mar', 'Abr', 'Mai', 'Jun', 'Jul', 'Ago', 'Set', 'Out', 'Nov', 'Dez'];
const DEFAULT_CATEGORIES = [
  'Mercado',
  'Alimentação',
  'Transporte',
  'Moradia',
  'Saúde',
  'Lazer',
  'Salário / Recebimentos',
  'Outros'
];

function addMonthsToDateISO(isoDate, monthsToAdd) {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(isoDate || '');
  if (!match) return '2026-01-01';
  const year = Number(match[1]);
  const monthIdx = Number(match[2]) - 1;
  const day = Number(match[3]);

  const targetFirst = new Date(year, monthIdx + monthsToAdd, 1);
  const targetYear = targetFirst.getFullYear();
  const targetMonthIdx = targetFirst.getMonth();
  const lastDayOfTargetMonth = new Date(targetYear, targetMonthIdx + 1, 0).getDate();
  const clampedDay = Math.min(day, lastDayOfTargetMonth);

  return `${targetYear}-${String(targetMonthIdx + 1).padStart(2, '0')}-${String(clampedDay).padStart(2, '0')}`;
}

function compareMonthKey(a, b) {
  return String(a || '').localeCompare(String(b || ''));
}

class FinanceStorage {
  static currentMonthKey() {
    const d = new Date();
    return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
  }

  static todayISOForMonth(monthKey) {
    const now = new Date();
    const todayKey = `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`;
    if (monthKey === todayKey) {
      return now.toISOString().slice(0, 10);
    }
    return `${monthKey}-01`;
  }

  static defaultState() {
    return {
      activeTab: 'home',
      viewMonth: FinanceStorage.currentMonthKey(),
      closingDay: 10,
      people: [{ id: 'eu', name: 'Eu' }],
      categories: [...DEFAULT_CATEGORIES],
      transactions: []
    };
  }

  static load() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (!raw) return FinanceStorage.defaultState();

      const parsed = JSON.parse(raw);
      const categories =
        Array.isArray(parsed.categories) && parsed.categories.length
          ? parsed.categories
          : [...DEFAULT_CATEGORIES];

      const people =
        Array.isArray(parsed.people) && parsed.people.length
          ? parsed.people
          : [{ id: 'eu', name: 'Eu' }];

      const transactions = Array.isArray(parsed.transactions)
        ? parsed.transactions.map((t, idx) => ({
            ...t,
            id: t.id || `tx_legacy_${idx}_${t.month || ''}`,
            date: t.date || `${t.month || FinanceStorage.currentMonthKey()}-01`,
            month: (t.date || t.month || FinanceStorage.currentMonthKey()).slice(0, 7),
            category: t.category || 'Outros',
            isFixed: Boolean(t.isFixed),
            fixedEndMonth: t.fixedEndMonth || null,
            installmentGroupId: t.installmentGroupId || null,
            installmentIndex: t.installmentIndex || null,
            installmentTotal: t.installmentTotal || null
          }))
        : [];

      return {
        ...FinanceStorage.defaultState(),
        ...parsed,
        categories,
        people,
        transactions
      };
    } catch {
      return FinanceStorage.defaultState();
    }
  }

  static save(state) {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
  }

  static exportJson(state) {
    const blob = new Blob([JSON.stringify(state, null, 2)], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `finance-backup-${state.viewMonth}.json`;
    a.click();
    URL.revokeObjectURL(url);
  }

  static async importJson(file, fallbackState) {
    const parsed = JSON.parse(await file.text());
    const nextState = { ...FinanceStorage.defaultState(), ...fallbackState, ...parsed };
    if (!Array.isArray(nextState.categories) || !nextState.categories.length) {
      nextState.categories = [...DEFAULT_CATEGORIES];
    }
    if (!Array.isArray(nextState.people) || !nextState.people.length) {
      nextState.people = [{ id: 'eu', name: 'Eu' }];
    }
    if (!Array.isArray(nextState.transactions)) {
      nextState.transactions = [];
    } else {
      nextState.transactions = nextState.transactions.map((t, idx) => ({
        ...t,
        id: t.id || `tx_imp_${idx}`,
        month: (t.date || t.month || FinanceStorage.currentMonthKey()).slice(0, 7),
        isFixed: Boolean(t.isFixed)
      }));
    }
    return nextState;
  }
}

class FinanceViews {
  constructor(app) {
    this.app = app;
  }

  static formatBRL(value) {
    return Number(value || 0).toLocaleString('pt-BR', {
      style: 'currency',
      currency: 'BRL'
    });
  }

  static formatDateBR(isoDate) {
    if (!isoDate || !/^\d{4}-\d{2}-\d{2}$/.test(isoDate)) return '--/--/----';
    const [y, m, d] = isoDate.split('-');
    return `${d}/${m}/${y}`;
  }

  static escapeHtml(str) {
    return String(str).replace(/[&<>"']/g, (c) => ({
      '&': '&amp;',
      '<': '&lt;',
      '>': '&gt;',
      '"': '&quot;',
      "'": '&#39;'
    }[c]));
  }

  personName(id) {
    return this.app.state.people.find((p) => p.id === id)?.name || 'Eu';
  }

  renderHome() {
    const el = document.getElementById('view-home');
    if (!el) return;

    const txs = this.app.monthTransactions();
    const income = txs.filter((t) => t.type === 'income').reduce((s, t) => s + t.amount, 0);
    const expense = txs.filter((t) => t.type === 'expense').reduce((s, t) => s + t.amount, 0);
    const fixedExpense = txs
      .filter((t) => t.type === 'expense' && t.isFixed)
      .reduce((s, t) => s + t.amount, 0);
    const installmentExpense = txs
      .filter((t) => t.type === 'expense' && !t.isFixed && t.installmentTotal > 1)
      .reduce((s, t) => s + t.amount, 0);

    el.innerHTML = `
      <div class="card">
        <div class="muted">Saldo pessoal do mês</div>
        <h2>${FinanceViews.formatBRL(income - expense)}</h2>
        <div class="grid-2">
          <div><span class="muted">Entradas:</span> <strong>${FinanceViews.formatBRL(income)}</strong></div>
          <div><span class="muted">Saídas:</span> <strong>${FinanceViews.formatBRL(expense)}</strong></div>
        </div>
      </div>
      <div class="grid-2">
        <div class="card"><div class="muted">Fixos (saídas)</div><strong>${FinanceViews.formatBRL(fixedExpense)}</strong></div>
        <div class="card"><div class="muted">Parcelas (saídas)</div><strong>${FinanceViews.formatBRL(installmentExpense)}</strong></div>
      </div>
      <div class="panel">
        <h3>Lançamentos</h3>
        ${
          txs.length
            ? txs
                .map((t) => {
                  const displayDate = t.isFixed ? `${this.app.state.viewMonth}-${t.date.slice(8, 10) || '01'}` : t.date;
                  const parcelBadge =
                    !t.isFixed && t.installmentTotal > 1
                      ? `<span class="badge parcel">${t.installmentIndex}/${t.installmentTotal}</span>`
                      : '';
                  const fixedBadge = t.isFixed ? '<span class="badge">Fixo</span>' : '';

                  return `
          <div class="row">
            <div>
              <strong>${FinanceViews.escapeHtml(t.title)}</strong>
              ${fixedBadge}
              ${parcelBadge}
              <div class="muted">${FinanceViews.formatDateBR(displayDate)} · ${FinanceViews.escapeHtml(t.category || 'Outros')} · ${FinanceViews.escapeHtml(this.personName(t.personId))}</div>
            </div>
            <div class="row-actions">
              <strong>${t.type === 'income' ? '+' : '-'}${FinanceViews.formatBRL(t.amount)}</strong>
              <button type="button" class="btn btn-sm" data-edit-tx="${FinanceViews.escapeHtml(t.id)}" aria-label="Editar lançamento">Editar</button>
              <button type="button" class="btn btn-sm" data-remove-tx="${FinanceViews.escapeHtml(t.id)}" aria-label="Remover lançamento">Excluir</button>
            </div>
          </div>
        `;
                })
                .join('')
            : '<p class="muted">Nenhum lançamento neste mês. Use o botão +.</p>'
        }
      </div>
    `;

    el.querySelectorAll('[data-edit-tx]').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.app.openEditTransaction(btn.dataset.editTx);
      });
    });

    el.querySelectorAll('[data-remove-tx]').forEach((btn) => {
      btn.addEventListener('click', () => {
        this.app.removeTransaction(btn.dataset.removeTx);
      });
    });
  }

  renderMetrics() {
    const el = document.getElementById('view-metrics');
    if (!el) return;

    const txs = this.app.monthTransactions();
    const byPerson = this.app.state.people.map((p) => {
      const total = txs
        .filter((t) => t.personId === p.id && t.type === 'expense')
        .reduce((s, t) => s + t.amount, 0);
      return { name: p.name, total };
    });

    const byCategory = this.app.state.categories
      .map((cat) => {
        const total = txs
          .filter((t) => (t.category || 'Outros') === cat && t.type === 'expense')
          .reduce((s, t) => s + t.amount, 0);
        return { name: cat, total };
      })
      .filter((item) => item.total > 0);

    const fixedTotal = txs.filter((t) => t.type === 'expense' && t.isFixed).reduce((s, t) => s + t.amount, 0);
    const installmentTotal = txs
      .filter((t) => t.type === 'expense' && !t.isFixed && t.installmentTotal > 1)
      .reduce((s, t) => s + t.amount, 0);
    const singleTotal = txs
      .filter((t) => t.type === 'expense' && !t.isFixed && !(t.installmentTotal > 1))
      .reduce((s, t) => s + t.amount, 0);

    el.innerHTML = `
      <div class="panel">
        <h3>Perfil das saídas</h3>
        <div class="row">
          <span>Fixos</span>
          <strong>${FinanceViews.formatBRL(fixedTotal)}</strong>
        </div>
        <div class="row">
          <span>Parcelamentos</span>
          <strong>${FinanceViews.formatBRL(installmentTotal)}</strong>
        </div>
        <div class="row">
          <span>Avulsos</span>
          <strong>${FinanceViews.formatBRL(singleTotal)}</strong>
        </div>
      </div>
      <div class="panel">
        <h3>Gastos por pessoa</h3>
        ${byPerson
          .map(
            (item) => `
          <div class="row">
            <span>${FinanceViews.escapeHtml(item.name)}</span>
            <strong>${FinanceViews.formatBRL(item.total)}</strong>
          </div>
        `
          )
          .join('')}
      </div>
      <div class="panel">
        <h3>Gastos por categoria</h3>
        ${
          byCategory.length
            ? byCategory
                .map(
                  (item) => `
          <div class="row">
            <span>${FinanceViews.escapeHtml(item.name)}</span>
            <strong>${FinanceViews.formatBRL(item.total)}</strong>
          </div>
        `
                )
                .join('')
            : '<p class="muted">Sem saídas categorizadas neste mês.</p>'
        }
      </div>
    `;
  }

  renderPeople() {
    const el = document.getElementById('view-people');
    if (!el) return;

    el.innerHTML = `
      <div class="panel">
        <h3>Pessoas</h3>
        <form id="addPersonForm" class="row" style="border-bottom:0;padding-top:0">
          <input type="text" id="personNameInput" placeholder="Nome da pessoa" required style="flex:1;padding:10px;border-radius:10px;border:1px solid var(--border);background:var(--bg);color:var(--text)" />
          <button type="submit" class="btn primary">Adicionar</button>
        </form>
        ${this.app.state.people
          .map(
            (p) => `
          <div class="row">
            <span>${FinanceViews.escapeHtml(p.name)}</span>
            ${
              p.id !== 'eu'
                ? `<button type="button" class="btn" data-remove-person="${p.id}">Remover</button>`
                : '<span class="muted">Principal</span>'
            }
          </div>
        `
          )
          .join('')}
      </div>
    `;

    document.getElementById('addPersonForm')?.addEventListener('submit', (e) => {
      e.preventDefault();
      const input = document.getElementById('personNameInput');
      const name = input?.value.trim();
      if (!name) return;
      this.app.state.people.push({ id: `p_${Date.now()}`, name });
      this.app.persistAndRender();
    });

    el.querySelectorAll('[data-remove-person]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const id = btn.dataset.removePerson;
        this.app.state.people = this.app.state.people.filter((p) => p.id !== id);
        this.app.persistAndRender();
      });
    });
  }

  renderSettings() {
    const el = document.getElementById('view-settings');
    if (!el) return;

    el.innerHTML = `
      <div class="panel">
        <h3>Ajustes</h3>
        <div class="row">
          <label for="closingDayInput">Dia de fecho do cartão</label>
          <input type="number" id="closingDayInput" min="1" max="31" value="${this.app.state.closingDay}" style="width:84px;padding:8px;border-radius:8px;border:1px solid var(--border);background:var(--bg);color:var(--text)" />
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

      <div class="panel">
        <h3>Categorias</h3>
        <form id="addCategoryForm" class="row" style="border-bottom:0;padding-top:0">
          <input type="text" id="categoryNameInput" placeholder="Nova categoria (ex.: Assinaturas)" required style="flex:1;padding:10px;border-radius:10px;border:1px solid var(--border);background:var(--bg);color:var(--text)" />
          <button type="submit" class="btn primary">Cadastrar</button>
        </form>
        ${this.app.state.categories
          .map(
            (cat) => `
          <div class="row">
            <span>${FinanceViews.escapeHtml(cat)}</span>
            ${
              cat !== 'Outros'
                ? `<button type="button" class="btn" data-remove-category="${FinanceViews.escapeHtml(cat)}">Remover</button>`
                : '<span class="muted">Padrão</span>'
            }
          </div>
        `
          )
          .join('')}
      </div>
    `;

    document.getElementById('closingDayInput')?.addEventListener('change', (e) => {
      this.app.state.closingDay = Math.min(31, Math.max(1, Number(e.target.value) || 10));
      FinanceStorage.save(this.app.state);
    });

    document.getElementById('addCategoryForm')?.addEventListener('submit', (e) => {
      e.preventDefault();
      const input = document.getElementById('categoryNameInput');
      const name = input?.value.trim();
      if (!name) return;
      const exists = this.app.state.categories.some((c) => c.toLowerCase() === name.toLowerCase());
      if (!exists) {
        this.app.state.categories.push(name);
        this.app.persistAndRender();
      }
      if (input) input.value = '';
    });

    el.querySelectorAll('[data-remove-category]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const cat = btn.dataset.removeCategory;
        this.app.state.categories = this.app.state.categories.filter((c) => c !== cat);
        this.app.state.transactions = this.app.state.transactions.map((t) =>
          t.category === cat ? { ...t, category: 'Outros' } : t
        );
        this.app.persistAndRender();
      });
    });

    document.getElementById('exportJsonBtn')?.addEventListener('click', () => {
      FinanceStorage.exportJson(this.app.state);
    });

    document.getElementById('importJsonInput')?.addEventListener('change', async (e) => {
      const file = e.target.files?.[0];
      if (!file) return;
      try {
        this.app.state = await FinanceStorage.importJson(file, this.app.state);
        this.app.persistAndRender();
      } catch {
        alert('Ficheiro JSON inválido.');
      }
    });

    document.getElementById('resetDataBtn')?.addEventListener('click', () => {
      if (!confirm('Apagar todos os dados locais?')) return;
      this.app.state = FinanceStorage.defaultState();
      this.app.persistAndRender();
    });
  }
}

class FinanceApp {
  constructor() {
    this.state = FinanceStorage.load();
    this.views = new FinanceViews(this);
    this.dialog = document.getElementById('txDialog');
    this.form = document.getElementById('txForm');
    this.dialogTitle = document.getElementById('txDialogTitle');
    this.idInput = document.getElementById('txIdInput');
    this.titleInput = document.getElementById('txTitleInput');
    this.amountInput = document.getElementById('txAmountInput');
    this.dateInput = document.getElementById('txDateInput');
    this.typeSelect = document.getElementById('txTypeSelect');
    this.categorySelect = document.getElementById('txCategorySelect');
    this.personSelect = document.getElementById('txPersonSelect');
    this.fixedInput = document.getElementById('txFixedInput');
    this.installmentsBox = document.getElementById('installmentsBox');
    this.installmentInput = document.getElementById('txInstallmentInput');
    this.installmentsCountWrap = document.getElementById('installmentsCountWrap');
    this.installmentsCountInput = document.getElementById('txInstallmentsCountInput');
  }

  init() {
    this.bindEvents();
    this.renderAll();
  }

  persistAndRender() {
    FinanceStorage.save(this.state);
    this.renderAll();
  }

  syncModalRuleVisibility(isEditing = false) {
    const isFixed = Boolean(this.fixedInput?.checked);
    const isParcel = Boolean(this.installmentInput?.checked);

    if (this.installmentsBox) {
      this.installmentsBox.classList.toggle('hidden', isEditing || isFixed);
    }
    if (this.installmentsCountWrap) {
      this.installmentsCountWrap.classList.toggle('hidden', isEditing || isFixed || !isParcel);
    }
  }

  openNewTransaction() {
    this.syncSelects();
    this.form?.reset();
    if (this.idInput) this.idInput.value = '';
    if (this.dialogTitle) this.dialogTitle.textContent = 'Novo lançamento';
    if (this.dateInput) this.dateInput.value = FinanceStorage.todayISOForMonth(this.state.viewMonth);
    if (this.typeSelect) this.typeSelect.value = 'expense';
    if (this.fixedInput) this.fixedInput.checked = false;
    if (this.installmentInput) this.installmentInput.checked = false;
    if (this.installmentsCountInput) this.installmentsCountInput.value = '2';
    this.syncModalRuleVisibility(false);
    this.dialog?.showModal();
  }

  openEditTransaction(id) {
    const tx = this.state.transactions.find((t) => t.id === id);
    if (!tx) return;

    this.syncSelects();
    if (this.idInput) this.idInput.value = tx.id;
    if (this.dialogTitle) this.dialogTitle.textContent = 'Editar lançamento';
    if (this.titleInput) this.titleInput.value = tx.title || '';
    if (this.amountInput) this.amountInput.value = tx.amount ?? '';
    if (this.dateInput) this.dateInput.value = tx.date || FinanceStorage.todayISOForMonth(this.state.viewMonth);
    if (this.typeSelect) this.typeSelect.value = tx.type || 'expense';
    if (this.categorySelect) this.categorySelect.value = tx.category || 'Outros';
    if (this.personSelect) this.personSelect.value = tx.personId || 'eu';
    if (this.fixedInput) this.fixedInput.checked = Boolean(tx.isFixed);
    if (this.installmentInput) this.installmentInput.checked = false;
    this.syncModalRuleVisibility(true);
    this.dialog?.showModal();
  }

  removeTransaction(id) {
    const tx = this.state.transactions.find((t) => t.id === id);
    if (!tx) return;

    if (tx.installmentGroupId && tx.installmentTotal > 1) {
      const removeAll = confirm(
        'Este lançamento faz parte de um parcelamento. Clique OK para excluir TODAS as parcelas ou Cancelar para excluir só esta.'
      );
      if (removeAll) {
        this.state.transactions = this.state.transactions.filter(
          (t) => t.installmentGroupId !== tx.installmentGroupId
        );
      } else {
        this.state.transactions = this.state.transactions.filter((t) => t.id !== id);
      }
      this.persistAndRender();
      return;
    }

    if (!confirm('Remover este lançamento?')) return;
    this.state.transactions = this.state.transactions.filter((t) => t.id !== id);
    this.persistAndRender();
  }

  monthTransactions() {
    const currentMonth = this.state.viewMonth;

    const fixedTxs = this.state.transactions.filter((t) => {
      if (!t.isFixed) return false;
      const startMonth = (t.date || t.month || currentMonth).slice(0, 7);
      const afterStart = compareMonthKey(currentMonth, startMonth) >= 0;
      const beforeEnd = !t.fixedEndMonth || compareMonthKey(currentMonth, t.fixedEndMonth) <= 0;
      return afterStart && beforeEnd;
    });

    const nonFixedTxs = this.state.transactions.filter((t) => {
      if (t.isFixed) return false;
      const txMonth = (t.date || t.month || '').slice(0, 7);
      return txMonth === currentMonth;
    });

    return [...fixedTxs, ...nonFixedTxs];
  }

  shiftMonth(delta) {
    const [y, m] = this.state.viewMonth.split('-').map(Number);
    const d = new Date(y, m - 1 + delta, 1);
    this.state.viewMonth = `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}`;
    this.persistAndRender();
  }

  setActiveTab(tab) {
    this.state.activeTab = tab;
    document.querySelectorAll('.nav-btn').forEach((btn) => {
      btn.classList.toggle('active', btn.dataset.tab === tab);
    });
    document.querySelectorAll('.view').forEach((view) => {
      view.classList.toggle('active', view.dataset.view === tab);
    });
  }

  syncSelects() {
    if (this.personSelect) {
      this.personSelect.innerHTML = this.state.people
        .map((p) => `<option value="${p.id}">${FinanceViews.escapeHtml(p.name)}</option>`)
        .join('');
    }

    if (this.categorySelect) {
      this.categorySelect.innerHTML = this.state.categories
        .map((cat) => `<option value="${FinanceViews.escapeHtml(cat)}">${FinanceViews.escapeHtml(cat)}</option>`)
        .join('');
    }
  }

  renderAll() {
    const [y, m] = this.state.viewMonth.split('-').map(Number);
    const label = document.getElementById('monthLabel');
    if (label) {
      label.textContent = `${MONTHS[(m - 1 + 12) % 12]}/${y}`;
    }

    this.syncSelects();
    this.views.renderHome();
    this.views.renderMetrics();
    this.views.renderPeople();
    this.views.renderSettings();
    this.setActiveTab(this.state.activeTab);
  }

  bindEvents() {
    document.querySelectorAll('.nav-btn').forEach((btn) => {
      btn.addEventListener('click', () => this.setActiveTab(btn.dataset.tab));
    });

    document.getElementById('prevMonth')?.addEventListener('click', () => this.shiftMonth(-1));
    document.getElementById('nextMonth')?.addEventListener('click', () => this.shiftMonth(1));

    document.getElementById('fabAdd')?.addEventListener('click', () => this.openNewTransaction());
    document.getElementById('closeDialog')?.addEventListener('click', () => this.dialog?.close());

    this.fixedInput?.addEventListener('change', () => {
      if (this.fixedInput.checked && this.installmentInput) {
        this.installmentInput.checked = false;
      }
      this.syncModalRuleVisibility(Boolean(this.idInput?.value));
    });

    this.installmentInput?.addEventListener('change', () => {
      this.syncModalRuleVisibility(Boolean(this.idInput?.value));
    });

    this.form?.addEventListener('submit', (e) => {
      e.preventDefault();
      const editingId = String(this.idInput?.value || '').trim();
      const baseDate = String(this.dateInput?.value || FinanceStorage.todayISOForMonth(this.state.viewMonth));
      const isFixed = Boolean(this.fixedInput?.checked);
      const isParcel = !editingId && !isFixed && Boolean(this.installmentInput?.checked);
      const installmentsCount = isParcel
        ? Math.min(120, Math.max(2, Number(this.installmentsCountInput?.value) || 2))
        : 1;

      const basePayload = {
        title: String(this.titleInput?.value || '').trim(),
        amount: Number(this.amountInput?.value || 0),
        type: String(this.typeSelect?.value || 'expense'),
        category: String(this.categorySelect?.value || 'Outros'),
        personId: String(this.personSelect?.value || 'eu'),
        isFixed
      };

      if (editingId) {
        const monthValue = /^\d{4}-\d{2}-\d{2}$/.test(baseDate) ? baseDate.slice(0, 7) : this.state.viewMonth;
        this.state.transactions = this.state.transactions.map((t) =>
          t.id === editingId
            ? {
                ...t,
                ...basePayload,
                date: baseDate,
                month: monthValue,
                fixedEndMonth: isFixed ? t.fixedEndMonth || null : null
              }
            : t
        );
      } else if (isParcel) {
        const groupId = `grp_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
        const created = [];

        for (let i = 0; i < installmentsCount; i += 1) {
          const dateValue = addMonthsToDateISO(baseDate, i);
          created.push({
            id: `tx_${Date.now()}_${i}_${Math.random().toString(36).slice(2, 5)}`,
            ...basePayload,
            isFixed: false,
            date: dateValue,
            month: dateValue.slice(0, 7),
            installmentGroupId: groupId,
            installmentIndex: i + 1,
            installmentTotal: installmentsCount
          });
        }

        this.state.transactions.unshift(...created);
      } else {
        const monthValue = /^\d{4}-\d{2}-\d{2}$/.test(baseDate) ? baseDate.slice(0, 7) : this.state.viewMonth;
        this.state.transactions.unshift({
          id: `tx_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`,
          ...basePayload,
          date: baseDate,
          month: monthValue,
          fixedEndMonth: null,
          installmentGroupId: null,
          installmentIndex: null,
          installmentTotal: null
        });
      }

      this.persistAndRender();
      this.form.reset();
      this.dialog?.close();
    });
  }
}

const financeApp = new FinanceApp();
financeApp.init();
