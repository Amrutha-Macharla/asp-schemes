# AJ Schemes Portal (Customer Schemes Web App)

A dedicated, self-contained Customer Scheme & Installments Management Web Portal for **Amrutha Jewellers (AJ)**. Clean, lightning fast, with zero third-party watermark ("Made by Atoms").

---

## 🔐 Administrative Credentials

- **ID / Username**: `admin`
- **Password**: `admin@098`

---

## 🚀 Quick Start

### On macOS / Linux:
```bash
cd "/Users/amruthamacharla/Documents/imp docs/aj-schemes-portal"
./start.sh
```
*(Runs by default on `http://localhost:8085`)*

### On Windows:
Double-click `start.bat` or run:
```cmd
start.bat
```

---

## ✨ Features Included

1. **Customer Schemes Dashboard (`/customers`)**:
   - 4-column responsive grid matching screenshot layout.
   - Real-time search across Customer Name, Phone number, Card number (`So 2`), and S.NO.
   - Paginated display (20 per page) with customer counts.
   - Monthly scheme amounts highlighted in bold green.
2. **Customer Details & Transactions (`/customer/:id`)**:
   - Customer info card (S.NO, Card Number with icon, Name, Phone with direct WhatsApp/call link, Amount, Status badge).
   - Full transaction ledger table: Date, Receipt #, Installment # (`#14`, `#13`, etc.), Payment Method badge (Cash/Transfer/UPI), Staff Name, Description, and Actions.
   - Edit Customer & Close Account capabilities.
3. **New Customer & Transaction Registration**:
   - Form for adding new customers with auto-generated Serial Number and Card Number.
   - Form for recording new installment transactions with receipt numbers, payment method, date, and staff.
4. **Daily Transactions Ledger**:
   - Aggregated daily report of all collections by date.
   - Breakdown of Cash vs. Transfer/Online payments and grand totals.
5. **Printable Receipts & WhatsApp Share**:
   - Professional digital receipt voucher with 1-click print styling.
   - Instant WhatsApp receipt generator to send confirmation directly to customer.
6. **Zero Watermark**:
   - Pure, unbranded UI without any "Made by Atoms" watermark.
