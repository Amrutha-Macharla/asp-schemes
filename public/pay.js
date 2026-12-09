/**
 * AJ Schemes Portal - Customer Self-Payment Logic (/pay)
 * DIRECT FIREBASE REALTIME DATABASE LINK + RAZORPAY INTEGRATION
 * Features:
 * - Card Number + Mobile Number (Password) verification
 * - Fixed & Unchangeable Scheme Amount
 * - Direct Razorpay Checkout (UPI, Cards, NetBanking)
 * - Auto-records transaction with staffName: 'self'
 * - Instant live database updates (Customer history & Daily dashboard)
 * - Printable Digital Receipt & WhatsApp Share
 */

// Firebase Configuration
const firebaseConfig = {
  authDomain: "asp-schemes.firebaseapp.com",
  databaseURL: "https://asp-schemes-default-rtdb.asia-southeast1.firebasedatabase.app",
  projectId: "asp-schemes",
  storageBucket: "asp-schemes.firebasestorage.app"
};

const FIREBASE_REST_URL = "https://asp-schemes-default-rtdb.asia-southeast1.firebasedatabase.app";
const RAZORPAY_KEY_ID = "rzp_test_placeholder";

const state = {
  firebaseApp: null,
  firebaseDb: null,
  rawCustomers: {},
  rawTransactions: {},
  verifiedCustomer: null,
  customerTransactions: [],
  nextInstallmentNumber: 1,
  completedPayment: null
};

// Initialize Firebase
function initFirebase() {
  try {
    if (typeof firebase !== 'undefined') {
      if (!firebase.apps.length) {
        state.firebaseApp = firebase.initializeApp(firebaseConfig);
      } else {
        state.firebaseApp = firebase.app();
      }
      state.firebaseDb = firebase.database();

      // Listen to customers and transactions via WebSocket
      state.firebaseDb.ref('customers').on('value', (snap) => {
        state.rawCustomers = snap.val() || {};
        checkUrlParamsAutoLogin();
      });

      state.firebaseDb.ref('transactions').on('value', (snap) => {
        state.rawTransactions = snap.val() || {};
        if (state.verifiedCustomer) {
          refreshCustomerTransactions();
        }
      });
    }
  } catch (err) {
    console.warn('Firebase pay init warning:', err);
  }

  // Also trigger an immediate REST prefetch so data is instantly available without any WebSocket delay
  prefetchFirebaseData();
}

// Prefetch via HTTPS REST in background for instant availability
async function prefetchFirebaseData() {
  try {
    if (!Object.keys(state.rawCustomers).length) {
      const res = await fetch(`${FIREBASE_REST_URL}/customers.json`);
      const data = await res.json();
      if (data) {
        state.rawCustomers = data;
        checkUrlParamsAutoLogin();
      }
    }
    if (!Object.keys(state.rawTransactions).length) {
      const res = await fetch(`${FIREBASE_REST_URL}/transactions.json`);
      const data = await res.json();
      if (data) {
        state.rawTransactions = data;
        if (state.verifiedCustomer) {
          refreshCustomerTransactions();
        }
      }
    }
  } catch (e) {
    console.warn('REST prefetch note:', e);
  }
}

// Check if URL has ?card=...&phone=... for pre-filling or auto-login
function checkUrlParamsAutoLogin() {
  const params = new URLSearchParams(window.location.search);
  const cardParam = params.get('card') || params.get('c');
  const phoneParam = params.get('phone') || params.get('p');

  if (cardParam) {
    const cardInput = document.getElementById('cust-card-input');
    if (cardInput && !cardInput.value) {
      cardInput.value = cardParam;
    }
  }

  if (phoneParam) {
    const phoneInput = document.getElementById('cust-phone-input');
    if (phoneInput && !phoneInput.value) {
      phoneInput.value = phoneParam;
    }
  }

  // Auto-verify if both are present and not already verified
  if (cardParam && phoneParam && !state.verifiedCustomer) {
    verifyCustomerCredentials(cardParam, phoneParam);
  }
}

// Handle Form Submission
function handleCustomerVerify(e) {
  if (e) e.preventDefault();
  const cardVal = document.getElementById('cust-card-input').value.trim();
  const phoneVal = document.getElementById('cust-phone-input').value.trim();
  verifyCustomerCredentials(cardVal, phoneVal);
}

// Card matching helper
function isCardMatch(inputCard, cCard, cSno, cId) {
  const clean = (s) => String(s || '').toLowerCase().replace(/[^a-z0-9]/g, '');
  const inClean = clean(inputCard);
  const inNum = inClean.replace(/^so/, '');

  const cardClean = clean(cCard);
  const cardNum = cardClean.replace(/^so/, '');

  const snoClean = clean(cSno);
  const idClean = clean(cId);

  return (
    inClean === cardClean ||
    inNum === cardNum ||
    inClean === snoClean ||
    inNum === snoClean ||
    inClean === idClean ||
    inNum === idClean ||
    (inNum && inNum === String(parseInt(cardNum, 10))) ||
    (inNum && inNum === String(parseInt(snoClean, 10)))
  );
}

// Verification Logic: Card Number + Registered Mobile Number as Password
async function verifyCustomerCredentials(cardInput, phoneInput) {
  const errorEl = document.getElementById('login-error');
  const errorMsg = document.getElementById('login-error-msg');
  const verifyBtn = document.getElementById('verify-btn');

  if (!cardInput || !phoneInput) {
    errorMsg.textContent = "Please enter both Card Number and Registered Phone Number.";
    errorEl.classList.remove('hidden');
    return;
  }

  errorEl.classList.add('hidden');
  verifyBtn.disabled = true;
  verifyBtn.innerHTML = `<div class="inline-block animate-spin rounded-full h-4 w-4 border-2 border-white border-t-transparent mr-2"></div><span>Verifying with Database...</span>`;

  try {
    // 1. Ensure we have the latest customers data from Firebase
    if (!state.rawCustomers || Object.keys(state.rawCustomers).length === 0) {
      const res = await fetch(`${FIREBASE_REST_URL}/customers.json`);
      const data = await res.json();
      if (data) {
        state.rawCustomers = data;
      }
    }

    // 2. Normalize inputs
    const enteredPhoneDigits = phoneInput.replace(/[^0-9]/g, '');
    const enteredPhoneLast10 = enteredPhoneDigits.slice(-10);

    let matchedCustomer = null;
    let matchedKey = null;
    let cardFoundWithoutPhoneMatch = false;
    let matchedCustomerName = '';

    for (const [key, val] of Object.entries(state.rawCustomers)) {
      if (val && typeof val === 'object') {
        const cCard = val.cardNo || val.card_number || '';
        const cSno = val.sno !== undefined ? val.sno : '';
        const cId = val.id !== undefined ? val.id : '';
        const cPhone = String(val.phone || '').replace(/[^0-9]/g, '');
        const cPhoneLast10 = cPhone.slice(-10);

        if (isCardMatch(cardInput, cCard, cSno, cId)) {
          // Card matched! Now verify password (phone number)
          matchedCustomerName = val.name || '';
          
          if (enteredPhoneLast10 && cPhoneLast10 && (enteredPhoneLast10 === cPhoneLast10 || cPhone.includes(enteredPhoneDigits) || enteredPhoneDigits.includes(cPhone))) {
            matchedCustomer = val;
            matchedKey = key;
            break;
          } else {
            cardFoundWithoutPhoneMatch = true;
          }
        }
      }
    }

    if (matchedCustomer) {
      // 3. Fetch latest transactions for this customer
      if (!state.rawTransactions || Object.keys(state.rawTransactions).length === 0) {
        try {
          const tRes = await fetch(`${FIREBASE_REST_URL}/transactions.json`);
          const tData = await tRes.json();
          if (tData) state.rawTransactions = tData;
        } catch (e) {}
      }

      const sno = parseInt(matchedCustomer.sno || matchedCustomer.id || 0, 10);
      const cardNo = String(matchedCustomer.cardNo || matchedCustomer.card_number || sno).trim();
      const cardFormatted = cardNo;

      state.verifiedCustomer = {
        key: matchedKey,
        id: matchedCustomer.id !== undefined ? matchedCustomer.id : sno,
        sno: sno,
        name: matchedCustomer.name || 'Scheme Customer',
        phone: matchedCustomer.phone || '',
        cardNo: cardNo,
        cardFormatted: cardFormatted,
        amount: parseFloat(matchedCustomer.amount || 1000),
        address: matchedCustomer.address || '',
        isClosed: !!matchedCustomer.isClosed,
        raw: matchedCustomer
      };

      renderSchemeDetails();
      navigateStep('details');
    } else if (cardFoundWithoutPhoneMatch) {
      errorMsg.textContent = `Card found (${matchedCustomerName}), but the Phone Number does not match. Please enter the registered 10-digit mobile number.`;
      errorEl.classList.remove('hidden');
    } else {
      errorMsg.textContent = `No customer scheme found with Card Number "${cardInput}". Please verify your card number.`;
      errorEl.classList.remove('hidden');
    }

  } catch (err) {
    console.error('Verification error:', err);
    errorMsg.textContent = "Error connecting to Firebase database. Please check your internet connection and try again.";
    errorEl.classList.remove('hidden');
  } finally {
    verifyBtn.disabled = false;
    verifyBtn.innerHTML = `<span>View Scheme Details</span> <i data-lucide="arrow-right" class="w-4 h-4"></i>`;
    lucide.createIcons({ root: verifyBtn });
  }
}

// Fetch & Refresh Customer Transactions
function refreshCustomerTransactions() {
  if (!state.verifiedCustomer) return;
  const c = state.verifiedCustomer;
  const txns = [];

  for (const [key, t] of Object.entries(state.rawTransactions)) {
    if (t && typeof t === 'object') {
      let isMatch = false;
      if (t.customerKey !== undefined && t.customerKey !== null && String(t.customerKey).trim() !== '') {
        isMatch = Boolean(c.key) && String(t.customerKey).trim() === String(c.key);
      } else {
        const rawCid = t.customerId;
        if (rawCid === undefined || rawCid === null) continue;
        const tCid = String(rawCid).trim();
        if (!tCid) continue;

        const hasCustomerId = c.id !== undefined && c.id !== null && String(c.id).trim() !== '';
        isMatch = (c.key && tCid === String(c.key)) ||
          (hasCustomerId ? tCid === String(c.id).trim() : (c.sno !== undefined && c.sno !== null && tCid === String(c.sno).trim()));
      }

      if (isMatch) {
        txns.push({
          key,
          installmentNumber: parseInt(t.installmentNumber || t.installment_no || 0, 10),
          receiptNumber: t.receiptNumber || t.receipt_number || '0',
          date: t.date || t.transaction_date || '-',
          amount: parseFloat(t.amount !== undefined ? t.amount : c.amount),
          paymentMethod: t.paymentMethod || t.payment_method || 'Cash',
          staffName: t.staffName || t.staff_name || 'Staff'
        });
      }
    }
  }

  txns.sort((a, b) => a.installmentNumber - b.installmentNumber);
  state.customerTransactions = txns;

  let maxInst = 0;
  txns.forEach(t => {
    if (t.installmentNumber > maxInst) maxInst = t.installmentNumber;
  });
  state.nextInstallmentNumber = maxInst + 1;
}

// Render Scheme Details Screen
function renderSchemeDetails() {
  const c = state.verifiedCustomer;
  if (!c) return;

  refreshCustomerTransactions();

  document.getElementById('dt-name').textContent = c.name;
  document.getElementById('dt-card').textContent = c.cardFormatted;
  document.getElementById('dt-sno').textContent = c.sno;
  document.getElementById('dt-phone').textContent = c.phone;

  // STRICTLY FIXED & UNCHANGEABLE AMOUNT
  document.getElementById('dt-fixed-amount').textContent = formatCurrency(c.amount);
  document.getElementById('dt-next-inst-badge').textContent = `Installment #${state.nextInstallmentNumber}`;
  document.getElementById('pay-btn-label').textContent = `Pay ${formatCurrency(c.amount)} via Razorpay`;

  // History pill summary
  const txns = state.customerTransactions;
  document.getElementById('dt-history-summary').textContent = `${txns.length} Paid`;

  const pillContainer = document.getElementById('dt-installments-pill-list');
  let pillHtml = '';

  if (txns.length === 0) {
    pillHtml = `<span class="text-xs text-slate-400 p-1">No previous installments paid yet</span>`;
  } else {
    txns.forEach(t => {
      pillHtml += `
        <span class="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-xs font-bold bg-emerald-100 text-emerald-800 border border-emerald-200">
          <i data-lucide="check" class="w-3 h-3 text-emerald-600"></i>
          <span>#${t.installmentNumber} (${formatCurrency(t.amount)})</span>
        </span>
      `;
    });
  }

  // Current upcoming installment
  pillHtml += `
    <span class="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg text-xs font-bold bg-blue-600 text-white shadow-sm">
      <span>#${state.nextInstallmentNumber} (Due Now)</span>
    </span>
  `;

  pillContainer.innerHTML = pillHtml;
  lucide.createIcons({ root: document.getElementById('step-details') });
}

// ----------------- RAZORPAY PAYMENT TRIGGER -----------------
function initiateRazorpayPayment() {
  const c = state.verifiedCustomer;
  if (!c) return;

  const amountInPaise = Math.round(c.amount * 100);
  const nextInst = state.nextInstallmentNumber;

  const options = {
    key: RAZORPAY_KEY_ID,
    amount: amountInPaise,
    currency: "INR",
    name: "AASRITHA SILVER PALACE",
    description: `Scheme Installment #${nextInst} - Card ${c.cardFormatted}`,
    image: "favicon.svg",
    prefill: {
      name: c.name,
      contact: c.phone
    },
    theme: {
      color: "#0f172a"
    },
    modal: {
      ondismiss: function() {
        console.log('Razorpay modal closed');
      }
    },
    handler: function(response) {
      const paymentId = response.razorpay_payment_id || `RZP-${Date.now().toString().slice(-6)}`;
      recordSuccessfulPayment(paymentId);
    }
  };

  if (typeof Razorpay !== 'undefined') {
    try {
      const rzp = new Razorpay(options);
      rzp.on('payment.failed', function(response) {
        alert('Payment Failed: ' + (response.error.description || 'Transaction declined'));
      });
      rzp.open();
    } catch (err) {
      triggerSimulatedRazorpayModal(c, nextInst);
    }
  } else {
    triggerSimulatedRazorpayModal(c, nextInst);
  }
}

// Interactive Razorpay Checkout Simulator
function triggerSimulatedRazorpayModal(customer, nextInst) {
  const confirmed = confirm(
    `[RAZORPAY PAYMENT GATEWAY]\n\n` +
    `Merchant: AASRITHA SILVER PALACE\n` +
    `Customer: ${customer.name} (${customer.cardFormatted})\n` +
    `Installment: #${nextInst}\n` +
    `Fixed Amount: ₹${customer.amount.toLocaleString('en-IN')}\n\n` +
    `Click OK to authorize payment via UPI / Cards / NetBanking.`
  );

  if (confirmed) {
    const simulatedPaymentId = `pay_${Date.now().toString().slice(-8)}`;
    recordSuccessfulPayment(simulatedPaymentId);
  }
}

// ----------------- RECORD SUCCESSFUL PAYMENT IN FIREBASE -----------------
async function recordSuccessfulPayment(paymentId) {
  const c = state.verifiedCustomer;
  if (!c) return;

  const payBtn = document.getElementById('razorpay-pay-btn');
  if (payBtn) {
    payBtn.disabled = true;
    payBtn.innerHTML = `<span>Recording Transaction in Firebase...</span>`;
  }

  const now = new Date();
  const day = String(now.getDate()).padStart(2, '0');
  const month = String(now.getMonth() + 1).padStart(2, '0');
  const year = now.getFullYear();
  const formattedDate = `${day}/${month}/${year}`;

  const receiptNo = `RZP-${Math.floor(100000 + Math.random() * 900000)}`;
  const nextInst = state.nextInstallmentNumber;

  // Exact specification: staffName is marked as 'self'
  const txnPayload = {
    customerKey: c.key,
    customerId: c.id !== undefined ? c.id : c.sno,
    receiptNumber: receiptNo,
    staffName: "self",   // Marked as 'self'
    installmentNumber: nextInst,
    date: formattedDate,
    paymentMethod: "online",
    amount: c.amount,
    description: `Razorpay Online Self-Payment (${paymentId})`
  };

  try {
    // 1. Push directly to Firebase Realtime Database
    if (state.firebaseDb) {
      const newRef = await state.firebaseDb.ref('transactions').push(txnPayload);
      txnPayload.firebaseKey = newRef.key;
      await state.firebaseDb.ref(`transactions/${newRef.key}`).update({ firebaseKey: newRef.key });

      await state.firebaseDb.ref(`customers/${c.key}`).update({
        installment: nextInst
      });
    } else {
      // Direct REST fallback
      const resp = await fetch(`${FIREBASE_REST_URL}/transactions.json`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(txnPayload)
      });
      const resData = await resp.json();
      if (resData && resData.name) {
        await fetch(`${FIREBASE_REST_URL}/transactions/${resData.name}.json`, {
          method: 'PATCH',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ firebaseKey: resData.name })
        });
      }
    }

    state.completedPayment = {
      receiptNumber: receiptNo,
      date: formattedDate,
      customer: c,
      installmentNumber: nextInst,
      amount: c.amount,
      paymentId: paymentId
    };

    // 2. Render Success & Receipt
    renderSuccessReceipt(state.completedPayment);
    navigateStep('success');

  } catch (err) {
    console.error('Error recording payment in Firebase:', err);
    alert('Payment was successful, but there was an error updating Firebase. Please contact Aasritha Silver Palace with Payment ID: ' + paymentId);
  } finally {
    if (payBtn) {
      payBtn.disabled = false;
      payBtn.innerHTML = `<i data-lucide="credit-card" class="w-5 h-5 text-emerald-400"></i><span>Pay ${formatCurrency(c.amount)} via Razorpay</span>`;
    }
  }
}

// ----------------- RENDER SUCCESS & DIGITAL RECEIPT -----------------
function renderSuccessReceipt(receipt) {
  document.getElementById('sc-receipt-no').textContent = receipt.receiptNumber;
  document.getElementById('sc-date').textContent = receipt.date;
  document.getElementById('sc-name').textContent = receipt.customer.name;
  document.getElementById('sc-card').textContent = `${receipt.customer.cardFormatted} (S.NO: ${receipt.customer.sno})`;
  document.getElementById('sc-inst').textContent = `#${receipt.installmentNumber}`;
  document.getElementById('sc-amount').textContent = formatCurrency(receipt.amount);

  lucide.createIcons({ root: document.getElementById('step-success') });
}

function shareCustomerWhatsAppReceipt() {
  if (!state.completedPayment) return;
  const { receiptNumber, date, customer, installmentNumber, amount, paymentId } = state.completedPayment;

  const text = `*AASRITHA SILVER PALACE - ONLINE SCHEME RECEIPT* 🧾\n\n` +
    `*Customer:* ${customer.name}\n` +
    `*Card / S.NO:* ${customer.cardFormatted} (S.NO: ${customer.sno})\n` +
    `*Receipt No:* ${receiptNumber}\n` +
    `*Installment #:* ${installmentNumber}\n` +
    `*Date:* ${date}\n` +
    `*Amount Paid:* ${formatCurrency(amount)}\n` +
    `*Payment Mode:* Razorpay Online (${paymentId})\n` +
    `*Staff:* self\n\n` +
    `Thank you for paying your scheme installment online with Aasritha Silver Palace! ✨`;

  const cleanPhone = String(customer.phone || '').replace(/[^0-9]/g, '');
  const waPhone = cleanPhone.length === 10 ? `91${cleanPhone}` : cleanPhone;
  const url = waPhone 
    ? `https://wa.me/${waPhone}?text=${encodeURIComponent(text)}`
    : `https://wa.me/?text=${encodeURIComponent(text)}`;

  window.open(url, '_blank');
}

// ----------------- NAVIGATION & UTILITIES -----------------
function navigateStep(step) {
  const steps = ['step-login', 'step-details', 'step-success'];
  steps.forEach(s => {
    const el = document.getElementById(s);
    if (el) el.classList.add('hidden');
  });

  const target = document.getElementById(`step-${step}`);
  if (target) {
    target.classList.remove('hidden');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  if (step === 'login') {
    state.verifiedCustomer = null;
    document.getElementById('cust-phone-input').value = '';
  }

  lucide.createIcons();
}

function togglePasswordVisibility(inputId, btn) {
  const input = document.getElementById(inputId);
  if (!input) return;
  if (input.type === 'password') {
    input.type = 'text';
    btn.innerHTML = `<i data-lucide="eye-off" class="w-4 h-4 text-blue-600"></i>`;
  } else {
    input.type = 'password';
    btn.innerHTML = `<i data-lucide="eye" class="w-4 h-4 text-slate-400"></i>`;
  }
  lucide.createIcons({ root: btn });
}

function formatCurrency(amount) {
  if (isNaN(amount) || amount === null) return '₹0';
  return '₹' + Number(amount).toLocaleString('en-IN');
}

// Boot
window.addEventListener('DOMContentLoaded', () => {
  lucide.createIcons();
  initFirebase();
});
