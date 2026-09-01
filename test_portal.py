#!/usr/bin/env python3
"""
Test script to verify AJ Schemes Portal backend functionality and APIs.
"""

import os
import sys
import json
import sqlite3
import urllib.request
import urllib.error
import threading
import time

BASE_DIR = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, BASE_DIR)

from server import run_server, DB_PATH, init_db

def start_test_server(port=8099):
    t = threading.Thread(target=run_server, args=(port,), daemon=True)
    t.start()
    time.sleep(1)
    return f"http://127.0.0.1:{port}"

def run_tests():
    print(">>> Initializing database and running tests...")
    init_db()

    conn = sqlite3.connect(DB_PATH)
    cursor = conn.cursor()
    cursor.execute("SELECT COUNT(*) as count FROM customers")
    cust_count = cursor.fetchone()[0]
    cursor.execute("SELECT COUNT(*) as count FROM transactions")
    txn_count = cursor.fetchone()[0]
    conn.close()

    print(f"✓ Seeded {cust_count} customers and {txn_count} transactions in SQLite database")
    assert cust_count >= 79, "Expected at least 79 customers"
    assert txn_count >= 14, "Expected at least 14 transactions"

    # Start test server
    base_url = start_test_server(8099)
    print(f"✓ Server started at {base_url}")

    # Test 1: Session unauthenticated
    req = urllib.request.Request(f"{base_url}/api/session")
    with urllib.request.urlopen(req) as resp:
        data = json.loads(resp.read().decode('utf-8'))
        assert data.get('authenticated') is False, "Expected unauthenticated session"
    print("✓ Session unauthenticated check passed")

    # Test 2: Login
    login_payload = json.dumps({"username": "admin", "password": "admin@098"}).encode('utf-8')
    req = urllib.request.Request(f"{base_url}/api/auth/login", data=login_payload, headers={"Content-Type": "application/json"})
    with urllib.request.urlopen(req) as resp:
        login_res = json.loads(resp.read().decode('utf-8'))
        assert login_res['success'] is True
        token = login_res['token']
        print(f"✓ Login successful, received session token: {token[:8]}...")

    headers = {"X-Session-Token": token, "Content-Type": "application/json"}

    # Test 3: List customers with pagination
    req = urllib.request.Request(f"{base_url}/api/customers?page=1&limit=20", headers=headers)
    with urllib.request.urlopen(req) as resp:
        res = json.loads(resp.read().decode('utf-8'))
        assert res['success'] is True
        assert len(res['customers']) == 20
        assert res['total'] >= 79
        print(f"✓ Customers list returned {len(res['customers'])} items, total: {res['total']}")

    # Test 4: Search for "Sailaja"
    req = urllib.request.Request(f"{base_url}/api/customers?q=Sailaja", headers=headers)
    with urllib.request.urlopen(req) as resp:
        res = json.loads(resp.read().decode('utf-8'))
        assert res['success'] is True
        assert any("Sailaja" in c['name'] for c in res['customers'])
        print(f"✓ Search for 'Sailaja' found {len(res['customers'])} record(s)")

    # Test 5: Get customer 2 details with all transactions
    req = urllib.request.Request(f"{base_url}/api/customers/2", headers=headers)
    with urllib.request.urlopen(req) as resp:
        res = json.loads(resp.read().decode('utf-8'))
        assert res['success'] is True
        cust = res['customer']
        assert cust['name'] == "I.n. Sailaja garu"
        assert len(cust['transactions']) == 14
        assert cust['total_paid'] == 28000.0
        print(f"✓ Customer 2 details verified with 14 installments and total paid ₹{cust['total_paid']}")

    # Test 6: Add new customer
    new_cust_payload = json.dumps({
        "serial_no": 80,
        "customer_id_str": "80",
        "name": "Test Customer",
        "phone": "9999988888",
        "card_number": "So 80",
        "amount": 2000,
        "status": "Active"
    }).encode('utf-8')
    req = urllib.request.Request(f"{base_url}/api/customers", data=new_cust_payload, headers=headers)
    with urllib.request.urlopen(req) as resp:
        res = json.loads(resp.read().decode('utf-8'))
        assert res['success'] is True
        new_cust_id = res['id']
        print(f"✓ Created new customer with ID {new_cust_id}")

    # Test 7: Add transaction for new customer
    txn_payload = json.dumps({
        "customer_id": new_cust_id,
        "receipt_number": "6001",
        "staff_name": "Aashu",
        "installment_no": 1,
        "transaction_date": "2026-09-01",
        "payment_method": "Cash",
        "amount": 2000,
        "description": "First installment"
    }).encode('utf-8')
    req = urllib.request.Request(f"{base_url}/api/transactions", data=txn_payload, headers=headers)
    with urllib.request.urlopen(req) as resp:
        res = json.loads(resp.read().decode('utf-8'))
        assert res['success'] is True
        print(f"✓ Recorded transaction for new customer")

    # Test 8: Daily transactions ledger
    req = urllib.request.Request(f"{base_url}/api/daily-transactions?date=2026-09-01", headers=headers)
    with urllib.request.urlopen(req) as resp:
        res = json.loads(resp.read().decode('utf-8'))
        assert res['success'] is True
        assert res['summary']['count'] >= 1
        assert res['summary']['grand_total'] >= 2000
        print(f"✓ Daily transactions verified for 2026-09-01 (Total: ₹{res['summary']['grand_total']})")

    print("\n============================================================")
    print(" ALL BACKEND & API TESTS PASSED SUCCESSFULLY! (100% OK)")
    print("============================================================")

if __name__ == '__main__':
    run_tests()
