// If path is /pay or /p, immediately stop and redirect to pay.html
if (window.location.pathname.toLowerCase().includes('/pay') || window.location.pathname === '/p' || window.location.pathname.startsWith('/p/')) {
  window.location.replace('/pay.html' + window.location.search);
}

// Firebase Configuration
const firebaseConfig = {
  authDomain: "asp-schemes.firebaseapp.com",
  databaseURL: "https://asp-schemes-default-rtdb.asia-southeast1.firebasedatabase.app",
  projectId: "asp-schemes",
  storageBucket: "asp-schemes.firebasestorage.app"
};

// Global State
const state = {
  token: localStorage.getItem('aj_token') || '',
  currentUser: null,
  currentView: 'customers',
  previousView: 'customers',
  selectedCustomerKey: null,
  currentCustomer: null,
  currentTransaction: null,
  searchQuery: '',
  currentPage: 1,
  limit: 20,
  totalPages: 1,
  
  // Real live Firebase records
  rawCustomers: {},
  rawTransactions: {},
  customersList: [],
  filteredCustomers: [],
  
  activeReceipt: null,
  firebaseApp: null,
  firebaseDb: null,
  firebaseConnected: false,
  isDataLoaded: false
};

// ----------------- FIREBASE INITIALIZATION & REALTIME LISTENERS -----------------
function initFirebase() {
  try {
    if (typeof firebase !== 'undefined') {
      if (!firebase.apps.length) {
        state.firebaseApp = firebase.initializeApp(firebaseConfig);
      } else {
        state.firebaseApp = firebase.app();
      }
      state.firebaseDb = firebase.database();

      // Listen for online/offline status
      const connectedRef = state.firebaseDb.ref('.info/connected');
      connectedRef.on('value', (snap) => {
        state.firebaseConnected = !!snap.val();
        updateFirebaseStatusIndicator(state.firebaseConnected);
      });

      // Attach Realtime Database Listeners for Customers & Transactions
      attachRealtimeDataListeners();
    }
  } catch (err) {
    console.error('Firebase initialization error:', err);
    showToast('Failed to connect to Firebase', 'error');
  }
}

function updateFirebaseStatusIndicator(isConnected) {
  const indicator = document.getElementById('firebase-live-indicator');
  if (!indicator) return;

  if (isConnected) {
    indicator.className = 'inline-flex items-center gap-1.5 px-2 py-0.5 text-xs font-semibold rounded-full bg-emerald-50 text-emerald-700 border border-emerald-200';
    indicator.innerHTML = `<span class="w-1.5 h-1.5 rounded-full bg-emerald-500 animate-pulse"></span><span>Firebase Live (${state.customersList.length} Customers)</span>`;
  } else {
    indicator.className = 'inline-flex items-center gap-1.5 px-2 py-0.5 text-xs font-semibold rounded-full bg-amber-50 text-amber-700 border border-amber-200';
    indicator.innerHTML = `<span class="w-1.5 h-1.5 rounded-full bg-amber-500"></span><span>Connecting to Firebase...</span>`;
  }
}

function attachRealtimeDataListeners() {
  if (!state.firebaseDb) return;

  const loadingEl = document.getElementById('customers-loading');
  if (loadingEl) loadingEl.classList.remove('hidden');

  // 1. Listen to customers
  const customersRef = state.firebaseDb.ref('customers');
  customersRef.on('value', (snapshot) => {
    state.rawCustomers = snapshot.val() || {};
    processData();
  }, (err) => {
    console.error('Firebase customers read error:', err);
    showToast('Error reading Firebase customers', 'error');
  });

  // 2. Listen to transactions
  const txnsRef = state.firebaseDb.ref('transactions');
  txnsRef.on('value', (snapshot) => {
    state.rawTransactions = snapshot.val() || {};
    processData();
  }, (err) => {
    console.error('Firebase transactions read error:', err);
  });
}

function processData() {
  // Convert customers map to structured list
  const list = [];
  for (const [key, val] of Object.entries(state.rawCustomers)) {
    if (val && typeof val === 'object') {
      const sno = parseInt(val.sno || val.id || 0, 10);
      const cardNo = String(val.cardNo || val.card_number || sno).trim();
      const cardFormatted = cardNo;
      
      list.push({
        key,
        id: val.id !== undefined ? val.id : sno,
        sno: sno,
        name: val.name || 'Unnamed Customer',
        phone: val.phone || '',
        cardNo: cardNo,
        cardFormatted: cardFormatted,
        amount: parseFloat(val.amount || 1000),
        address: val.address || '',
        isClosed: !!val.isClosed,
        status: val.isClosed ? 'Closed' : 'Active',
        raw: val
      });
    }
  }

  // Sort by Serial Number ascending
  list.sort((a, b) => a.sno - b.sno);
  state.customersList = list;
  state.isDataLoaded = true;

  updateFirebaseStatusIndicator(state.firebaseConnected);

  // Re-render current view with live data
  if (state.currentView === 'customers') {
    applyFilterAndRender();
  } else if (state.currentView === 'customer-details' && state.selectedCustomerKey) {
    const cust = state.customersList.find(c => c.key === state.selectedCustomerKey);
    if (cust) {
      state.currentCustomer = cust;
      renderCustomerDetails(cust);
    }
  } else if (state.currentView === 'daily-transactions') {
    const dateInput = document.getElementById('daily-date-picker');
    if (dateInput && dateInput.value) {
      renderDailyTransactions(dateInput.value);
    }
  }
}

// ----------------- CUSTOMER FILTER & SEARCH -----------------
function applyFilterAndRender() {
  const loading = document.getElementById('customers-loading');
  if (loading) loading.classList.add('hidden');

  let results = state.customersList;
  const q = state.searchQuery.toLowerCase().trim();

  if (q) {
    results = results.filter(c => {
      return (
        c.name.toLowerCase().includes(q) ||
        String(c.phone).includes(q) ||
        String(c.cardNo).toLowerCase().includes(q) ||
        String(c.cardFormatted).toLowerCase().includes(q) ||
        String(c.sno).includes(q) ||
        c.address.toLowerCase().includes(q)
      );
    });
  }

  state.filteredCustomers = results;
  state.totalPages = Math.max(1, Math.ceil(results.length / state.limit));
  if (state.currentPage > state.totalPages) {
    state.currentPage = state.totalPages;
  }

  renderCustomerSummaryHeader();
  renderCustomerGrid();
  renderPagination();
}

function handleSearch(val) {
  state.searchQuery = val.trim();
  const clearBtn = document.getElementById('search-clear-btn');
  if (val.length > 0) {
    clearBtn.classList.remove('hidden');
  } else {
    clearBtn.classList.add('hidden');
  }
  state.currentPage = 1;
  applyFilterAndRender();
}

function clearSearch() {
  document.getElementById('search-input').value = '';
  document.getElementById('search-clear-btn').classList.add('hidden');
  state.searchQuery = '';
  state.currentPage = 1;
  applyFilterAndRender();
}

function renderCustomerSummaryHeader() {
  const countLabel = document.getElementById('cust-count-label');
  const pageLabel = document.getElementById('cust-page-label');
  const total = state.filteredCustomers.length;

  if (total === 0) {
    countLabel.textContent = 'Showing 0 customers';
    pageLabel.textContent = 'Page 0 of 0';
    return;
  }

  const start = (state.currentPage - 1) * state.limit + 1;
  const end = Math.min(state.currentPage * state.limit, total);

  countLabel.textContent = `Showing ${start}-${end} of ${total} customers`;
  pageLabel.textContent = `Page ${state.currentPage} of ${state.totalPages}`;
}

function renderCustomerGrid() {
  const grid = document.getElementById('customers-grid');
  const empty = document.getElementById('customers-empty');

  if (!state.filteredCustomers || state.filteredCustomers.length === 0) {
    grid.innerHTML = '';
    empty.classList.remove('hidden');
    return;
  }

  empty.classList.add('hidden');

  const startIdx = (state.currentPage - 1) * state.limit;
  const endIdx = startIdx + state.limit;
  const pageItems = state.filteredCustomers.slice(startIdx, endIdx);

  grid.innerHTML = pageItems.map(c => `
    <div onclick="openCustomerDetails('${c.key}')"
      class="customer-card cursor-pointer bg-white rounded-xl p-5 border ${
        c.isClosed 
          ? 'border-red-200 border-l-4 border-l-red-500 bg-red-50/20' 
          : 'border-slate-200/90 border-l-[3px] border-l-blue-500'
      } shadow-sm hover:shadow-md transition flex flex-col justify-between">
      
      <!-- Top row: Name left, Card badge right -->
      <div class="flex items-start justify-between gap-2 mb-1.5">
        <h3 class="font-bold text-slate-900 text-base leading-snug line-clamp-1">${escapeHtml(c.name)}</h3>
        <span class="inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-bold ${
          c.isClosed ? 'bg-red-50 text-red-700 border border-red-200' : 'bg-[#e0f2fe] text-[#0284c7]'
        } flex-shrink-0">${escapeHtml(c.cardFormatted)}</span>
      </div>

      <!-- S.NO row -->
      <div class="text-xs font-semibold text-slate-500 mb-4 flex items-center justify-between">
        <span>S.NO: <strong class="text-slate-700">${c.sno}</strong></span>
        ${c.isClosed ? '<span class="text-xs px-2.5 py-0.5 rounded-full bg-red-100 text-red-700 font-bold border border-red-200">Closed</span>' : ''}
      </div>

      <!-- Bottom row: Amount left label, green amount value right -->
      <div class="flex items-center justify-between">
        <span class="text-xs text-slate-500 font-medium">Amount:</span>
        <span class="text-base font-bold ${c.isClosed ? 'text-slate-600' : 'text-emerald-600'}">${formatCurrency(c.amount)}</span>
      </div>
    </div>
  `).join('');

  lucide.createIcons({ root: grid });
}

function renderPagination() {
  const container = document.getElementById('pagination-controls');
  const total = state.totalPages;
  const current = state.currentPage;

  if (total <= 1) {
    container.innerHTML = '';
    return;
  }

  let html = `
    <button onclick="goToPage(${current - 1})" ${current === 1 ? 'disabled' : ''}
      class="px-3 py-1.5 rounded-lg border border-slate-200 text-sm font-medium text-slate-600 bg-white hover:bg-slate-50 disabled:opacity-40 disabled:cursor-not-allowed transition">
      Prev
    </button>
  `;

  for (let p = 1; p <= total; p++) {
    if (p === 1 || p === total || (p >= current - 1 && p <= current + 1)) {
      const active = p === current;
      html += `
        <button onclick="goToPage(${p})"
          class="w-9 h-9 rounded-lg text-sm font-semibold transition ${
            active 
              ? 'bg-[#0f172a] text-white shadow-sm' 
              : 'bg-white border border-slate-200 text-slate-700 hover:bg-slate-50'
          }">
          ${p}
        </button>
      `;
    } else if (p === current - 2 || p === current + 2) {
      html += `<span class="px-1 text-slate-400">...</span>`;
    }
  }

  html += `
    <button onclick="goToPage(${current + 1})" ${current === total ? 'disabled' : ''}
      class="px-3 py-1.5 rounded-lg border border-slate-200 text-sm font-medium text-slate-600 bg-white hover:bg-slate-50 disabled:opacity-40 disabled:cursor-not-allowed transition">
      Next
    </button>
  `;

  container.innerHTML = html;
}

function goToPage(page) {
  if (page >= 1 && page <= state.totalPages) {
    state.currentPage = page;
    applyFilterAndRender();
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }
}

// ----------------- CUSTOMER DETAILS & TRANSACTIONS -----------------
function openCustomerDetails(customerKey) {
  state.selectedCustomerKey = customerKey;
  const cust = state.customersList.find(c => c.key === customerKey);
  
  if (!cust) {
    showToast('Customer not found in Firebase', 'error');
    navigateBackToCustomers();
    return;
  }

  state.currentCustomer = cust;
  navigateView('customer-details');
  renderCustomerDetails(cust);
}

function getLocalTodayIso() {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}-${String(now.getDate()).padStart(2, '0')}`;
}

function getEffectiveCustomerId(customer) {
  if (!customer) return '';
  if (customer.id !== undefined && customer.id !== null && String(customer.id).trim() !== '') {
    return String(customer.id).trim();
  }
  if (customer.sno !== undefined && customer.sno !== null && String(customer.sno).trim() !== '') {
    return String(customer.sno).trim();
  }
  return '';
}

function getCustomersSharingId(customer) {
  const targetId = getEffectiveCustomerId(customer);
  if (!targetId) return [];
  return state.customersList.filter(other => other.key !== customer.key && getEffectiveCustomerId(other) === targetId);
}

function doesTransactionBelongToCustomer(t, customer) {
  if (!t || !customer) return false;
  // Prefer unique Firebase customerKey when present so profiles never collide
  if (t.customerKey !== undefined && t.customerKey !== null && String(t.customerKey).trim() !== '') {
    return Boolean(customer.key) && String(t.customerKey).trim() === String(customer.key);
  }

  const rawCid = t.customerId;
  if (rawCid === undefined || rawCid === null) return false;
  const tCid = String(rawCid).trim();
  if (!tCid) return false;

  if (customer.key && tCid === String(customer.key)) return true;
  if (customer.id !== undefined && customer.id !== null && String(customer.id).trim() !== '') {
    return tCid === String(customer.id).trim();
  }
  if (customer.sno !== undefined && customer.sno !== null && String(customer.sno).trim() !== '') {
    return tCid === String(customer.sno).trim();
  }
  return false;
}

function getCustomerTransactions(customer) {
  const txns = [];

  for (const [key, t] of Object.entries(state.rawTransactions)) {
    if (t && typeof t === 'object' && doesTransactionBelongToCustomer(t, customer)) {
      const instNum = parseInt(t.installmentNumber || t.installment_no || 0, 10);
      const amt = parseFloat(t.amount !== undefined ? t.amount : customer.amount);
      const dateStr = t.date || t.transaction_date || '-';
      
      txns.push({
        key,
        customerId: t.customerId,
        receiptNumber: t.receiptNumber || t.receipt_number || '0',
        installmentNumber: instNum,
        date: dateStr,
        paymentMethod: t.paymentMethod || t.payment_method || 'Cash',
        staffName: t.staffName || t.staff_name || 'Staff',
        description: t.description || '-',
        amount: amt,
        raw: t
      });
    }
  }

  // Sort by Installment Number descending
  txns.sort((a, b) => b.installmentNumber - a.installmentNumber);
  return txns;
}

function renderCustomerDetails(c) {
  document.getElementById('cd-sno').textContent = c.sno;
  document.getElementById('cd-card').textContent = c.cardFormatted;
  document.getElementById('cd-name').textContent = c.name;
  
  const phone = c.phone || '-';
  document.getElementById('cd-phone').textContent = phone;
  const phoneLink = document.getElementById('cd-phone-link');
  const whatsappLink = document.getElementById('cd-whatsapp-link');

  if (c.phone) {
    phoneLink.href = `tel:${c.phone}`;
    const cleanPhone = String(c.phone).replace(/[^0-9]/g, '');
    const waPhone = cleanPhone.length === 10 ? `91${cleanPhone}` : cleanPhone;
    whatsappLink.href = `https://wa.me/${waPhone}?text=Hello%20${encodeURIComponent(c.name)}%2C%20greetings%20from%20Aasritha%20Silver%20Palace%21`;
    whatsappLink.classList.remove('hidden');
  } else {
    phoneLink.href = '#';
    whatsappLink.classList.add('hidden');
  }

  document.getElementById('cd-amount').textContent = formatCurrency(c.amount);

  const statusBadge = document.getElementById('cd-status-badge');
  if (c.isClosed) {
    statusBadge.textContent = 'Closed';
    statusBadge.className = 'inline-flex items-center px-3 py-1 rounded-full text-xs font-bold bg-red-100 text-red-700 border border-red-200';
  } else {
    statusBadge.textContent = 'Active';
    statusBadge.className = 'inline-flex items-center px-3 py-1 rounded-full text-xs font-semibold bg-emerald-100 text-emerald-700';
  }

  // Update Direct Customer Pay URL label
  const payUrl = `${window.location.origin}/pay?card=${encodeURIComponent(c.cardNo || c.sno)}&phone=${encodeURIComponent(c.phone || '')}`;
  const payUrlLabel = document.getElementById('cd-pay-url-label');
  if (payUrlLabel) {
    payUrlLabel.textContent = `${window.location.host}/pay?card=${c.cardNo || c.sno}`;
  }

  // Warn if another profile shares the same Customer ID
  const dupWarningEl = document.getElementById('cd-duplicate-id-warning');
  const dupWarningTextEl = document.getElementById('cd-duplicate-id-warning-text');
  if (dupWarningEl && dupWarningTextEl) {
    const shared = getCustomersSharingId(c);
    if (shared.length > 0) {
      const names = shared.map(s => `${s.name} (Card: ${s.cardFormatted}, S.NO: ${s.sno})`).join(', ');
      dupWarningTextEl.textContent = `Customer ID "${getEffectiveCustomerId(c)}" is also assigned to ${names}. Legacy transactions linked only by Customer ID will appear in both profiles until each customer is given a unique Customer ID via Edit.`;
      dupWarningEl.classList.remove('hidden');
    } else {
      dupWarningEl.classList.add('hidden');
    }
  }

  // Fetch linked transactions from Firebase
  const txns = getCustomerTransactions(c);
  c.transactions = txns;

  const tbody = document.getElementById('txns-table-body');
  const empty = document.getElementById('txns-empty');
  const countLabel = document.getElementById('txns-count-label');

  countLabel.textContent = `Showing 1-${txns.length} of ${txns.length} transactions`;

  if (txns.length === 0) {
    tbody.innerHTML = '';
    empty.classList.remove('hidden');
    lucide.createIcons();
    return;
  }

  empty.classList.add('hidden');
  tbody.innerHTML = txns.map(t => `
    <tr class="hover:bg-slate-50/80 transition">
      <td class="py-4 px-6 font-medium text-slate-800">${escapeHtml(t.date)}</td>
      <td class="py-4 px-6 font-semibold text-slate-900">${escapeHtml(t.receiptNumber)}</td>
      <td class="py-4 px-6 font-bold text-slate-900">#${t.installmentNumber}</td>
      <td class="py-4 px-6">
        <span class="inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-semibold capitalize ${
          t.paymentMethod.toLowerCase() === 'cash' 
            ? 'bg-emerald-100 text-emerald-800' 
            : t.paymentMethod.toLowerCase() === 'transfer'
            ? 'bg-teal-100 text-teal-800'
            : 'bg-blue-100 text-blue-800'
        }">
          ${escapeHtml(t.paymentMethod)}
        </span>
      </td>
      <td class="py-4 px-6 text-slate-700">${escapeHtml(t.staffName)}</td>
      <td class="py-4 px-6 text-slate-500">${escapeHtml(t.description)}</td>
      <td class="py-4 px-6">
        <div class="flex items-center justify-center gap-2">
          <!-- View Receipt -->
          <button onclick="showReceiptModal('${t.key}')" title="View Receipt"
            class="action-btn p-1.5 text-slate-600 bg-slate-100 hover:bg-blue-50 hover:text-blue-600 rounded-lg border border-slate-200 transition">
            <i data-lucide="receipt" class="w-4 h-4"></i>
          </button>
          <!-- Edit -->
          <button onclick="openEditTransactionView('${t.key}')" title="Edit"
            class="action-btn p-1.5 text-slate-600 bg-slate-100 hover:bg-slate-200 rounded-lg border border-slate-200 transition">
            <i data-lucide="edit-2" class="w-4 h-4"></i>
          </button>
          <!-- Delete -->
          <button onclick="handleDeleteTransaction('${t.key}')" title="Delete"
            class="action-btn p-1.5 text-red-500 bg-red-50 hover:bg-red-100 rounded-lg border border-red-100 transition">
            <i data-lucide="trash-2" class="w-4 h-4"></i>
          </button>
        </div>
      </td>
    </tr>
  `).join('');

  lucide.createIcons({ root: document.getElementById('view-customer-details') });
}

// ----------------- ADD / EDIT CUSTOMER IN FIREBASE -----------------
function openAddCustomerView() {
  document.getElementById('customer-form-title').textContent = 'Add New Customer';
  document.getElementById('cust-form-submit-btn').textContent = 'Add Customer';
  document.getElementById('cust-form-id').value = '';
  document.getElementById('customer-form').reset();

  // Find next unique S.NO and Customer ID across existing customers
  let maxSno = 0;
  let maxId = 0;
  state.customersList.forEach(c => {
    if (c.sno > maxSno) maxSno = c.sno;
    const numId = parseInt(c.id, 10);
    if (!Number.isNaN(numId) && numId > maxId) maxId = numId;
  });
  const nextSno = maxSno + 1;
  const nextId = Math.max(nextSno, maxId + 1);

  document.getElementById('cust-form-serial').value = nextSno;
  document.getElementById('cust-form-cid').value = nextId;
  document.getElementById('cust-form-card').value = `${nextSno}`;
  document.getElementById('cust-form-amount').value = 1000;

  navigateView('add-customer');
}

function openEditCustomerView() {
  const c = state.currentCustomer;
  if (!c) return;

  document.getElementById('customer-form-title').textContent = 'Edit Customer';
  document.getElementById('cust-form-submit-btn').textContent = 'Save Changes';
  document.getElementById('cust-form-id').value = c.key;
  document.getElementById('cust-form-serial').value = c.sno;
  document.getElementById('cust-form-cid').value = c.id;
  document.getElementById('cust-form-name').value = c.name;
  document.getElementById('cust-form-phone').value = c.phone || '';
  document.getElementById('cust-form-card').value = c.cardNo || '';
  document.getElementById('cust-form-amount').value = c.amount || 1000;
  document.getElementById('cust-form-status').value = c.isClosed ? 'Closed' : 'Active';

  navigateView('add-customer');
}

async function handleSaveCustomer(e) {
  e.preventDefault();
  if (!state.firebaseDb) {
    showToast('Firebase database not connected', 'error');
    return;
  }

  const key = document.getElementById('cust-form-id').value;
  const sno = parseInt(document.getElementById('cust-form-serial').value, 10);
  const rawCid = document.getElementById('cust-form-cid').value.trim();
  const idVal = rawCid === '' ? sno : (/^\d+$/.test(rawCid) ? parseInt(rawCid, 10) : rawCid);
  const name = document.getElementById('cust-form-name').value.trim();
  const phone = document.getElementById('cust-form-phone').value.trim();
  const cardNo = document.getElementById('cust-form-card').value.trim() || `${sno}`;
  const rawAmount = document.getElementById('cust-form-amount').value.trim();
  const parsedAmount = rawAmount === '' ? 1000 : parseFloat(rawAmount);
  const amount = Number.isNaN(parsedAmount) ? 1000 : parsedAmount;
  const status = document.getElementById('cust-form-status').value;
  const isClosed = status === 'Closed';

  // Prevent assigning a Customer ID already used by another profile
  const existingCustomer = key ? state.customersList.find(c => c.key === key) : null;
  const prevIdStr = existingCustomer ? getEffectiveCustomerId(existingCustomer) : '';
  const newIdStr = String(idVal).trim();
  if (!key || newIdStr !== prevIdStr) {
    const conflict = state.customersList.find(c => c.key !== key && getEffectiveCustomerId(c) === newIdStr);
    if (conflict) {
      showToast(`Customer ID "${newIdStr}" is already used by ${conflict.name} (Card: ${conflict.cardFormatted}). Use a unique Customer ID.`, 'error');
      return;
    }
  }

  const customerData = {
    sno: sno,
    id: idVal,
    name: name,
    phone: phone,
    cardNo: cardNo,
    amount: amount,
    isClosed: isClosed
  };
  if (!key) {
    customerData.installment = 0;
  }

  const btn = document.getElementById('cust-form-submit-btn');
  btn.disabled = true;
  btn.textContent = 'Saving to Firebase...';

  try {
    if (key) {
      // Edit existing customer in Firebase
      await state.firebaseDb.ref(`customers/${key}`).update(customerData);
      showToast('Customer updated in Firebase');
      openCustomerDetails(key);
    } else {
      // Add new customer in Firebase
      const newRef = await state.firebaseDb.ref('customers').push(customerData);
      customerData.firebaseKey = newRef.key;
      await state.firebaseDb.ref(`customers/${newRef.key}`).update({ firebaseKey: newRef.key });
      showToast('New customer added to Firebase');
      openCustomerDetails(newRef.key);
    }
  } catch (err) {
    console.error('Firebase customer write error:', err);
    showToast('Failed to save customer in Firebase', 'error');
  } finally {
    btn.disabled = false;
    btn.textContent = key ? 'Save Changes' : 'Add Customer';
  }
}

async function handleCloseAccount() {
  const c = state.currentCustomer;
  if (!c || !state.firebaseDb) return;

  const newStatus = !c.isClosed;
  const actionText = newStatus ? 'close' : 'reopen';

  if (!confirm(`Are you sure you want to ${actionText} account for ${c.name} (${c.cardFormatted})?`)) {
    return;
  }

  try {
    await state.firebaseDb.ref(`customers/${c.key}`).update({ isClosed: newStatus });
    showToast(`Customer account ${newStatus ? 'closed' : 'reopened'} in Firebase`);
    openCustomerDetails(c.key);
  } catch (err) {
    showToast('Failed to update account status', 'error');
  }
}

// ----------------- ADD / EDIT TRANSACTION IN FIREBASE -----------------
function openAddTransactionView() {
  const c = state.currentCustomer;
  if (!c) return;

  document.getElementById('txn-form-title').textContent = 'Add New Transaction';
  document.getElementById('txn-form-submit-btn').textContent = 'Add Transaction';
  document.getElementById('txn-form-id').value = '';
  document.getElementById('txn-form-cust-id').value = c.key;
  document.getElementById('txn-form').reset();

  // Format today's local date (YYYY-MM-DD)
  const today = getLocalTodayIso();

  document.getElementById('txn-form-receipt').value = '';
  document.getElementById('txn-form-staff').value = '';
  document.getElementById('txn-form-installment').value = '';
  document.getElementById('txn-form-date').value = today;
  document.getElementById('txn-form-amount').value = '';
  document.getElementById('txn-form-payment').value = '';
  document.getElementById('txn-form-desc').value = '';

  navigateView('add-transaction');
}

function openEditTransactionView(txnKey) {
  const c = state.currentCustomer;
  if (!c || !c.transactions) return;

  const txn = c.transactions.find(t => t.key === txnKey);
  if (!txn) return;

  state.currentTransaction = txn;
  document.getElementById('txn-form-title').textContent = 'Edit Transaction';
  document.getElementById('txn-form-submit-btn').textContent = 'Save Changes';
  document.getElementById('txn-form-id').value = txn.key;
  document.getElementById('txn-form-cust-id').value = c.key;

  document.getElementById('txn-form-receipt').value = txn.receiptNumber;
  document.getElementById('txn-form-staff').value = txn.staffName;
  document.getElementById('txn-form-installment').value = txn.installmentNumber;
  
  // Format date if needed
  let dVal = txn.date;
  if (dVal && dVal.includes('/')) {
    const parts = dVal.split('/');
    if (parts.length === 3) {
      dVal = `${parts[2]}-${parts[1].padStart(2, '0')}-${parts[0].padStart(2, '0')}`;
    }
  }
  document.getElementById('txn-form-date').value = dVal;
  document.getElementById('txn-form-amount').value = txn.amount;

  const paymentSelect = document.getElementById('txn-form-payment');
  const rawPayment = String(txn.paymentMethod || '').trim();
  const paymentMap = {
    cash: 'Cash',
    transfer: 'Transfer',
    upi: 'UPI',
    card: 'Card',
    cheque: 'Cheque',
    online: 'Online'
  };
  let mappedPayment = paymentMap[rawPayment.toLowerCase()] || rawPayment;
  if (mappedPayment && !Array.from(paymentSelect.options).some(opt => opt.value === mappedPayment)) {
    const customOpt = document.createElement('option');
    customOpt.value = mappedPayment;
    customOpt.textContent = mappedPayment;
    paymentSelect.appendChild(customOpt);
  }
  paymentSelect.value = mappedPayment || '';

  const rawDesc = txn.raw && txn.raw.description !== undefined ? txn.raw.description : (txn.description === '-' ? '' : txn.description);
  document.getElementById('txn-form-desc').value = rawDesc || '';

  navigateView('add-transaction');
}

async function handleSaveTransaction(e) {
  e.preventDefault();
  if (!state.firebaseDb) {
    showToast('Firebase database not connected', 'error');
    return;
  }

  const txnKey = document.getElementById('txn-form-id').value;
  const custKey = document.getElementById('txn-form-cust-id').value;
  const c = state.customersList.find(item => item.key === custKey) || state.currentCustomer;

  if (!c) {
    showToast('Customer not found', 'error');
    return;
  }

  const rawDate = document.getElementById('txn-form-date').value;
  // Format to standard DD/MM/YYYY to match existing Firebase records
  let formattedDate = rawDate;
  if (rawDate && rawDate.includes('-')) {
    const parts = rawDate.split('-');
    if (parts.length === 3) {
      formattedDate = `${parts[2]}/${parts[1]}/${parts[0]}`;
    }
  }

  const rawAmt = document.getElementById('txn-form-amount').value.trim();
  const parsedAmt = rawAmt === '' ? (c.amount || 1000) : parseFloat(rawAmt);
  const amount = Number.isNaN(parsedAmt) ? (c.amount || 1000) : parsedAmt;
  const custIdentifier = (c.id !== undefined && c.id !== null && String(c.id).trim() !== '') ? c.id : c.sno;

  const txnData = {
    customerKey: c.key,
    customerId: custIdentifier,
    receiptNumber: document.getElementById('txn-form-receipt').value.trim(),
    staffName: document.getElementById('txn-form-staff').value.trim(),
    installmentNumber: parseInt(document.getElementById('txn-form-installment').value, 10),
    date: formattedDate,
    paymentMethod: document.getElementById('txn-form-payment').value.toLowerCase(),
    amount: amount,
    description: document.getElementById('txn-form-desc').value.trim()
  };

  const btn = document.getElementById('txn-form-submit-btn');
  btn.disabled = true;
  btn.textContent = 'Saving to Firebase...';

  try {
    if (txnKey) {
      await state.firebaseDb.ref(`transactions/${txnKey}`).update(txnData);
      showToast('Transaction updated in Firebase');
    } else {
      const newRef = await state.firebaseDb.ref('transactions').push(txnData);
      txnData.firebaseKey = newRef.key;
      await state.firebaseDb.ref(`transactions/${newRef.key}`).update({ firebaseKey: newRef.key });
      showToast('Transaction recorded in Firebase');
    }
    openCustomerDetails(custKey);
  } catch (err) {
    console.error('Firebase transaction write error:', err);
    showToast('Failed to save transaction in Firebase', 'error');
  } finally {
    btn.disabled = false;
    btn.textContent = txnKey ? 'Save Changes' : 'Add Transaction';
  }
}

async function handleDeleteTransaction(txnKey) {
  if (!confirm('Are you sure you want to delete this transaction from Firebase? This cannot be undone.')) {
    return;
  }

  if (!state.firebaseDb) return;

  try {
    await state.firebaseDb.ref(`transactions/${txnKey}`).remove();
    showToast('Transaction deleted from Firebase');
    if (state.selectedCustomerKey) {
      openCustomerDetails(state.selectedCustomerKey);
    }
  } catch (err) {
    showToast('Failed to delete transaction', 'error');
  }
}

// ----------------- DAILY TRANSACTIONS -----------------
function openDailyTransactions() {
  const today = getLocalTodayIso();
  document.getElementById('daily-date-picker').value = today;
  navigateView('daily-transactions');
  renderDailyTransactions(today);
}

function renderDailyTransactions(dateStr) {
  const tbody = document.getElementById('daily-table-body');
  const empty = document.getElementById('daily-empty');
  const headingDateEl = document.getElementById('daily-heading-date');
  const countBadgeEl = document.getElementById('daily-count-badge');

  tbody.innerHTML = '';
  empty.classList.add('hidden');

  // Format heading date as M/D/YYYY matching screenshot (e.g. 9/1/2026)
  let headingFormatted = dateStr;
  let altDate = dateStr;
  let altDate2 = dateStr;

  if (dateStr.includes('-')) {
    const p = dateStr.split('-'); // [YYYY, MM, DD]
    const y = p[0];
    const m = parseInt(p[1], 10);
    const d = parseInt(p[2], 10);
    headingFormatted = `${m}/${d}/${y}`;
    altDate = `${p[2].padStart(2, '0')}/${p[1].padStart(2, '0')}/${y}`; // DD/MM/YYYY
    altDate2 = `${d}/${m}/${y}`; // D/M/YYYY
  }

  if (headingDateEl) {
    headingDateEl.textContent = `Transactions for ${headingFormatted}`;
  }

  const matching = [];

  for (const [key, t] of Object.entries(state.rawTransactions)) {
    if (t && typeof t === 'object') {
      const tDate = String(t.date || '').trim();
      const isDateMatch = (
        tDate === dateStr || 
        tDate === altDate || 
        tDate === altDate2 ||
        tDate === headingFormatted ||
        tDate.startsWith(dateStr) || 
        tDate.startsWith(altDate)
      );

      if (isDateMatch) {
        // Find customer using strict matching
        const cust = state.customersList.find(c => doesTransactionBelongToCustomer(t, c));
        const custName = cust ? cust.name : (t.customerName || `Customer #${t.customerId}`);
        const cardNo = cust ? cust.cardFormatted : String(t.customerId || '');
        const amt = parseFloat(t.amount !== undefined ? t.amount : (cust ? cust.amount : 1000));

        matching.push({
          key,
          customerKey: cust ? cust.key : null,
          customerName: custName,
          cardNo: cardNo,
          receiptNumber: t.receiptNumber || t.receipt_number || '-',
          installmentNumber: t.installmentNumber !== undefined ? t.installmentNumber : (t.installment_no || 0),
          amount: amt,
          paymentMethod: t.paymentMethod || t.payment_method || 'Cash',
          staffName: t.staffName || t.staff_name || '-',
          description: t.description || '-'
        });
      }
    }
  }

  if (countBadgeEl) {
    countBadgeEl.textContent = `${matching.length} Transaction${matching.length === 1 ? '' : 's'}`;
  }

  if (matching.length === 0) {
    empty.classList.remove('hidden');
    return;
  }

  tbody.innerHTML = matching.map(t => `
    <tr class="hover:bg-slate-50/70 transition">
      <td class="py-3.5 px-4 font-bold text-slate-900">${escapeHtml(t.customerName)}</td>
      <td class="py-3.5 px-4 text-slate-700">${escapeHtml(t.receiptNumber)}</td>
      <td class="py-3.5 px-4 text-slate-700">${escapeHtml(t.staffName)}</td>
      <td class="py-3.5 px-4 text-slate-700">${t.installmentNumber}</td>
      <td class="py-3.5 px-4">
        <span class="inline-flex items-center px-2.5 py-0.5 rounded-full text-xs font-semibold bg-slate-100 text-slate-800 capitalize">
          ${escapeHtml(t.paymentMethod)}
        </span>
      </td>
      <td class="py-3.5 px-4 text-slate-500">${escapeHtml(t.description)}</td>
    </tr>
  `).join('');
}

// ----------------- RECEIPT MODAL & PRINTING -----------------
function showReceiptModal(txnKey) {
  const c = state.currentCustomer;
  if (!c || !c.transactions) return;

  const txn = c.transactions.find(t => t.key === txnKey);
  if (!txn) return;

  state.activeReceipt = { txn, customer: c };

  document.getElementById('rec-number').textContent = txn.receiptNumber;
  document.getElementById('rec-date').textContent = txn.date;
  document.getElementById('rec-name').textContent = c.name;
  document.getElementById('rec-card').textContent = `${c.cardFormatted} (S.NO: ${c.sno})`;
  document.getElementById('rec-inst').textContent = `#${txn.installmentNumber}`;
  document.getElementById('rec-mode').textContent = txn.paymentMethod;
  document.getElementById('rec-amount').textContent = formatCurrency(txn.amount);
  document.getElementById('rec-staff').textContent = txn.staffName;

  document.getElementById('receipt-modal').classList.remove('hidden');
  lucide.createIcons({ root: document.getElementById('receipt-modal') });
}

function closeReceiptModal() {
  document.getElementById('receipt-modal').classList.add('hidden');
  state.activeReceipt = null;
}

function printReceipt() {
  window.print();
}

function shareWhatsAppReceipt() {
  if (!state.activeReceipt) return;
  const { txn, customer } = state.activeReceipt;
  
  const text = `*AASRITHA SILVER PALACE - SCHEME RECEIPT* 🧾\n\n` +
    `*Customer:* ${customer.name}\n` +
    `*Card / S.NO:* ${customer.cardFormatted} (S.NO: ${customer.sno})\n` +
    `*Receipt No:* ${txn.receiptNumber}\n` +
    `*Installment #:* ${txn.installmentNumber}\n` +
    `*Date:* ${txn.date}\n` +
    `*Amount Paid:* ${formatCurrency(txn.amount)}\n` +
    `*Payment Mode:* ${txn.paymentMethod}\n` +
    `*Received by:* ${txn.staffName}\n\n` +
    `Thank you for being part of Aasritha Silver Palace Schemes! ✨`;

  const cleanPhone = String(customer.phone || '').replace(/[^0-9]/g, '');
  const waPhone = cleanPhone.length === 10 ? `91${cleanPhone}` : cleanPhone;
  const url = waPhone 
    ? `https://wa.me/${waPhone}?text=${encodeURIComponent(text)}`
    : `https://wa.me/?text=${encodeURIComponent(text)}`;

  window.open(url, '_blank');
}

// ----------------- AUTH & GENERAL ROUTING -----------------
function showAuthView() {
  document.getElementById('auth-view').classList.remove('hidden');
  document.getElementById('main-app').classList.add('hidden');
  lucide.createIcons();
}

function showMainApp() {
  document.getElementById('auth-view').classList.add('hidden');
  document.getElementById('main-app').classList.remove('hidden');
  lucide.createIcons();
}

function handleAuthFailure() {
  state.token = '';
  state.currentUser = null;
  localStorage.removeItem('aj_token');
  showAuthView();
}

async function handleLogin(e) {
  e.preventDefault();
  const username = document.getElementById('login-username').value.trim();
  const password = document.getElementById('login-password').value.trim();
  const errorEl = document.getElementById('login-error');
  const btn = document.getElementById('login-btn');

  errorEl.classList.add('hidden');
  btn.disabled = true;
  btn.innerHTML = `<span>Signing In...</span>`;

  try {
    let loginSuccess = false;
    let userObj = { id: 'admin', name: 'Administrator', role: 'admin' };
    let tokenStr = 'aj_token_' + Date.now();

    // 1. Try local server API
    try {
      const res = await fetch('/api/auth/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ username, password })
      });
      if (res.ok) {
        const data = await res.json();
        if (data.success && data.token) {
          loginSuccess = true;
          userObj = data.user;
          tokenStr = data.token;
        }
      }
    } catch (apiErr) {}

    // 2. Direct static hosting fallback (for Netlify)
    if (!loginSuccess) {
      if (username.toLowerCase() === 'admin' && (password === 'ajschemes@098' || password === 'admin@098')) {
        loginSuccess = true;
      }
    }

    if (loginSuccess) {
      state.token = tokenStr;
      state.currentUser = userObj;
      localStorage.setItem('aj_token', tokenStr);
      showToast(`Welcome, ${userObj.name}!`);
      showMainApp();
      navigateView('customers');
      initFirebase();
    } else {
      errorEl.textContent = 'Invalid credentials. Please check your username and password.';
      errorEl.classList.remove('hidden');
    }
  } catch (err) {
    errorEl.textContent = 'Login error. Please check credentials.';
    errorEl.classList.remove('hidden');
  } finally {
    btn.disabled = false;
    btn.innerHTML = `<span>Sign In</span> <i data-lucide="arrow-right" class="w-4 h-4"></i>`;
    lucide.createIcons();
  }
}

async function handleLogout() {
  try {
    await fetch('/api/auth/logout', { method: 'POST' });
  } catch (e) {}
  state.token = '';
  state.currentUser = null;
  localStorage.removeItem('aj_token');
  showToast('Logged out');
  showAuthView();
}

function navigateView(viewName) {
  state.previousView = state.currentView;
  state.currentView = viewName;

  const views = ['view-customers', 'view-customer-details', 'view-add-customer', 'view-add-transaction', 'view-daily-transactions'];
  views.forEach(v => {
    const el = document.getElementById(v);
    if (el) el.classList.add('hidden');
  });

  const target = document.getElementById(`view-${viewName}`);
  if (target) {
    target.classList.remove('hidden');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  lucide.createIcons();
}

function navigateBackToCustomers() {
  navigateView('customers');
  applyFilterAndRender();
}

function navigateBackToCustomerDetails() {
  if (state.selectedCustomerKey) {
    openCustomerDetails(state.selectedCustomerKey);
  } else {
    navigateBackToCustomers();
  }
}

function navigateBackToPrevious() {
  if (state.previousView === 'customer-details' && state.selectedCustomerKey) {
    openCustomerDetails(state.selectedCustomerKey);
  } else {
    navigateBackToCustomers();
  }
}

// Helpers
function showToast(message, type = 'success') {
  const container = document.getElementById('toast-container');
  const toast = document.createElement('div');
  toast.className = `p-4 rounded-xl shadow-lg border text-sm font-medium transition-all transform translate-y-2 opacity-0 duration-200 pointer-events-auto flex items-center gap-2 ${
    type === 'success' ? 'bg-slate-900 text-white border-slate-800' : 'bg-red-600 text-white border-red-700'
  }`;
  
  const icon = type === 'success' ? 'check-circle' : 'alert-circle';
  toast.innerHTML = `<i data-lucide="${icon}" class="w-4 h-4"></i> <span>${message}</span>`;
  
  container.appendChild(toast);
  lucide.createIcons({ root: toast });

  setTimeout(() => {
    toast.classList.remove('translate-y-2', 'opacity-0');
  }, 10);

  setTimeout(() => {
    toast.classList.add('translate-y-2', 'opacity-0');
    setTimeout(() => toast.remove(), 300);
  }, 3200);
}

function formatCurrency(amount) {
  if (isNaN(amount) || amount === null) return '₹0';
  return '₹' + Number(amount).toLocaleString('en-IN');
}

function copyCustomerPayLink() {
  const c = state.currentCustomer;
  if (!c) return;
  const payUrl = `${window.location.origin}/pay?card=${encodeURIComponent(c.cardNo || c.sno)}`;
  navigator.clipboard.writeText(payUrl).then(() => {
    showToast('Customer Pay Link copied to clipboard!');
  }).catch(() => {
    prompt('Copy Customer Pay URL:', payUrl);
  });
}

function sendCustomerPayWhatsApp() {
  const c = state.currentCustomer;
  if (!c) return;
  const payUrl = `${window.location.origin}/pay?card=${encodeURIComponent(c.cardNo || c.sno)}`;
  const text = `*AASRITHA SILVER PALACE - SCHEME INSTALLMENT PAYMENT* 💎\n\n` +
    `Hello *${c.name}* garu,\n` +
    `You can now pay your monthly scheme installment directly online via Razorpay (UPI / Google Pay / PhonePe / Cards).\n\n` +
    `💳 *Card Number:* ${c.cardFormatted}\n` +
    `💰 *Fixed Amount:* ${formatCurrency(c.amount)}\n\n` +
    `🔗 *Click here to pay:* ${payUrl}\n\n` +
    `*(Your password to verify is your registered mobile number)*`;

  const cleanPhone = String(c.phone || '').replace(/[^0-9]/g, '');
  const waPhone = cleanPhone.length === 10 ? `91${cleanPhone}` : cleanPhone;
  const url = waPhone 
    ? `https://wa.me/${waPhone}?text=${encodeURIComponent(text)}`
    : `https://wa.me/?text=${encodeURIComponent(text)}`;

  window.open(url, '_blank');
}

function escapeHtml(str) {
  if (str === null || str === undefined) return '';
  return String(str)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#039;');
}

// Initialize on load
window.addEventListener('DOMContentLoaded', async () => {
  lucide.createIcons();
  
  // Check if session token exists
  if (state.token) {
    showMainApp();
    initFirebase();
  } else {
    showAuthView();
  }
});
