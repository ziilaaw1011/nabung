(() => {
  const STORAGE_KEY = 'nazila_nabung_v1';

  const MONTH_NAMES = [
    'Januari', 'Februari', 'Maret', 'April', 'Mei', 'Juni',
    'Juli', 'Agustus', 'September', 'Oktober', 'November', 'Desember'
  ];

  function getTodayISO() {
    const now = new Date();
    const y = now.getFullYear();
    const m = String(now.getMonth() + 1).padStart(2, '0');
    const d = String(now.getDate()).padStart(2, '0');
    return `${y}-${m}-${d}`;
  }

  function getCurrentMonthLabel(offsetMonths = 0, closingDay = 25) {
    const now = new Date();
    const day = Number(closingDay) || 25;
    if (day <= 27) {
      // Payday-to-payday cycle, e.g. "25 Nov - 25 Des 2026"
      const baseMonthOffset = now.getDate() >= day ? 0 : -1;
      const start = new Date(now.getFullYear(), now.getMonth() + baseMonthOffset + offsetMonths, day);
      const end = new Date(start.getFullYear(), start.getMonth() + 1, day);
      const sMonth = MONTH_NAMES[start.getMonth()].slice(0, 3);
      const eMonth = MONTH_NAMES[end.getMonth()].slice(0, 3);
      if (start.getFullYear() === end.getFullYear()) {
        return `${day} ${sMonth} - ${day} ${eMonth} ${end.getFullYear()}`;
      }
      return `${day} ${sMonth} ${start.getFullYear()} - ${day} ${eMonth} ${end.getFullYear()}`;
    }
    const d = new Date(now.getFullYear(), now.getMonth() + offsetMonths, 1);
    return `${MONTH_NAMES[d.getMonth()]} ${d.getFullYear()}`;
  }

  function formatDateDisplay(isoStr) {
    if (!isoStr) return '-';
    const parts = isoStr.split('-');
    if (parts.length !== 3) return isoStr;
    const [y, m, d] = parts;
    const monthName = (MONTH_NAMES[parseInt(m, 10) - 1] || m).slice(0, 3);
    const dayNum = parseInt(d, 10) || d;
    return `${dayNum} ${monthName} ${y}`;
  }

  function formatTimeDisplay(ts) {
    if (!ts) return '';
    const d = new Date(Number(ts));
    if (isNaN(d.getTime())) return '';
    return `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;
  }

  function formatInputNumber(val, allowNegative = false) {
    const str = String(val ?? '').trim();
    if (!str) return '';
    const isNeg = allowNegative && str.startsWith('-');
    const digits = str.replace(/\D/g, '');
    if (!digits) return isNeg ? '-' : '';
    const formatted = Number(digits).toLocaleString('id-ID');
    return isNeg ? `-${formatted}` : formatted;
  }

  function parseInputNumber(val) {
    if (typeof val === 'number') return val;
    const str = String(val ?? '').trim();
    if (!str) return 0;
    const isNeg = str.startsWith('-');
    const digits = str.replace(/\D/g, '');
    if (!digits) return 0;
    const num = Number(digits);
    return isNeg ? -num : num;
  }

  function formatRupiah(amount) {
    const num = Math.round(Number(amount) || 0);
    const sign = num < 0 ? '-' : '';
    const abs = Math.abs(num).toLocaleString('id-ID');
    return `${sign}Rp ${abs}`;
  }

  function createDefaultState() {
    return {
      title: 'NAZILA NABUNG CUY!!!!',
      target: 50000000,
      closingDay: 25,
      currentPeriod: getCurrentMonthLabel(0, 25),
      lastUpdated: getTodayISO(),
      accounts: [
        { id: 'acc_bca', name: 'BCA', group: 'liquid', color: '#bfdbfe', darkText: false, carriedBalance: 0 },
        { id: 'acc_seabank', name: 'SeaBank', group: 'liquid', color: '#fed7aa', darkText: false, carriedBalance: 0 },
        { id: 'acc_ewallet', name: 'E-Wallet / Cash', group: 'liquid', color: '#fef08a', darkText: false, carriedBalance: 0 },
        { id: 'acc_nonliquid', name: 'Tabungan Non-Liquid', group: 'nonliquid', color: '#bbf7d0', darkText: false, carriedBalance: 0 }
      ],
      transactions: [],
      history: [],
      customBoards: []
    };
  }

  let state = loadState();
  let activeCustomBoardId = null;
  let editingCustomBoardId = null;

  function loadState() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (!raw) return createDefaultState();
      const parsed = JSON.parse(raw);
      if (!parsed.accounts || !Array.isArray(parsed.accounts)) {
        return createDefaultState();
      }
      return {
        ...createDefaultState(),
        ...parsed,
        transactions: Array.isArray(parsed.transactions) ? parsed.transactions : [],
        history: Array.isArray(parsed.history) ? parsed.history : [],
        customBoards: Array.isArray(parsed.customBoards) ? parsed.customBoards : []
      };
    } catch {
      return createDefaultState();
    }
  }

  // IndexedDB fallback for browsers that isolate/clear file:// localStorage on refresh
  function openIDB() {
    return new Promise((resolve, reject) => {
      if (!window.indexedDB) return reject(new Error('No IndexedDB'));
      const req = indexedDB.open('NazilaNabungDB', 1);
      req.onupgradeneeded = () => {
        if (!req.result.objectStoreNames.contains('appState')) {
          req.result.createObjectStore('appState');
        }
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error);
    });
  }

  async function idbSave(data) {
    try {
      const db = await openIDB();
      const tx = db.transaction('appState', 'readwrite');
      tx.objectStore('appState').put(data, STORAGE_KEY);
    } catch {
      // Ignore if IndexedDB unavailable
    }
  }

  async function idbLoad() {
    try {
      const db = await openIDB();
      return await new Promise((resolve) => {
        const tx = db.transaction('appState', 'readonly');
        const req = tx.objectStore('appState').get(STORAGE_KEY);
        req.onsuccess = () => resolve(req.result || null);
        req.onerror = () => resolve(null);
      });
    } catch {
      return null;
    }
  }

  function saveState(skipCloud = false) {
    state.lastUpdated = getLatestDate();
    state._savedAt = Date.now();
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
    } catch {
      // Fallback handled by IndexedDB
    }
    idbSave(state);
    if (!skipCloud) {
      pushStateToCloud();
    }
  }

  function getLatestDate() {
    if (state.transactions.length === 0) return getTodayISO();
    return state.transactions.reduce((max, tx) => (tx.date > max ? tx.date : max), state.transactions[0].date);
  }

  // Calculate current balances and monthly totals
  function computeSummary() {
    const accountStats = {};
    state.accounts.forEach((acc) => {
      accountStats[acc.id] = {
        ...acc,
        monthIncome: 0,
        monthExpense: 0,
        currentBalance: Number(acc.carriedBalance) || 0
      };
    });

    let totalMonthIncome = 0;
    let totalMonthExpense = 0;

    state.transactions.forEach((tx) => {
      const amt = Number(tx.amount) || 0;
      if (tx.type === 'transfer') {
        const fromAcc = accountStats[tx.fromAccountId];
        const toAcc = accountStats[tx.toAccountId];
        if (fromAcc) fromAcc.currentBalance -= amt;
        if (toAcc) toAcc.currentBalance += amt;
        return;
      }
      const acc = accountStats[tx.accountId];
      if (tx.type === 'income') {
        totalMonthIncome += amt;
        if (acc) {
          acc.monthIncome += amt;
          acc.currentBalance += amt;
        }
      } else {
        totalMonthExpense += amt;
        if (acc) {
          acc.monthExpense += amt;
          acc.currentBalance -= amt;
        }
      }
    });

    let liquidTotal = 0;
    let nonLiquidTotal = 0;
    Object.values(accountStats).forEach((acc) => {
      if (acc.group === 'liquid') liquidTotal += acc.currentBalance;
      else nonLiquidTotal += acc.currentBalance;
    });

    const totalAssets = liquidTotal + nonLiquidTotal;
    const target = Number(state.target) || 0;
    const progressPct = target > 0 ? Math.max(0, (totalAssets / target) * 100) : 0;

    return {
      accountStats,
      liquidTotal,
      nonLiquidTotal,
      totalAssets,
      totalMonthIncome,
      totalMonthExpense,
      netMonth: totalMonthIncome - totalMonthExpense,
      progressPct
    };
  }

  // Toast helper
  let toastTimer = null;
  function showToast(message) {
    const el = document.getElementById('toast');
    el.textContent = message;
    el.classList.remove('hidden');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => el.classList.add('hidden'), 2800);
  }

  // Check if today has reached payday / closing day (e.g. tgl 25) or end of month
  function checkEndOfMonthBanner() {
    const now = new Date();
    const day = now.getDate();
    const closingDay = Number(state.closingDay) || 25;
    const tomorrow = new Date(now.getFullYear(), now.getMonth(), day + 1);
    const isLastDayOfMonth = tomorrow.getDate() === 1;
    const banner = document.getElementById('closingBanner');

    if (day >= closingDay || isLastDayOfMonth) {
      banner.classList.remove('hidden');
      const badgeEl = banner.querySelector('.closing-badge');
      if (badgeEl) badgeEl.textContent = `📅 Siklus Tgl ${closingDay}`;
      document.getElementById('closingBannerTitle').textContent =
        `Sudah tanggal ${day} (${formatDateDisplay(getTodayISO())}) — waktunya gajian / tutup buku nih!`;
      document.getElementById('closingBannerDesc').textContent =
        `Periode "${state.currentPeriod}" bisa ditutup sekarang supaya halaman bulan baru bersih, tapi saldo BCA, SeaBank, & akun lainnya tetap terakumulasi.`;
    } else {
      banner.classList.add('hidden');
    }
  }

  function renderHeroForMain(summary) {
    document.getElementById('appTitle').textContent = state.title;
    document.querySelector('.hero-subtitle').textContent = 'Catatan keuangan otomatis, rapi per bulan, saldo terakumulasi';
    document.getElementById('lastUpdateText').textContent = formatDateDisplay(getLatestDate());
    document.getElementById('activePeriodBadge').textContent = `Periode: ${state.currentPeriod}`;
    document.getElementById('targetAmountText').textContent = formatRupiah(state.target);

    const pctFixed = summary.progressPct.toFixed(2).replace('.', ',');
    document.getElementById('progressPercentText').textContent = `${pctFixed}%`;
    document.getElementById('progressBarFill').style.width = `${Math.min(100, summary.progressPct)}%`;

    const highlightLabel = document.querySelector('.kpi-card-highlight .kpi-label');
    if (highlightLabel) highlightLabel.textContent = 'Total Assets Value';
    document.getElementById('totalAssetsText').textContent = formatRupiah(summary.totalAssets);
    const netSign = summary.netMonth >= 0 ? '+' : '';
    document.getElementById('netMonthText').textContent =
      `Bulan ini: ${netSign}${formatRupiah(summary.netMonth)}`;

    document.querySelector('.nav-right')?.classList.remove('hidden');
  }

  function renderHeroForCustomBoard(board) {
    const items = board.items || [];
    let totalInc = 0;
    let totalExp = 0;
    let latestDate = '';
    items.forEach((it) => {
      if (it.type === 'income') totalInc += Number(it.amount) || 0;
      else totalExp += Number(it.amount) || 0;
      if (!latestDate || it.date > latestDate) latestDate = it.date;
    });

    const target = Number(board.target) || 0;
    const net = (target > 0 && totalInc === 0) ? (target - totalExp) : (totalInc - totalExp);
    const pct = target > 0 ? Math.max(0, Math.min(100, (totalExp / target) * 100)) : 0;

    document.getElementById('appTitle').textContent = `📌 ${board.name}`;
    document.querySelector('.hero-subtitle').textContent = 'Halaman terpisah — tidak terhubung dengan saldo & catatan utama';
    document.getElementById('lastUpdateText').textContent = latestDate ? formatDateDisplay(latestDate) : '-';
    document.getElementById('activePeriodBadge').textContent = `${items.length} catatan tersimpan`;
    document.getElementById('targetAmountText').textContent = target > 0 ? formatRupiah(target) : 'Belum diatur';
    document.getElementById('progressPercentText').textContent = `${pct.toFixed(2).replace('.', ',')}%`;
    document.getElementById('progressBarFill').style.width = `${pct}%`;

    const highlightLabel = document.querySelector('.kpi-card-highlight .kpi-label');
    if (highlightLabel) highlightLabel.textContent = target > 0 && totalInc === 0 ? 'Sisa Budget' : 'Sisa / Net Dana';
    document.getElementById('totalAssetsText').textContent = formatRupiah(net);
    document.getElementById('netMonthText').textContent = `Masuk: ${formatRupiah(totalInc)} • Keluar: ${formatRupiah(totalExp)}`;

    document.querySelector('.nav-right')?.classList.add('hidden');
  }

  // Render entire UI
  function render() {
    const summary = computeSummary();

    const activeBoard = activeCustomBoardId
      ? (state.customBoards || []).find((b) => b.id === activeCustomBoardId)
      : null;

    if (activeBoard) {
      renderHeroForCustomBoard(activeBoard);
    } else {
      renderHeroForMain(summary);
    }

    document.getElementById('currentPeriodLabel').textContent = state.currentPeriod;
    document.getElementById('historyCountBadge').textContent = state.history.length;

    const archivePastBtn = document.getElementById('btnArchivePastMonths');
    if (archivePastBtn) {
      archivePastBtn.classList.toggle('hidden', !hasPastCycleTransactions());
    }

    // Accounts Cards
    renderAccounts(summary);
    populateAccountSelects();
    renderTransactionsTable();
    renderHistory();
    renderCustomBoardTabs();
    renderActiveCustomBoard();
    checkEndOfMonthBanner();
  }

  function renderAccounts(summary) {
    const liquidContainer = document.getElementById('liquidAccountsContainer');
    const sideContainer = document.getElementById('sideAccountsContainer');
    liquidContainer.innerHTML = '';
    sideContainer.innerHTML = '';

    document.getElementById('liquidTotalText').textContent = formatRupiah(summary.liquidTotal);

    const legacyColorMap = {
      '#60a5fa': '#bfdbfe',
      '#93b5d6': '#bfdbfe',
      '#fb923c': '#fed7aa',
      '#e3a87d': '#fed7aa',
      '#facc15': '#fef08a',
      '#e0cb85': '#fef08a',
      '#68d391': '#bbf7d0',
      '#8fc1a3': '#bbf7d0'
    };

    Object.values(summary.accountStats).forEach((acc) => {
      const card = document.createElement('div');
      card.className = 'acc-card';
      const carriedText = acc.carriedBalance !== 0
        ? `Akumulasi awal: ${formatRupiah(acc.carriedBalance)}`
        : 'Saldo awal: Rp 0';
      const headerColor = legacyColorMap[acc.color] || acc.color;

      card.innerHTML = `
        <div class="acc-card-header" style="background:${headerColor}">
          ${escapeHtml(acc.name)}
        </div>
        <div class="acc-card-body">
          <div class="acc-balance">${formatRupiah(acc.currentBalance)}</div>
          <div class="acc-sub">${carriedText}</div>
        </div>
      `;

      if (acc.group === 'liquid') {
        liquidContainer.appendChild(card);
      } else {
        sideContainer.appendChild(card);
      }
    });

    // Total Pengeluaran Bulan Ini card (soft blush)
    const expCard = document.createElement('div');
    expCard.className = 'acc-card';
    expCard.innerHTML = `
      <div class="acc-card-header" style="background:#fecdd3">
        Total Pengeluaran
      </div>
      <div class="acc-card-body">
        <div class="acc-balance" style="color:#dc2626">${formatRupiah(summary.totalMonthExpense)}</div>
        <div class="acc-sub">Pemasukan: ${formatRupiah(summary.totalMonthIncome)}</div>
      </div>
    `;
    sideContainer.appendChild(expCard);
  }

  function populateAccountSelects() {
    const expSel = document.getElementById('expAccount');
    const incSel = document.getElementById('incAccount');
    const filterSel = document.getElementById('filterAccountSelect');
    const trFromSel = document.getElementById('trFromAccount');
    const trToSel = document.getElementById('trToAccount');

    const prevExp = expSel.value;
    const prevInc = incSel.value;
    const prevFilter = filterSel.value;
    const prevTrFrom = trFromSel ? trFromSel.value : '';
    const prevTrTo = trToSel ? trToSel.value : '';

    expSel.innerHTML = '';
    incSel.innerHTML = '';
    filterSel.innerHTML = '<option value="all">Semua Akun</option>';
    if (trFromSel) trFromSel.innerHTML = '';
    if (trToSel) trToSel.innerHTML = '';

    state.accounts.forEach((acc) => {
      expSel.add(new Option(acc.name, acc.id));
      incSel.add(new Option(acc.name, acc.id));
      filterSel.add(new Option(acc.name, acc.id));
      if (trFromSel) trFromSel.add(new Option(acc.name, acc.id));
      if (trToSel) trToSel.add(new Option(acc.name, acc.id));
    });

    if (prevExp && state.accounts.some((a) => a.id === prevExp)) expSel.value = prevExp;
    if (prevInc && state.accounts.some((a) => a.id === prevInc)) incSel.value = prevInc;
    if (prevFilter) filterSel.value = prevFilter;
    if (trFromSel && prevTrFrom && state.accounts.some((a) => a.id === prevTrFrom)) trFromSel.value = prevTrFrom;
    if (trToSel) {
      if (prevTrTo && state.accounts.some((a) => a.id === prevTrTo)) {
        trToSel.value = prevTrTo;
      } else if (state.accounts.length > 1) {
        trToSel.value = state.accounts[1].id;
      }
    }
  }

  function renderTransactionsTable() {
    const tbody = document.getElementById('txTableBody');
    const emptyEl = document.getElementById('txEmptyState');
    const search = document.getElementById('searchTxInput').value.trim().toLowerCase();
    const filterType = document.getElementById('filterTypeSelect').value;
    const filterAcc = document.getElementById('filterAccountSelect').value;
    const filterDate = document.getElementById('filterDateInput').value;

    const toggleAllBtn = document.getElementById('btnToggleAllDates');
    if (toggleAllBtn) {
      toggleAllBtn.textContent = filterDate ? '📋 Lihat Semua' : '📅 Hari Ini';
    }

    const accMap = {};
    state.accounts.forEach((a) => { accMap[a.id] = a.name; });

    const filtered = state.transactions
      .filter((tx) => {
        if (filterDate && tx.date !== filterDate) return false;
        if (filterType !== 'all' && tx.type !== filterType) return false;
        if (filterAcc !== 'all') {
          if (tx.type === 'transfer') {
            if (tx.fromAccountId !== filterAcc && tx.toAccountId !== filterAcc) return false;
          } else if (tx.accountId !== filterAcc) {
            return false;
          }
        }
        if (search) {
          const accNames = tx.type === 'transfer'
            ? `${accMap[tx.fromAccountId] || ''} ${accMap[tx.toAccountId] || ''}`
            : `${accMap[tx.accountId] || ''}`;
          const hay = `${tx.desc} ${tx.category} ${accNames}`.toLowerCase();
          if (!hay.includes(search)) return false;
        }
        return true;
      })
      .sort((a, b) => {
        if (a.date !== b.date) return b.date.localeCompare(a.date);
        return (b.createdAt || 0) - (a.createdAt || 0);
      });

    if (filterDate) {
      let dayExp = 0;
      let dayInc = 0;
      filtered.forEach((tx) => {
        if (tx.type === 'expense') dayExp += Number(tx.amount) || 0;
        if (tx.type === 'income') dayInc += Number(tx.amount) || 0;
      });
      document.getElementById('txCountSub').textContent =
        `${filtered.length} transaksi pada ${formatDateDisplay(filterDate)} (Masuk: ${formatRupiah(dayInc)} • Keluar: ${formatRupiah(dayExp)})`;
    } else {
      document.getElementById('txCountSub').textContent =
        `${state.transactions.length} transaksi tercatat di ${state.currentPeriod}`;
    }

    tbody.innerHTML = '';
    if (filtered.length === 0) {
      emptyEl.classList.remove('hidden');
      return;
    }
    emptyEl.classList.add('hidden');

    filtered.forEach((tx) => {
      const tr = document.createElement('tr');
      const isInc = tx.type === 'income';
      const isTrf = tx.type === 'transfer';

      let badgeHtml = `<span class="badge ${isInc ? 'badge-income' : 'badge-expense'}">${isInc ? 'Pemasukan' : 'Pengeluaran'}</span>`;
      let accLabel = escapeHtml(accMap[tx.accountId] || tx.accountId);
      let amtClass = isInc ? 'amount-income' : 'amount-expense';
      let amtText = `${isInc ? '+' : '-'}${formatRupiah(tx.amount)}`;

      if (isTrf) {
        badgeHtml = '<span class="badge badge-transfer">Transfer</span>';
        accLabel = `${escapeHtml(accMap[tx.fromAccountId] || tx.fromAccountId)} → ${escapeHtml(accMap[tx.toAccountId] || tx.toAccountId)}`;
        amtClass = 'amount-transfer';
        amtText = formatRupiah(tx.amount);
      }

      const timeStr = formatTimeDisplay(tx.createdAt);
      tr.innerHTML = `
        <td>
          <div class="date-cell-wrap" title="Klik untuk ubah tanggal">
            <span class="date-pill-btn">${formatDateDisplay(tx.date)}${timeStr ? `<span class="tx-time">· ${timeStr}</span>` : ''}</span>
            <input type="date" class="date-hidden-picker" data-edit-date="${tx.id}" value="${tx.date}" />
          </div>
        </td>
        <td>${badgeHtml}</td>
        <td><strong>${escapeHtml(tx.desc)}</strong></td>
        <td>${escapeHtml(tx.category || '-')}</td>
        <td>${accLabel}</td>
        <td class="text-right ${amtClass}">${amtText}</td>
        <td class="text-center">
          <button class="btn-icon" data-edit-tx="${tx.id}" title="Edit atau hapus transaksi">✏️</button>
        </td>
      `;
      tbody.appendChild(tr);
    });
  }

  function renderHistory() {
    const listEl = document.getElementById('historyListContainer');
    const emptyEl = document.getElementById('historyEmptyState');
    const chartEl = document.getElementById('historyChartContainer');

    listEl.innerHTML = '';
    chartEl.innerHTML = '';

    const sortedHistory = state.history.slice().sort((a, b) =>
      String(b.closedAt || '').localeCompare(String(a.closedAt || ''))
    );

    const summary = computeSummary();
    // Newest on the LEFT -> oldest on the RIGHT
    const chartItems = [
      {
        label: `${state.currentPeriod} (Aktif)`,
        value: summary.totalAssets
      },
      ...sortedHistory.map((h) => ({
        label: h.periodName,
        value: h.totalAssets
      }))
    ];

    const maxVal = Math.max(1, ...chartItems.map((i) => Math.max(0, i.value)));
    chartItems.forEach((item) => {
      const pct = Math.max(4, Math.round((Math.max(0, item.value) / maxVal) * 100));
      const col = document.createElement('div');
      col.className = 'chart-bar-col';
      col.innerHTML = `
        <div class="chart-bar-val">${formatRupiah(item.value)}</div>
        <div class="chart-bar-wrap">
          <div class="chart-bar-fill" style="height:${pct}%"></div>
        </div>
        <div class="chart-bar-label">${escapeHtml(item.label)}</div>
      `;
      chartEl.appendChild(col);
    });

    if (sortedHistory.length === 0) {
      emptyEl.classList.remove('hidden');
      return;
    }
    emptyEl.classList.add('hidden');

    // Group archive items by year (newest year first, newest month on top)
    const byYear = {};
    sortedHistory.forEach((h) => {
      const yearMatch = String(h.closedAt || h.periodName || '').match(/(20\d{2})/);
      const year = yearMatch ? yearMatch[1] : 'Lainnya';
      if (!byYear[year]) byYear[year] = [];
      byYear[year].push(h);
    });

    const years = Object.keys(byYear).sort((a, b) => b.localeCompare(a));
    years.forEach((year, idx) => {
      const entries = byYear[year];
      const details = document.createElement('details');
      details.className = 'history-year-group';
      if (idx === 0) details.open = true;

      const summaryEl = document.createElement('summary');
      summaryEl.className = 'history-year-summary';
      summaryEl.innerHTML = `
        <span>📅 ${escapeHtml(year)}</span>
        <span class="history-year-meta">${entries.length} buku <span class="history-year-chevron">▾</span></span>
      `;
      details.appendChild(summaryEl);

      const rowsWrap = document.createElement('div');
      rowsWrap.className = 'history-year-rows';

      entries.forEach((h) => {
        const row = document.createElement('div');
        row.className = 'history-list-row';
        row.dataset.historyId = h.id;
        row.innerHTML = `
          <div class="history-row-left">
            <div class="history-row-title">📁 ${escapeHtml(h.periodName)}</div>
            <div class="history-row-sub">Ditutup: ${formatDateDisplay(h.closedAt)} • ${h.transactions.length} catatan${h.note ? ` • ${escapeHtml(h.note)}` : ''}</div>
          </div>
          <div class="history-row-right" style="color:var(--muted); font-size:1.1rem;">›</div>
        `;
        rowsWrap.appendChild(row);
      });

      details.appendChild(rowsWrap);
      listEl.appendChild(details);
    });
  }

  // Transaction submission
  function handleAddTransaction(type) {
    const isExp = type === 'expense';
    const descEl = document.getElementById(isExp ? 'expDesc' : 'incDesc');
    const dateEl = document.getElementById(isExp ? 'expDate' : 'incDate');
    const amtEl = document.getElementById(isExp ? 'expAmount' : 'incAmount');
    const accEl = document.getElementById(isExp ? 'expAccount' : 'incAccount');
    const catEl = document.getElementById(isExp ? 'expCategory' : 'incCategory');

    const desc = descEl.value.trim();
    const date = dateEl.value || getTodayISO();
    const amount = parseInputNumber(amtEl.value);
    const accountId = accEl.value;
    const category = catEl.value;

    if (!desc || !amount || amount <= 0) {
      showToast('Isi keterangan dan nominal yang valid ya!');
      return;
    }

    state.transactions.push({
      id: `tx_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
      type,
      desc,
      date,
      amount,
      accountId,
      category,
      createdAt: Date.now()
    });

    saveState();
    render();

    descEl.value = '';
    amtEl.value = '';
    dateEl.value = getTodayISO();
    closeModal(isExp ? 'expenseModal' : 'incomeModal');

    showToast(isExp ? 'Pengeluaran berhasil dicatat! 💸' : 'Pemasukan berhasil dicatat! 💰');
  }

  // Modals
  function openModal(id) {
    document.getElementById(id).classList.remove('hidden');
  }

  function closeModal(id) {
    document.getElementById(id).classList.add('hidden');
  }

  function getNextPeriodSuggestion() {
    const now = new Date();
    const closingDay = Number(state.closingDay) || 25;
    if (closingDay <= 27 && now.getDate() >= closingDay) {
      return getCurrentMonthLabel(0, closingDay);
    }
    return getCurrentMonthLabel(1, closingDay);
  }

  function openCloseBookModal() {
    const summary = computeSummary();
    const box = document.getElementById('closingSummaryBox');
    box.innerHTML = `
      <div><span>Periode Saat Ini:</span><br><strong>${escapeHtml(state.currentPeriod)}</strong></div>
      <div><span>Total Transaksi:</span><br><strong>${state.transactions.length} transaksi</strong></div>
      <div><span>Total Pemasukan:</span><br><strong style="color:#16a34a">+${formatRupiah(summary.totalMonthIncome)}</strong></div>
      <div><span>Total Pengeluaran:</span><br><strong style="color:#dc2626">-${formatRupiah(summary.totalMonthExpense)}</strong></div>
      <div style="grid-column: 1 / -1; border-top:1px solid #e2e8f0; padding-top:8px;">
        <span>Total Assets Value yang Akan Terbawa ke Bulan Baru:</span><br>
        <strong style="font-size:1.1rem; color:#16a34a">${formatRupiah(summary.totalAssets)}</strong>
      </div>
    `;

    document.getElementById('closingPeriodName').value = state.currentPeriod;
    document.getElementById('nextPeriodName').value = getNextPeriodSuggestion();
    document.getElementById('closingNote').value = '';
    openModal('closeBookModal');
  }

  function confirmCloseBook() {
    const periodName = document.getElementById('closingPeriodName').value.trim() || state.currentPeriod;
    const nextPeriod = document.getElementById('nextPeriodName').value.trim() || getNextPeriodSuggestion();
    const note = document.getElementById('closingNote').value.trim();

    const summary = computeSummary();
    const endingBalances = {};
    Object.values(summary.accountStats).forEach((acc) => {
      endingBalances[acc.id] = {
        name: acc.name,
        balance: acc.currentBalance
      };
    });

    const archiveEntry = {
      id: `hist_${Date.now()}`,
      periodName,
      closedAt: getTodayISO(),
      note,
      totalIncome: summary.totalMonthIncome,
      totalExpense: summary.totalMonthExpense,
      netCashflow: summary.netMonth,
      totalAssets: summary.totalAssets,
      endingBalances,
      transactions: state.transactions.slice()
    };

    state.history.unshift(archiveEntry);

    // Carry over ending balances to next period
    state.accounts = state.accounts.map((acc) => ({
      ...acc,
      carriedBalance: summary.accountStats[acc.id]?.currentBalance ?? acc.carriedBalance
    }));

    state.transactions = [];
    state.currentPeriod = nextPeriod;

    saveState();
    render();
    closeModal('closeBookModal');
    showToast(`Tutup buku "${periodName}" berhasil! Selamat datang di ${nextPeriod} 🎉`);
  }

  function createSettingsAccountRow(acc, currentBal = null) {
    const row = document.createElement('div');
    row.className = 'settings-acc-row';
    row.dataset.accId = acc.id;
    const displayBal = currentBal !== null ? currentBal : (Number(acc.carriedBalance) || 0);
    row.innerHTML = `
      <div class="form-field">
        <label>Nama Bank / Akun</label>
        <input type="text" class="set-acc-name" value="${escapeHtml(acc.name)}" placeholder="cth: BCA, SeaBank" />
      </div>
      <div class="form-field">
        <label>Kategori Aset</label>
        <select class="set-acc-group">
          <option value="liquid" ${acc.group === 'liquid' ? 'selected' : ''}>Liquid Assets</option>
          <option value="nonliquid" ${acc.group === 'nonliquid' ? 'selected' : ''}>Non-Liquid Assets</option>
        </select>
      </div>
      <div class="form-field">
        <label>Saldo Sekarang (Rp)</label>
        <input type="text" inputmode="numeric" class="rupiah-input allow-negative set-acc-current" value="${formatInputNumber(displayBal, true)}" />
      </div>
      <div class="form-field" style="min-width:auto">
        <label>Warna</label>
        <input type="color" class="set-acc-color" value="${acc.color || '#60a5fa'}" />
      </div>
      <button type="button" class="btn-icon btn-del-acc" title="Hapus akun">🗑️</button>
    `;
    return row;
  }

  function openSettingsModal() {
    document.getElementById('setTitle').value = state.title;
    document.getElementById('setTarget').value = formatInputNumber(state.target);
    document.getElementById('setPeriodLabel').value = state.currentPeriod;
    document.getElementById('setClosingDay').value = state.closingDay || 25;

    const summary = computeSummary();
    const list = document.getElementById('settingsAccountsList');
    list.innerHTML = '';
    state.accounts.forEach((acc) => {
      const curr = summary.accountStats[acc.id]?.currentBalance ?? acc.carriedBalance;
      list.appendChild(createSettingsAccountRow(acc, curr));
    });

    openModal('settingsModal');
  }

  function saveSettings() {
    state.title = document.getElementById('setTitle').value.trim() || 'NAZILA NABUNG CUY!!!!';
    state.target = Math.max(0, parseInputNumber(document.getElementById('setTarget').value));
    state.closingDay = Math.min(31, Math.max(1, Number(document.getElementById('setClosingDay').value) || 25));
    state.currentPeriod = document.getElementById('setPeriodLabel').value.trim() || getCurrentMonthLabel(0, state.closingDay);

    const rows = document.querySelectorAll('#settingsAccountsList .settings-acc-row');
    if (rows.length === 0) {
      showToast('Minimal harus ada 1 akun ya!');
      return;
    }

    const summary = computeSummary();
    const updatedAccounts = [];
    rows.forEach((row, idx) => {
      const id = row.dataset.accId;
      const existing = state.accounts.find((a) => a.id === id);
      const name = row.querySelector('.set-acc-name').value.trim() || `Akun ${idx + 1}`;
      const group = row.querySelector('.set-acc-group').value;
      const desiredCurrent = parseInputNumber(row.querySelector('.set-acc-current').value);
      const color = row.querySelector('.set-acc-color').value || '#60a5fa';

      // Keep current month's transactions intact by adjusting carriedBalance
      const prevStat = summary.accountStats[id];
      const monthNet = prevStat ? (prevStat.currentBalance - (Number(prevStat.carriedBalance) || 0)) : 0;
      const carriedBalance = desiredCurrent - monthNet;

      updatedAccounts.push({
        id,
        name,
        group,
        color,
        darkText: existing ? existing.darkText : false,
        carriedBalance
      });
    });

    state.accounts = updatedAccounts;
    saveState();
    render();
    closeModal('settingsModal');
    showToast('Pengaturan & saldo bank berhasil disesuaikan! ✅');
  }

  function openHistoryDetail(historyId) {
    const entry = state.history.find((h) => h.id === historyId);
    if (!entry) return;

    document.getElementById('historyDetailTitle').textContent = `📁 Arsip: ${entry.periodName}`;
    const body = document.getElementById('historyDetailBody');

    const balancesHtml = Object.values(entry.endingBalances || {})
      .map((b) => `<div class="history-stat-box"><span>${escapeHtml(b.name)}</span><strong>${formatRupiah(b.balance)}</strong></div>`)
      .join('');

    const txRowsHtml = entry.transactions.length === 0
      ? '<tr><td colspan="5" class="text-center">Tidak ada transaksi di periode ini.</td></tr>'
      : entry.transactions
          .slice()
          .sort((a, b) => b.date.localeCompare(a.date))
          .map((tx) => {
            const isInc = tx.type === 'income';
            const isTrf = tx.type === 'transfer';
            if (isTrf) {
              const fromName = entry.endingBalances?.[tx.fromAccountId]?.name || tx.fromAccountId;
              const toName = entry.endingBalances?.[tx.toAccountId]?.name || tx.toAccountId;
              return `
                <tr>
                  <td>${formatDateDisplay(tx.date)}</td>
                  <td><span class="badge badge-transfer">Transfer</span></td>
                  <td>${escapeHtml(tx.desc)}</td>
                  <td>${escapeHtml(fromName)} → ${escapeHtml(toName)}</td>
                  <td class="text-right amount-transfer">${formatRupiah(tx.amount)}</td>
                </tr>
              `;
            }
            const accName = entry.endingBalances?.[tx.accountId]?.name || tx.accountId;
            return `
              <tr>
                <td>${formatDateDisplay(tx.date)}</td>
                <td><span class="badge ${isInc ? 'badge-income' : 'badge-expense'}">${isInc ? 'Pemasukan' : 'Pengeluaran'}</span></td>
                <td>${escapeHtml(tx.desc)}</td>
                <td>${escapeHtml(accName)}</td>
                <td class="text-right ${isInc ? 'amount-income' : 'amount-expense'}">${isInc ? '+' : '-'}${formatRupiah(tx.amount)}</td>
              </tr>
            `;
          })
          .join('');

    body.innerHTML = `
      <div class="closing-summary-box">
        <div><span>Total Assets Akhir:</span><br><strong style="color:#16a34a">${formatRupiah(entry.totalAssets)}</strong></div>
        <div><span>Ditutup Tanggal:</span><br><strong>${formatDateDisplay(entry.closedAt)}</strong></div>
        <div><span>Total Pemasukan:</span><br><strong style="color:#16a34a">+${formatRupiah(entry.totalIncome)}</strong></div>
        <div><span>Total Pengeluaran:</span><br><strong style="color:#dc2626">-${formatRupiah(entry.totalExpense)}</strong></div>
      </div>
      <h4 class="section-mini-title">Saldo Akhir per Akun</h4>
      <div class="history-stats">${balancesHtml}</div>
      <h4 class="section-mini-title">Daftar Transaksi (${entry.transactions.length})</h4>
      <div class="table-wrap">
        <table class="tx-table">
          <thead>
            <tr>
              <th>Tanggal</th>
              <th>Tipe</th>
              <th>Keterangan</th>
              <th>Akun</th>
              <th class="text-right">Nominal</th>
            </tr>
          </thead>
          <tbody>${txRowsHtml}</tbody>
        </table>
      </div>
    `;

    openModal('historyDetailModal');
  }

  // Export & Import
  function downloadFile(filename, content, mimeType) {
    const blob = new Blob([content], { type: mimeType });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  }

  function exportJSON() {
    const filename = `nazila-nabung-backup-${getTodayISO()}.json`;
    downloadFile(filename, JSON.stringify(state, null, 2), 'application/json');
    showToast('Backup JSON berhasil di-download!');
  }

  function exportCSV() {
    const accMap = {};
    state.accounts.forEach((a) => { accMap[a.id] = a.name; });
    const rows = [['Tanggal', 'Tipe', 'Keterangan', 'Kategori', 'Akun', 'Nominal']];
    state.transactions.forEach((tx) => {
      const tipe = tx.type === 'income' ? 'Pemasukan' : (tx.type === 'transfer' ? 'Transfer' : 'Pengeluaran');
      const akun = tx.type === 'transfer'
        ? `${accMap[tx.fromAccountId] || tx.fromAccountId} -> ${accMap[tx.toAccountId] || tx.toAccountId}`
        : (accMap[tx.accountId] || tx.accountId);
      rows.push([
        tx.date,
        tipe,
        `"${(tx.desc || '').replace(/"/g, '""')}"`,
        `"${(tx.category || '').replace(/"/g, '""')}"`,
        `"${akun.replace(/"/g, '""')}"`,
        tx.amount
      ]);
    });
    const csv = rows.map((r) => r.join(',')).join('\n');
    downloadFile(`transaksi-${state.currentPeriod.replace(/\s+/g, '-')}.csv`, csv, 'text/csv;charset=utf-8;');
    showToast('CSV berhasil di-export!');
  }

  function escapeHtml(str) {
    return String(str ?? '')
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;')
      .replace(/"/g, '&quot;');
  }

  // Event Listeners
  function initEvents() {
    // Live thousand-separator formatting for all .rupiah-input fields
    document.addEventListener('input', (e) => {
      const input = e.target.closest('.rupiah-input');
      if (!input) return;
      const allowNeg = input.classList.contains('allow-negative');
      input.value = formatInputNumber(input.value, allowNeg);
    });

    // Auto-fill today's date (inputs + default table view to today)
    const today = getTodayISO();
    document.getElementById('expDate').value = today;
    document.getElementById('incDate').value = today;
    document.getElementById('filterDateInput').value = today;

    // Tabs (static tabs: dashboard, history)
    document.querySelectorAll('.nav-tab[data-tab]').forEach((tabBtn) => {
      tabBtn.addEventListener('click', () => {
        activeCustomBoardId = null;
        switchMainTab(tabBtn.dataset.tab);
      });
    });

    // Custom boards events
    initCustomBoardEvents();

    // Cloud Sync events
    initCloudSyncEvents();

    // Quick action modal triggers
    document.getElementById('btnOpenExpenseModal').addEventListener('click', () => {
      document.getElementById('expDate').value = getTodayISO();
      openModal('expenseModal');
      setTimeout(() => document.getElementById('expDesc').focus(), 50);
    });

    document.getElementById('btnOpenIncomeModal').addEventListener('click', () => {
      document.getElementById('incDate').value = getTodayISO();
      openModal('incomeModal');
      setTimeout(() => document.getElementById('incDesc').focus(), 50);
    });

    // Forms
    document.getElementById('expenseForm').addEventListener('submit', (e) => {
      e.preventDefault();
      handleAddTransaction('expense');
    });

    document.getElementById('incomeForm').addEventListener('submit', (e) => {
      e.preventDefault();
      handleAddTransaction('income');
    });

    // Filters
    document.getElementById('searchTxInput').addEventListener('input', renderTransactionsTable);
    document.getElementById('filterTypeSelect').addEventListener('change', renderTransactionsTable);
    document.getElementById('filterAccountSelect').addEventListener('change', renderTransactionsTable);
    document.getElementById('filterDateInput').addEventListener('change', renderTransactionsTable);
    document.getElementById('btnToggleAllDates').addEventListener('click', () => {
      const dateInput = document.getElementById('filterDateInput');
      dateInput.value = dateInput.value ? '' : getTodayISO();
      renderTransactionsTable();
    });

    // Inline edit transaction date
    document.getElementById('txTableBody').addEventListener('change', (e) => {
      const dateInput = e.target.closest('[data-edit-date]');
      if (!dateInput) return;
      const tx = state.transactions.find((t) => t.id === dateInput.dataset.editDate);
      if (tx && dateInput.value) {
        tx.date = dateInput.value;
        saveState();
        render();
        showToast('Tanggal transaksi diperbarui! 📅');
      }
    });

    // Open Edit/Delete transaction modal
    let editingTxId = null;

    function openEditTxModal(txId) {
      const tx = state.transactions.find((t) => t.id === txId);
      if (!tx) return;
      editingTxId = txId;

      document.getElementById('editTxDesc').value = tx.desc || '';
      document.getElementById('editTxDate').value = tx.date || getTodayISO();
      document.getElementById('editTxAmount').value = formatInputNumber(tx.amount);

      const accSel = document.getElementById('editTxAccount');
      const fromSel = document.getElementById('editTxFromAccount');
      const toSel = document.getElementById('editTxToAccount');
      [accSel, fromSel, toSel].forEach((sel) => {
        sel.innerHTML = '';
        state.accounts.forEach((a) => sel.add(new Option(a.name, a.id)));
      });

      const isTrf = tx.type === 'transfer';
      document.getElementById('editTxNormalFields').classList.toggle('hidden', isTrf);
      document.getElementById('editTxTransferFields').classList.toggle('hidden', !isTrf);

      if (isTrf) {
        fromSel.value = tx.fromAccountId;
        toSel.value = tx.toAccountId;
      } else {
        document.getElementById('editTxType').value = tx.type === 'income' ? 'income' : 'expense';
        accSel.value = tx.accountId;
        document.getElementById('editTxCategory').value = tx.category || '';
      }

      openModal('editTxModal');
    }

    document.getElementById('txTableBody').addEventListener('click', (e) => {
      const btn = e.target.closest('[data-edit-tx]');
      if (btn) openEditTxModal(btn.dataset.editTx);
    });

    document.getElementById('editTxForm').addEventListener('submit', (e) => {
      e.preventDefault();
      const tx = state.transactions.find((t) => t.id === editingTxId);
      if (!tx) return;

      const desc = document.getElementById('editTxDesc').value.trim();
      const date = document.getElementById('editTxDate').value || getTodayISO();
      const amount = parseInputNumber(document.getElementById('editTxAmount').value);
      if (!desc || !amount || amount <= 0) {
        showToast('Isi keterangan dan nominal yang valid ya!');
        return;
      }

      tx.desc = desc;
      tx.date = date;
      tx.amount = amount;

      if (tx.type === 'transfer') {
        const fromId = document.getElementById('editTxFromAccount').value;
        const toId = document.getElementById('editTxToAccount').value;
        if (fromId === toId) {
          showToast('Akun asal dan tujuan tidak boleh sama!');
          return;
        }
        tx.fromAccountId = fromId;
        tx.toAccountId = toId;
      } else {
        tx.type = document.getElementById('editTxType').value;
        tx.accountId = document.getElementById('editTxAccount').value;
        tx.category = document.getElementById('editTxCategory').value.trim() || 'Lainnya';
      }

      saveState();
      render();
      closeModal('editTxModal');
      showToast('Transaksi berhasil diperbarui! ✅');
    });

    document.getElementById('btnDeleteTxInModal').addEventListener('click', () => {
      if (!editingTxId) return;
      if (confirm('Yakin mau hapus transaksi ini?')) {
        state.transactions = state.transactions.filter((t) => t.id !== editingTxId);
        editingTxId = null;
        saveState();
        render();
        closeModal('editTxModal');
        showToast('Transaksi dihapus.');
      }
    });

    // History card click & expand toggle
    document.getElementById('historyListContainer').addEventListener('click', (e) => {
      const card = e.target.closest('[data-history-id]');
      if (card) openHistoryDetail(card.dataset.historyId);
    });

    document.getElementById('btnToggleHistoryExpand').addEventListener('click', () => {
      const card = document.getElementById('historyDetailCard');
      const btn = document.getElementById('btnToggleHistoryExpand');
      const expanded = card.classList.toggle('modal-expanded');
      btn.textContent = expanded ? '🗗 Perkecil' : '⛶ Perbesar';
    });

    // Modal triggers
    document.getElementById('btnCloseBook').addEventListener('click', openCloseBookModal);
    document.getElementById('btnOpenClosingFromBanner').addEventListener('click', openCloseBookModal);
    document.getElementById('btnConfirmCloseBook').addEventListener('click', confirmCloseBook);

    const archivePastBtn = document.getElementById('btnArchivePastMonths');
    if (archivePastBtn) {
      archivePastBtn.addEventListener('click', () => {
        const count = archivePastTransactions();
        if (count > 0) {
          saveState();
          render();
          showToast(`${count} buku periode bulan lalu berhasil dipindahkan ke History! 🗂️`);
        }
      });
    }

    document.getElementById('btnSettings').addEventListener('click', openSettingsModal);
    document.getElementById('btnQuickEditTarget').addEventListener('click', () => {
      if (activeCustomBoardId) {
        document.getElementById('btnEditCustomBoard').click();
      } else {
        openSettingsModal();
      }
    });
    document.getElementById('btnSaveSettings').addEventListener('click', saveSettings);

    document.getElementById('btnAddAccount').addEventListener('click', () => {
      const list = document.getElementById('settingsAccountsList');
      const presetColors = ['#60a5fa', '#fb923c', '#facc15', '#b794f4', '#68d391', '#f472b6'];
      const color = presetColors[list.children.length % presetColors.length];
      list.appendChild(createSettingsAccountRow({
        id: `acc_${Date.now()}_${Math.random().toString(36).slice(2, 5)}`,
        name: '',
        group: 'liquid',
        color,
        carriedBalance: 0
      }));
    });

    document.getElementById('settingsAccountsList').addEventListener('click', (e) => {
      const delBtn = e.target.closest('.btn-del-acc');
      if (!delBtn) return;
      const list = document.getElementById('settingsAccountsList');
      if (list.children.length <= 1) {
        showToast('Minimal harus ada 1 akun ya!');
        return;
      }
      delBtn.closest('.settings-acc-row').remove();
    });

    // Transfer modal
    document.getElementById('btnOpenTransfer').addEventListener('click', () => {
      if (state.accounts.length < 2) {
        showToast('Tambahkan minimal 2 akun di Pengaturan untuk transfer.');
        return;
      }
      document.getElementById('trDate').value = getTodayISO();
      document.getElementById('trAmount').value = '';
      document.getElementById('trDesc').value = '';
      openModal('transferModal');
    });

    document.getElementById('transferForm').addEventListener('submit', (e) => {
      e.preventDefault();
      const fromAccountId = document.getElementById('trFromAccount').value;
      const toAccountId = document.getElementById('trToAccount').value;
      const amount = parseInputNumber(document.getElementById('trAmount').value);
      const date = document.getElementById('trDate').value || getTodayISO();
      const desc = document.getElementById('trDesc').value.trim() || 'Transfer antar akun';

      if (fromAccountId === toAccountId) {
        showToast('Akun asal dan tujuan tidak boleh sama!');
        return;
      }
      if (!amount || amount <= 0) {
        showToast('Masukkan nominal transfer yang valid!');
        return;
      }

      state.transactions.push({
        id: `tx_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`,
        type: 'transfer',
        desc,
        category: 'Transfer',
        date,
        amount,
        fromAccountId,
        toAccountId,
        createdAt: Date.now()
      });

      saveState();
      render();
      closeModal('transferModal');
      showToast('Transfer antar akun berhasil dicatat! 🔄');
    });

    document.getElementById('btnExportMenu').addEventListener('click', () => openModal('exportModal'));
    document.getElementById('btnExportJSON').addEventListener('click', exportJSON);
    document.getElementById('btnExportCSV').addEventListener('click', exportCSV);

    document.getElementById('importJsonInput').addEventListener('change', (e) => {
      const file = e.target.files[0];
      if (!file) return;
      const reader = new FileReader();
      reader.onload = () => {
        try {
          const parsed = JSON.parse(reader.result);
          if (!parsed.accounts || !Array.isArray(parsed.accounts)) {
            alert('Format file backup tidak valid.');
            return;
          }
          state = { ...createDefaultState(), ...parsed };
          saveState();
          render();
          closeModal('exportModal');
          showToast('Backup berhasil di-restore! ✅');
        } catch {
          alert('Gagal membaca file JSON.');
        }
      };
      reader.readAsText(file);
      e.target.value = '';
    });

    document.getElementById('btnResetAll').addEventListener('click', () => {
      if (confirm('Yakin mau reset semua data? Semua transaksi dan history akan dihapus!')) {
        state = createDefaultState();
        saveState();
        render();
        closeModal('exportModal');
        showToast('Semua data di-reset ke awal.');
      }
    });

    // Import Excel / CSV
    initExcelImportEvents();

    // Close modals
    document.querySelectorAll('[data-close]').forEach((btn) => {
      btn.addEventListener('click', () => closeModal(btn.dataset.close));
    });
    document.querySelectorAll('.modal-backdrop').forEach((backdrop) => {
      backdrop.addEventListener('click', (e) => {
        if (e.target === backdrop) backdrop.classList.add('hidden');
      });
    });
  }

  // ==================== IMPORT EXCEL / CSV / PASTE ====================
  let importRawRows = [];

  function parseDelimitedText(text) {
    const clean = text.replace(/\r\n/g, '\n').replace(/\r/g, '\n').trim();
    if (!clean) return [];
    const firstLine = clean.split('\n')[0];
    let delimiter = ',';
    if (firstLine.includes('\t')) delimiter = '\t';
    else if ((firstLine.match(/;/g) || []).length > (firstLine.match(/,/g) || []).length) delimiter = ';';

    const rows = [];
    let row = [];
    let cell = '';
    let inQuotes = false;

    for (let i = 0; i < clean.length; i++) {
      const ch = clean[i];
      const next = clean[i + 1];
      if (inQuotes) {
        if (ch === '"' && next === '"') {
          cell += '"';
          i++;
        } else if (ch === '"') {
          inQuotes = false;
        } else {
          cell += ch;
        }
      } else if (ch === '"') {
        inQuotes = true;
      } else if (ch === delimiter) {
        row.push(cell.trim());
        cell = '';
      } else if (ch === '\n') {
        row.push(cell.trim());
        if (row.some((c) => c !== '')) rows.push(row);
        row = [];
        cell = '';
      } else {
        cell += ch;
      }
    }
    row.push(cell.trim());
    if (row.some((c) => c !== '')) rows.push(row);
    return rows;
  }

  function parseRupiahAmount(raw) {
    if (!raw) return 0;
    let s = String(raw).replace(/rp/gi, '').replace(/\s+/g, '').trim();
    if (!s) return 0;
    // Handle both "150,000" / "150.000" and decimals like "150,000.00" or "150.000,00"
    if (/^\d{1,3}(,\d{3})+(\.\d+)?$/.test(s)) {
      s = s.replace(/,/g, '');
    } else if (/^\d{1,3}(\.\d{3})+(,\d+)?$/.test(s)) {
      s = s.replace(/\./g, '').replace(',', '.');
    } else {
      s = s.replace(/[.,](?=\d{3}(\D|$))/g, '').replace(',', '.');
    }
    const num = Math.abs(parseFloat(s.replace(/[^0-9.-]/g, '')));
    return Number.isFinite(num) ? Math.round(num) : 0;
  }

  function parseMonthHint(raw, fallbackYear) {
    if (!raw) return null;
    const s = String(raw).trim().toLowerCase();
    if (!s) return null;

    const monthMap = [
      { idx: 1, re: /\b(januari|january|jan)\b/i },
      { idx: 2, re: /\b(februari|february|feb)\b/i },
      { idx: 3, re: /\b(maret|march|mar)\b/i },
      { idx: 4, re: /\b(april|apr)\b/i },
      { idx: 5, re: /\b(mei|may)\b/i },
      { idx: 6, re: /\b(juni|june|jun)\b/i },
      { idx: 7, re: /\b(juli|july|jul)\b/i },
      { idx: 8, re: /\b(agustus|august|agu|aug)\b/i },
      { idx: 9, re: /\b(september|sept|sep)\b/i },
      { idx: 10, re: /\b(oktober|october|okt|oct)\b/i },
      { idx: 11, re: /\b(november|nov)\b/i },
      { idx: 12, re: /\b(desember|december|des|dec)\b/i }
    ];

    for (const m of monthMap) {
      if (m.re.test(s)) {
        const yearMatch = s.match(/\b(20\d{2})\b/);
        let year = yearMatch ? Number(yearMatch[1]) : Number(fallbackYear);
        const monthStr = String(m.idx).padStart(2, '0');
        const dayMatch = s.match(/^(\d{1,2})\s+/);
        const day = dayMatch ? String(Math.min(31, Math.max(1, Number(dayMatch[1])))).padStart(2, '0') : '01';
        let candidate = `${year}-${monthStr}-${day}`;
        // If no explicit year in CSV (e.g. "28 December" while today is 01 Dec 2026), it's from last year (2025)
        if (!yearMatch && candidate > getTodayISO()) {
          candidate = `${year - 1}-${monthStr}-${day}`;
        }
        return candidate;
      }
    }
    return null;
  }

  function parseFlexibleDate(raw, fallbackISO) {
    if (!raw) return fallbackISO;
    const s = String(raw).trim();
    if (!s) return fallbackISO;
    if (/^\d{4}-\d{2}-\d{2}$/.test(s)) return s;

    const dmy = s.match(/^(\d{1,2})[\/\-](\d{1,2})[\/\-](\d{2,4})$/);
    if (dmy) {
      let [, d, m, y] = dmy;
      if (y.length === 2) y = `20${y}`;
      return `${y}-${m.padStart(2, '0')}-${d.padStart(2, '0')}`;
    }

    const monthHint = parseMonthHint(s, Number(fallbackISO.slice(0, 4)) || new Date().getFullYear());
    if (monthHint) return monthHint;

    const parsed = new Date(s);
    if (!isNaN(parsed.getTime())) {
      const y = parsed.getFullYear();
      const m = String(parsed.getMonth() + 1).padStart(2, '0');
      const d = String(parsed.getDate()).padStart(2, '0');
      return `${y}-${m}-${d}`;
    }
    return fallbackISO;
  }

  function matchAccountByName(rawName, fallbackAccountId) {
    if (!rawName) return fallbackAccountId;
    const needle = String(rawName).trim().toLowerCase();
    const exact = state.accounts.find((a) => a.name.toLowerCase() === needle);
    if (exact) return exact.id;
    const partial = state.accounts.find((a) =>
      a.name.toLowerCase().includes(needle) || needle.includes(a.name.toLowerCase())
    );
    return partial ? partial.id : fallbackAccountId;
  }

  function parseTypeValue(rawType, defaultType) {
    if (!rawType) return defaultType;
    const t = String(rawType).trim().toLowerCase();
    if (/(masuk|income|gaji|nabung|credit|kredit)/.test(t)) return 'income';
    if (/(keluar|expense|expenditure|debit|beli|bayar)/.test(t)) return 'expense';
    return defaultType;
  }

  function buildImportColumnSelectors() {
    const hasHeader = document.getElementById('importHasHeader').checked;
    const maxCols = Math.max(0, ...importRawRows.map((r) => r.length));
    const headerRow = hasHeader && importRawRows.length > 0 ? importRawRows[0] : [];

    // Find a representative non-empty row (skipping dashboard title/summary rows if needed)
    const startIdx = hasHeader ? 1 : 0;
    let sampleRow = importRawRows[startIdx] || [];
    for (let r = startIdx; r < Math.min(importRawRows.length, 40); r++) {
      const row = importRawRows[r];
      const hasRp = row.some((c) => /rp\s*\d/i.test(c));
      if (hasRp && row.filter((c) => c !== '').length >= 2) {
        sampleRow = row;
        break;
      }
    }

    const colSelectIds = ['mapDescCol', 'mapAmountCol', 'mapDateCol', 'mapAccountCol', 'mapCategoryCol', 'mapTypeCol'];
    colSelectIds.forEach((id) => {
      const sel = document.getElementById(id);
      sel.innerHTML = '<option value="-1">(Tidak ada)</option>';
      for (let i = 0; i < maxCols; i++) {
        const previewText = (headerRow[i] || sampleRow[i] || 'kosong').slice(0, 18);
        const label = `Kolom ${i + 1} (${previewText})`;
        sel.add(new Option(label, String(i)));
      }
    });

    // Auto-guess columns by scanning up to 30 rows
    let descIdx = -1;
    let amtIdx = -1;
    let dateIdx = -1;
    let accIdx = -1;
    let catIdx = -1;
    let typeIdx = -1;

    for (let i = 0; i < maxCols; i++) {
      const h = (headerRow[i] || '').toLowerCase();
      const colVals = importRawRows.slice(startIdx, startIdx + 30).map((r) => (r[i] || '').trim()).filter(Boolean);
      const rpCount = colVals.filter((v) => /rp\s*\d/i.test(v)).length;
      const dateCount = colVals.filter((v) => /^\d{4}-\d{2}-\d{2}$|^\d{1,2}[\/\-]\d{1,2}[\/\-]\d{2,4}$/.test(v)).length;
      const accCount = colVals.filter((v) =>
        state.accounts.some((a) => v.toLowerCase().includes(a.name.toLowerCase())) || /^account\s*\d/i.test(v)
      ).length;

      if (amtIdx === -1 && (/nominal|jumlah|amount|harga/.test(h) || rpCount >= 2 || (sampleRow[i] && /rp\s*\d/i.test(sampleRow[i])))) {
        amtIdx = i;
      } else if (dateIdx === -1 && (/tanggal|tgl|date/.test(h) || dateCount >= 2)) {
        dateIdx = i;
      } else if (accIdx === -1 && (/akun|bank|account|rekening|dompet/.test(h) || accCount >= 2)) {
        accIdx = i;
      } else if (typeIdx === -1 && /tipe|type|jenis/.test(h)) {
        typeIdx = i;
      } else if (descIdx === -1 && (/keterangan|deskripsi|desc|catatan|item|keperluan/.test(h) || colVals.length >= 2)) {
        descIdx = i;
      } else if (catIdx === -1 && (/kategori|category|tag/.test(h) || colVals.length >= 1)) {
        catIdx = i;
      }
    }

    document.getElementById('mapDescCol').value = String(descIdx);
    document.getElementById('mapAmountCol').value = String(amtIdx);
    document.getElementById('mapDateCol').value = String(dateIdx);
    document.getElementById('mapAccountCol').value = String(accIdx);
    document.getElementById('mapCategoryCol').value = String(catIdx);
    document.getElementById('mapTypeCol').value = String(typeIdx);
  }

  // Detect Nazila's Google Sheets "Dashboard" layout (Expenditure on left + Income on right)
  function tryExtractGoogleSheetDashboard(rows) {
    let headerRowIdx = -1;
    let expCol = -1;
    let incCol = -1;

    for (let r = 0; r < Math.min(rows.length, 30); r++) {
      for (let c = 0; c < rows[r].length; c++) {
        const val = (rows[r][c] || '').trim().toLowerCase();
        if (val === 'expenditure') expCol = c;
        if (val === 'income') incCol = c;
      }
      if (expCol !== -1 || incCol !== -1) {
        headerRowIdx = r;
        break;
      }
    }

    if (headerRowIdx === -1) return null;

    const defAcc = document.getElementById('importDefaultAccount').value;
    const defDate = document.getElementById('importDefaultDate').value || getTodayISO();
    let activeYear = Number(defDate.slice(0, 4)) || new Date().getFullYear();
    let currentSectionDate = defDate;
    const extracted = [];

    for (let r = headerRowIdx + 1; r < rows.length; r++) {
      const row = rows[r];

      // Check if an outer year column (e.g. Col A with "2025" / "2026", even if merged) specifies the year
      if (expCol >= 2) {
        for (let c = 0; c < expCol - 1; c++) {
          const yearMatch = (row[c] || '').trim().match(/^(20\d{2})$/);
          if (yearMatch) {
            activeYear = Number(yearMatch[1]);
          }
        }
      }

      const expAmt = expCol !== -1 ? parseRupiahAmount(row[expCol + 2]) : 0;
      const incAmt = incCol !== -1 ? parseRupiahAmount(row[incCol + 2]) : 0;

      // If this row is a month separator / header (no transaction amount), check for month name
      if (expAmt === 0 && incAmt === 0) {
        for (let c = 0; c < row.length; c++) {
          const hinted = parseMonthHint(row[c], activeYear);
          if (hinted) {
            currentSectionDate = hinted;
            break;
          }
        }
        continue;
      }

      // Left side: Expenditure (optional date/month at expCol-1, desc at expCol, cat at expCol+1, amt at expCol+2, acc at expCol+3)
      if (expCol !== -1 && expAmt > 0) {
        const rawDate = expCol > 0 ? (row[expCol - 1] || '').trim() : '';
        const desc = (row[expCol] || '').trim();
        const cat = (row[expCol + 1] || '').trim();
        const accRaw = (row[expCol + 3] || '').trim();
        const explicitDate = parseMonthHint(rawDate, activeYear)
          || parseFlexibleDate(rawDate, '')
          || parseMonthHint(cat, activeYear);
        if (explicitDate) {
          currentSectionDate = explicitDate;
        }
        const txDate = explicitDate || currentSectionDate;
        if (desc) {
          extracted.push({
            type: 'expense',
            desc,
            category: cat || 'Lainnya',
            date: txDate,
            accountId: matchAccountByName(accRaw, defAcc),
            amount: expAmt
          });
        }
      }
      // Right side: Income (optional date/month at incCol-1 or Col B/A, desc at incCol, cat at incCol+1, amt at incCol+2, acc at incCol+3)
      if (incCol !== -1 && incAmt > 0) {
        const expDateCol = expCol > 0 ? (row[expCol - 1] || '').trim() : '';
        const rawDate = (incCol > 0 ? (row[incCol - 1] || '').trim() : '') || expDateCol;
        const desc = (row[incCol] || '').trim();
        const cat = (row[incCol + 1] || '').trim();
        const accRaw = (row[incCol + 3] || '').trim();
        const explicitDate = parseMonthHint(rawDate, activeYear)
          || parseFlexibleDate(rawDate, '')
          || parseMonthHint(cat, activeYear);
        if (explicitDate) {
          currentSectionDate = explicitDate;
        }
        const txDate = explicitDate || currentSectionDate;
        if (desc) {
          extracted.push({
            type: 'income',
            desc,
            category: cat || 'Lainnya',
            date: txDate,
            accountId: matchAccountByName(accRaw, defAcc),
            amount: incAmt
          });
        }
      }
    }

    return extracted.length > 0 ? extracted : null;
  }

  function getMappedImportTransactions() {
    // First, check if it's Nazila's Google Sheet Dashboard CSV (with Expenditure / Income headers)
    const smartSheetTxs = tryExtractGoogleSheetDashboard(importRawRows);
    if (smartSheetTxs) return smartSheetTxs;

    const hasHeader = document.getElementById('importHasHeader').checked;
    const dataRows = hasHeader ? importRawRows.slice(1) : importRawRows;

    const descCol = Number(document.getElementById('mapDescCol').value);
    const amtCol = Number(document.getElementById('mapAmountCol').value);
    const dateCol = Number(document.getElementById('mapDateCol').value);
    const accCol = Number(document.getElementById('mapAccountCol').value);
    const catCol = Number(document.getElementById('mapCategoryCol').value);
    const typeCol = Number(document.getElementById('mapTypeCol').value);

    const defType = document.getElementById('importDefaultType').value;
    const defAcc = document.getElementById('importDefaultAccount').value;
    const defDate = document.getElementById('importDefaultDate').value || getTodayISO();

    const mapped = [];
    dataRows.forEach((r) => {
      const amount = amtCol >= 0 ? parseRupiahAmount(r[amtCol]) : 0;
      const desc = descCol >= 0 ? (r[descCol] || '').trim() : '';
      if (!amount || amount <= 0) return;

      mapped.push({
        type: typeCol >= 0 ? parseTypeValue(r[typeCol], defType) : defType,
        desc: desc || 'Import Excel',
        category: catCol >= 0 && r[catCol] ? r[catCol].trim() : 'Lainnya',
        date: dateCol >= 0 ? parseFlexibleDate(r[dateCol], defDate) : defDate,
        accountId: accCol >= 0 ? matchAccountByName(r[accCol], defAcc) : defAcc,
        amount
      });
    });
    return mapped;
  }

  function renderImportPreview() {
    const section = document.getElementById('importMappingSection');
    const confirmBtn = document.getElementById('btnConfirmImportExcel');
    if (importRawRows.length === 0) {
      section.classList.add('hidden');
      confirmBtn.disabled = true;
      return;
    }

    section.classList.remove('hidden');
    const txs = getMappedImportTransactions();
    const accMap = {};
    state.accounts.forEach((a) => { accMap[a.id] = a.name; });

    document.getElementById('importPreviewTitle').textContent =
      `Preview: ${txs.length} transaksi valid siap di-import (menampilkan maks. 5 baris)`;

    const tbody = document.getElementById('importPreviewBody');
    tbody.innerHTML = '';
    txs.slice(0, 5).forEach((tx) => {
      const tr = document.createElement('tr');
      const isInc = tx.type === 'income';
      tr.innerHTML = `
        <td>${formatDateDisplay(tx.date)}</td>
        <td><span class="badge ${isInc ? 'badge-income' : 'badge-expense'}">${isInc ? 'Pemasukan' : 'Pengeluaran'}</span></td>
        <td>${escapeHtml(tx.desc)}</td>
        <td>${escapeHtml(accMap[tx.accountId] || tx.accountId)}</td>
        <td class="text-right ${isInc ? 'amount-income' : 'amount-expense'}">${isInc ? '+' : '-'}${formatRupiah(tx.amount)}</td>
      `;
      tbody.appendChild(tr);
    });

    confirmBtn.disabled = txs.length === 0;
  }

  function handleImportText(text) {
    importRawRows = parseDelimitedText(text);
    if (importRawRows.length > 0) {
      buildImportColumnSelectors();
    }
    renderImportPreview();
  }

  function initExcelImportEvents() {
    document.getElementById('btnOpenImportExcel').addEventListener('click', () => {
      closeModal('exportModal');
      importRawRows = [];
      document.getElementById('importPasteArea').value = '';
      document.getElementById('importCsvFileInput').value = '';
      document.getElementById('importDefaultDate').value = getTodayISO();

      const defAccSel = document.getElementById('importDefaultAccount');
      defAccSel.innerHTML = '';
      state.accounts.forEach((a) => defAccSel.add(new Option(a.name, a.id)));

      renderImportPreview();
      openModal('importExcelModal');
    });

    document.getElementById('importPasteArea').addEventListener('input', (e) => {
      handleImportText(e.target.value);
    });

    document.getElementById('importCsvFileInput').addEventListener('change', (e) => {
      const file = e.target.files[0];
      if (!file) return;
      const reader = new FileReader();
      reader.onload = () => {
        document.getElementById('importPasteArea').value = reader.result;
        handleImportText(reader.result);
      };
      reader.readAsText(file);
    });

    document.getElementById('importHasHeader').addEventListener('change', () => {
      if (importRawRows.length > 0) {
        buildImportColumnSelectors();
        renderImportPreview();
      }
    });

    [
      'mapDescCol', 'mapAmountCol', 'mapDateCol', 'mapAccountCol',
      'mapCategoryCol', 'mapTypeCol', 'importDefaultType',
      'importDefaultAccount', 'importDefaultDate'
    ].forEach((id) => {
      document.getElementById(id).addEventListener('change', renderImportPreview);
    });

    document.getElementById('btnConfirmImportExcel').addEventListener('click', () => {
      const txs = getMappedImportTransactions();
      if (txs.length === 0) return;

      const now = Date.now();
      txs.forEach((tx, idx) => {
        state.transactions.push({
          id: `tx_${now}_${idx}_${Math.random().toString(36).slice(2, 6)}`,
          ...tx,
          createdAt: now + idx
        });
      });

      saveState();
      if (document.getElementById('importAutoArchivePast')?.checked) {
        const archivedBooks = archivePastTransactions();
        saveState();
        render();
        closeModal('importExcelModal');
        if (archivedBooks > 0) {
          showToast(`${txs.length} transaksi di-import & ${archivedBooks} buku bulan lalu masuk ke History! 🎉`);
        } else {
          showToast(`${txs.length} transaksi dari Excel/Sheets berhasil di-import! 🎉`);
        }
        return;
      }

      render();
      closeModal('importExcelModal');
      showToast(`${txs.length} transaksi dari Excel/Sheets berhasil di-import! 🎉`);
    });
  }

  // ==================== SPLIT PAST MONTHS INTO HISTORY ====================
  function getCycleInfoForDate(isoDate, closingDay = 25) {
    const [yStr, mStr, dStr] = (isoDate || getTodayISO()).split('-');
    const y = Number(yStr) || new Date().getFullYear();
    const m = Number(mStr) || 1;
    const d = Number(dStr) || 1;
    const cDay = Number(closingDay) || 25;

    if (cDay <= 27) {
      let startY = y;
      let startM = m;
      if (d < cDay) {
        startM -= 1;
        if (startM < 1) {
          startM = 12;
          startY -= 1;
        }
      }
      let endY = startY;
      let endM = startM + 1;
      if (endM > 12) {
        endM = 1;
        endY += 1;
      }
      const key = `${startY}-${String(startM).padStart(2, '0')}`;
      const sMonth = MONTH_NAMES[startM - 1].slice(0, 3);
      const eMonth = MONTH_NAMES[endM - 1].slice(0, 3);
      const label = startY === endY
        ? `${cDay} ${sMonth} - ${cDay} ${eMonth} ${endY}`
        : `${cDay} ${sMonth} ${startY} - ${cDay} ${eMonth} ${endY}`;
      return { key, label, endDate: `${endY}-${String(endM).padStart(2, '0')}-${String(cDay).padStart(2, '0')}` };
    }

    const key = `${y}-${String(m).padStart(2, '0')}`;
    const label = `${MONTH_NAMES[m - 1]} ${y}`;
    return { key, label, endDate: `${y}-${String(m).padStart(2, '0')}-${String(Math.min(28, cDay)).padStart(2, '0')}` };
  }

  function hasPastCycleTransactions() {
    const activeKey = getCycleInfoForDate(getTodayISO(), state.closingDay).key;
    return state.transactions.some((tx) => getCycleInfoForDate(tx.date, state.closingDay).key < activeKey);
  }

  function archivePastTransactions() {
    const closingDay = Number(state.closingDay) || 25;
    const activeKey = getCycleInfoForDate(getTodayISO(), closingDay).key;

    const groups = {};
    const remaining = [];

    state.transactions.forEach((tx) => {
      const info = getCycleInfoForDate(tx.date, closingDay);
      if (info.key < activeKey) {
        if (!groups[info.key]) {
          groups[info.key] = { info, txs: [] };
        }
        groups[info.key].txs.push(tx);
      } else {
        remaining.push(tx);
      }
    });

    const sortedKeys = Object.keys(groups).sort();
    if (sortedKeys.length === 0) return 0;

    // Track running balances per account starting from current carriedBalance
    const runningBalances = {};
    state.accounts.forEach((acc) => {
      runningBalances[acc.id] = Number(acc.carriedBalance) || 0;
    });

    const newArchiveEntries = [];
    sortedKeys.forEach((key) => {
      const { info, txs } = groups[key];
      let totalIncome = 0;
      let totalExpense = 0;

      txs.forEach((tx) => {
        const amt = Number(tx.amount) || 0;
        if (tx.type === 'transfer') {
          if (tx.fromAccountId in runningBalances) runningBalances[tx.fromAccountId] -= amt;
          if (tx.toAccountId in runningBalances) runningBalances[tx.toAccountId] += amt;
        } else if (tx.type === 'income') {
          totalIncome += amt;
          if (tx.accountId in runningBalances) runningBalances[tx.accountId] += amt;
        } else {
          totalExpense += amt;
          if (tx.accountId in runningBalances) runningBalances[tx.accountId] -= amt;
        }
      });

      const endingBalances = {};
      let totalAssets = 0;
      state.accounts.forEach((acc) => {
        const bal = runningBalances[acc.id] || 0;
        totalAssets += bal;
        endingBalances[acc.id] = { name: acc.name, balance: bal };
      });

      newArchiveEntries.push({
        id: `hist_${key}_${Date.now()}_${Math.random().toString(36).slice(2, 5)}`,
        periodName: info.label,
        closedAt: info.endDate,
        note: 'Arsip otomatis dari data sebelumnya',
        totalIncome,
        totalExpense,
        netCashflow: totalIncome - totalExpense,
        totalAssets,
        endingBalances,
        transactions: txs
      });
    });

    // Update carriedBalance to the latest archived ending balances
    state.accounts = state.accounts.map((acc) => ({
      ...acc,
      carriedBalance: runningBalances[acc.id] ?? acc.carriedBalance
    }));

    // Prepend newest-first into state.history
    state.history = [...newArchiveEntries.reverse(), ...state.history];
    state.transactions = remaining;
    return newArchiveEntries.length;
  }

  // ==================== CUSTOM BOARDS (DASHBOARD TERPISAH) ====================
  function switchMainTab(tabName) {
    document.querySelectorAll('.nav-tab').forEach((b) => b.classList.remove('active'));
    document.querySelectorAll('.tab-content').forEach((c) => c.classList.remove('active'));

    const summary = computeSummary();
    if (tabName === 'custom' && activeCustomBoardId) {
      const board = (state.customBoards || []).find((b) => b.id === activeCustomBoardId);
      const activeBtn = document.querySelector(`.nav-tab[data-custom-board="${activeCustomBoardId}"]`);
      if (activeBtn) activeBtn.classList.add('active');
      document.getElementById('tab-custom').classList.add('active');
      if (board) renderHeroForCustomBoard(board);
    } else {
      const btn = document.querySelector(`.nav-tab[data-tab="${tabName}"]`);
      if (btn) btn.classList.add('active');
      const panel = document.getElementById(`tab-${tabName}`);
      if (panel) panel.classList.add('active');
      renderHeroForMain(summary);
    }
  }

  function renderCustomBoardTabs() {
    const container = document.getElementById('customBoardTabsContainer');
    if (!container) return;
    container.innerHTML = '';

    (state.customBoards || []).forEach((board) => {
      const btn = document.createElement('button');
      btn.type = 'button';
      btn.className = `nav-tab ${activeCustomBoardId === board.id ? 'active' : ''}`;
      btn.dataset.customBoard = board.id;
      btn.innerHTML = `📌 ${escapeHtml(board.name)} <span class="tab-count">${(board.items || []).length}</span>`;
      btn.addEventListener('click', () => {
        activeCustomBoardId = board.id;
        switchMainTab('custom');
        renderActiveCustomBoard();
      });
      container.appendChild(btn);
    });
  }

  function renderActiveCustomBoard() {
    if (!activeCustomBoardId) return;
    const board = (state.customBoards || []).find((b) => b.id === activeCustomBoardId);
    if (!board) {
      activeCustomBoardId = null;
      switchMainTab('dashboard');
      return;
    }

    document.getElementById('customBoardTitle').textContent = `📌 ${board.name}`;
    const items = board.items || [];
    let totalInc = 0;
    let totalExp = 0;
    items.forEach((it) => {
      if (it.type === 'income') totalInc += Number(it.amount) || 0;
      else totalExp += Number(it.amount) || 0;
    });
    const target = Number(board.target) || 0;
    const net = (target > 0 && totalInc === 0) ? (target - totalExp) : (totalInc - totalExp);

    document.getElementById('cbTargetText').textContent = target > 0 ? formatRupiah(target) : '-';
    document.getElementById('cbIncomeText').textContent = formatRupiah(totalInc);
    document.getElementById('cbExpenseText').textContent = formatRupiah(totalExp);
    document.getElementById('cbNetText').textContent = formatRupiah(net);
    document.getElementById('cbItemCountSub').textContent = `${items.length} catatan`;

    const tbody = document.getElementById('cbTableBody');
    const emptyEl = document.getElementById('cbEmptyState');
    tbody.innerHTML = '';
    if (items.length === 0) {
      emptyEl.classList.remove('hidden');
      return;
    }
    emptyEl.classList.add('hidden');

    items
      .slice()
      .sort((a, b) => b.date.localeCompare(a.date))
      .forEach((it) => {
        const isInc = it.type === 'income';
        const tr = document.createElement('tr');
        tr.innerHTML = `
          <td>${formatDateDisplay(it.date)}</td>
          <td><span class="badge ${isInc ? 'badge-income' : 'badge-expense'}">${isInc ? 'Pemasukan' : 'Pengeluaran'}</span></td>
          <td><strong>${escapeHtml(it.desc)}</strong></td>
          <td class="text-right ${isInc ? 'amount-income' : 'amount-expense'}">${isInc ? '+' : '-'}${formatRupiah(it.amount)}</td>
          <td class="text-center"><button class="btn-icon" data-del-cb-item="${it.id}" title="Hapus">🗑️</button></td>
        `;
        tbody.appendChild(tr);
      });
  }

  function initCustomBoardEvents() {
    document.getElementById('cbItemDate').value = getTodayISO();

    document.getElementById('btnAddCustomBoard').addEventListener('click', () => {
      editingCustomBoardId = null;
      document.getElementById('customBoardModalTitle').textContent = '➕ Buat Dashboard Terpisah';
      document.getElementById('cbNameInput').value = '';
      document.getElementById('cbTargetInput').value = '';
      openModal('customBoardModal');
    });

    document.getElementById('btnEditCustomBoard').addEventListener('click', () => {
      const board = (state.customBoards || []).find((b) => b.id === activeCustomBoardId);
      if (!board) return;
      editingCustomBoardId = board.id;
      document.getElementById('customBoardModalTitle').textContent = '✏️ Edit Dashboard';
      document.getElementById('cbNameInput').value = board.name;
      document.getElementById('cbTargetInput').value = board.target ? formatInputNumber(board.target) : '';
      openModal('customBoardModal');
    });

    document.getElementById('btnDeleteCustomBoard').addEventListener('click', () => {
      const board = (state.customBoards || []).find((b) => b.id === activeCustomBoardId);
      if (!board) return;
      if (confirm(`Hapus dashboard "${board.name}" beserta semua catatannya?`)) {
        state.customBoards = state.customBoards.filter((b) => b.id !== board.id);
        activeCustomBoardId = null;
        saveState();
        render();
        switchMainTab('dashboard');
        showToast('Dashboard terpisah dihapus.');
      }
    });

    document.getElementById('customBoardForm').addEventListener('submit', (e) => {
      e.preventDefault();
      const name = document.getElementById('cbNameInput').value.trim();
      const target = Math.max(0, parseInputNumber(document.getElementById('cbTargetInput').value));
      if (!name) return;

      if (editingCustomBoardId) {
        const board = state.customBoards.find((b) => b.id === editingCustomBoardId);
        if (board) {
          board.name = name;
          board.target = target;
        }
      } else {
        const newBoard = {
          id: `cb_${Date.now()}`,
          name,
          target,
          items: []
        };
        state.customBoards.push(newBoard);
        activeCustomBoardId = newBoard.id;
      }

      saveState();
      render();
      if (activeCustomBoardId) switchMainTab('custom');
      closeModal('customBoardModal');
      showToast('Dashboard berhasil disimpan! 📌');
    });

    document.getElementById('customBoardItemForm').addEventListener('submit', (e) => {
      e.preventDefault();
      const board = (state.customBoards || []).find((b) => b.id === activeCustomBoardId);
      if (!board) return;

      const type = document.getElementById('cbItemType').value;
      const desc = document.getElementById('cbItemDesc').value.trim();
      const amount = parseInputNumber(document.getElementById('cbItemAmount').value);
      const date = document.getElementById('cbItemDate').value || getTodayISO();

      if (!desc || !amount || amount <= 0) {
        showToast('Isi keterangan dan nominal yang valid ya!');
        return;
      }

      board.items.push({
        id: `cbi_${Date.now()}_${Math.random().toString(36).slice(2, 5)}`,
        type,
        desc,
        amount,
        date
      });

      saveState();
      renderCustomBoardTabs();
      renderActiveCustomBoard();
      renderHeroForCustomBoard(board);
      document.getElementById('cbItemDesc').value = '';
      document.getElementById('cbItemAmount').value = '';
      document.getElementById('cbItemDate').value = getTodayISO();
      showToast('Catatan ditambahkan!');
    });

    document.getElementById('cbTableBody').addEventListener('click', (e) => {
      const btn = e.target.closest('[data-del-cb-item]');
      if (!btn) return;
      const board = (state.customBoards || []).find((b) => b.id === activeCustomBoardId);
      if (!board) return;
      board.items = board.items.filter((it) => it.id !== btn.dataset.delCbItem);
      saveState();
      renderCustomBoardTabs();
      renderActiveCustomBoard();
      renderHeroForCustomBoard(board);
    });
  }

  // ==================== CLOUD SYNC (FIREBASE FIRESTORE) ====================
  const CLOUD_CFG_KEY = 'nazila_cloud_cfg_v1';
  const DEFAULT_CLOUD_CFG = {
    config: {
      apiKey: 'AIzaSyDTmfcIWwFofZKtLSxjB0aFap1dFYtV-vo',
      authDomain: 'tabungan-nazila.firebaseapp.com',
      projectId: 'tabungan-nazila',
      storageBucket: 'tabungan-nazila.firebasestorage.app',
      messagingSenderId: '222567732115',
      appId: '1:222567732115:web:d04b9e198120741e244e66'
    },
    syncId: 'nabung1011'
  };
  let cloudDb = null;
  let cloudUnsubscribe = null;
  let cloudSyncId = '';
  let isApplyingCloudUpdate = false;

  function loadCloudCfg() {
    try {
      const raw = localStorage.getItem(CLOUD_CFG_KEY);
      return raw ? JSON.parse(raw) : null;
    } catch {
      return null;
    }
  }

  function parseFirebaseConfigInput(raw) {
    const str = String(raw || '').trim();
    if (!str) return null;
    const cfgMarker = str.indexOf('firebaseConfig');
    const searchFrom = cfgMarker !== -1 ? cfgMarker : 0;
    const start = str.indexOf('{', searchFrom);
    const end = str.indexOf('}', start);
    if (start === -1 || end === -1 || end <= start) return null;

    const objStr = str.slice(start, end + 1);
    const parsed = {};
    const pairRe = /["']?([a-zA-Z0-9_]+)["']?\s*:\s*["']([^"']+)["']/g;
    let m;
    while ((m = pairRe.exec(objStr)) !== null) {
      parsed[m[1]] = m[2];
    }

    if (parsed.apiKey && parsed.projectId) return parsed;
    return null;
  }

  function updateCloudStatusUI(connected, extraText = '') {
    const badge = document.getElementById('cloudSyncBadge');
    const box = document.getElementById('cloudSyncStatusBox');
    const disBtn = document.getElementById('btnDisconnectCloud');
    if (badge) badge.textContent = connected ? 'Tersinkron ✓' : 'Cloud Sync';
    if (box) {
      box.classList.toggle('connected', connected);
      box.innerHTML = connected
        ? `Status: <strong>Terhubung ke Cloud (${escapeHtml(cloudSyncId)})</strong> ${extraText}`
        : 'Status: <strong>Belum terhubung (masih tersimpan lokal di browser ini)</strong>';
    }
    if (disBtn) disBtn.classList.toggle('hidden', !connected);
  }

  async function pushStateToCloud() {
    if (!cloudDb || !cloudSyncId || isApplyingCloudUpdate) return;
    try {
      const payload = JSON.parse(JSON.stringify(state));
      await cloudDb.collection('nabung_sync').doc(cloudSyncId).set(payload);
    } catch {
      // Ignore transient network errors; localStorage/IDB still holds latest state
    }
  }

  async function connectToFirebaseCloud(cfg, syncId, showFeedback = false) {
    if (typeof firebase === 'undefined' || !firebase.firestore) {
      if (showFeedback) showToast('Firebase SDK gagal dimuat (cek koneksi internet).');
      return false;
    }

    try {
      if (cloudUnsubscribe) {
        cloudUnsubscribe();
        cloudUnsubscribe = null;
      }
      const appName = 'nazilaNabungApp';
      const existingApp = firebase.apps.find((a) => a.name === appName);
      const app = existingApp || firebase.initializeApp(cfg, appName);
      cloudDb = app.firestore();
      cloudSyncId = syncId;

      const docRef = cloudDb.collection('nabung_sync').doc(syncId);
      const snap = await docRef.get();
      const localHasData = state.transactions.length > 0 || state.history.length > 0 || (state.customBoards || []).length > 0;

      if (snap.exists) {
        const cloudData = snap.data();
        const cloudSavedAt = cloudData?._savedAt || 0;
        const localSavedAt = state._savedAt || 0;
        const cloudHasData = (cloudData?.transactions?.length > 0) || (cloudData?.history?.length > 0) || (cloudData?.customBoards?.length > 0);

        if (cloudHasData && (cloudSavedAt > localSavedAt || !localHasData)) {
          isApplyingCloudUpdate = true;
          state = { ...createDefaultState(), ...cloudData };
          saveState(true);
          render();
          isApplyingCloudUpdate = false;
        } else if (localHasData && (!cloudHasData || localSavedAt > cloudSavedAt)) {
          await pushStateToCloud();
        }
      } else if (localHasData) {
        await pushStateToCloud();
      }

      // Real-time listener for changes from other devices (HP <-> Laptop)
      cloudUnsubscribe = docRef.onSnapshot((liveSnap) => {
        if (!liveSnap.exists || liveSnap.metadata.hasPendingWrites) return;
        const cloudData = liveSnap.data();
        if (!cloudData || !Array.isArray(cloudData.accounts)) return;
        const cloudHasData = (cloudData.transactions?.length > 0) || (cloudData.history?.length > 0) || (cloudData.customBoards?.length > 0);
        const localHasData = state.transactions.length > 0 || state.history.length > 0 || (state.customBoards || []).length > 0;
        if (!cloudHasData && localHasData) return;
        if ((cloudData._savedAt || 0) > (state._savedAt || 0)) {
          isApplyingCloudUpdate = true;
          state = { ...createDefaultState(), ...cloudData };
          saveState(true);
          render();
          isApplyingCloudUpdate = false;
          showToast('Data tersinkron dari perangkat lain! ☁️');
        }
      });

      updateCloudStatusUI(true);
      if (showFeedback) showToast('Cloud Sync aktif! HP & Laptop sekarang tersinkron ☁️');
      return true;
    } catch (err) {
      updateCloudStatusUI(false);
      const msg = err?.message || String(err);
      if (showFeedback) {
        alert(`Gagal terhubung ke Firebase: ${msg}`);
      } else {
        updateCloudStatusUI(false, `(${msg})`);
      }
      return false;
    }
  }

  function initCloudSyncEvents() {
    const saved = loadCloudCfg() || DEFAULT_CLOUD_CFG;
    if (saved && saved.config && saved.syncId) {
      document.getElementById('cloudFirebaseConfig').value = JSON.stringify(saved.config, null, 2);
      document.getElementById('cloudSyncId').value = saved.syncId;
      connectToFirebaseCloud(saved.config, saved.syncId, false);
    }

    document.getElementById('btnCloudSync').addEventListener('click', () => {
      openModal('cloudSyncModal');
    });

    document.getElementById('btnConnectCloud').addEventListener('click', async () => {
      const rawCfg = document.getElementById('cloudFirebaseConfig').value;
      const syncId = document.getElementById('cloudSyncId').value.trim().replace(/[^a-zA-Z0-9_-]/g, '-');
      const parsedCfg = parseFirebaseConfigInput(rawCfg);

      if (!parsedCfg) {
        alert('Format firebaseConfig belum valid. Copy bagian { apiKey: "...", projectId: "..." } dari Firebase Console ya.');
        return;
      }
      if (!syncId) {
        alert('Isi Kode Sync Pribadi dulu ya (misal: nazila-nabung-2026).');
        return;
      }

      localStorage.setItem(CLOUD_CFG_KEY, JSON.stringify({ config: parsedCfg, syncId }));
      const ok = await connectToFirebaseCloud(parsedCfg, syncId, true);
      if (ok) closeModal('cloudSyncModal');
    });

    document.getElementById('btnDisconnectCloud').addEventListener('click', () => {
      if (cloudUnsubscribe) {
        cloudUnsubscribe();
        cloudUnsubscribe = null;
      }
      cloudDb = null;
      cloudSyncId = '';
      localStorage.removeItem(CLOUD_CFG_KEY);
      updateCloudStatusUI(false);
      showToast('Cloud Sync diputuskan.');
    });
  }

  initEvents();
  render();

  // Sync from IndexedDB if localStorage was cleared by browser on file:// refresh
  idbLoad().then((idbState) => {
    if (idbState && Array.isArray(idbState.accounts)) {
      const localSavedAt = state._savedAt || 0;
      const idbSavedAt = idbState._savedAt || 0;
      if (idbSavedAt > localSavedAt || (state.transactions.length === 0 && idbState.transactions?.length > 0)) {
        state = { ...createDefaultState(), ...idbState };
        try {
          localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
        } catch { /* ignore */ }
        render();
      }
    }
  });
})();
