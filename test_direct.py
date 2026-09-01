#!/usr/bin/env python3
"""
Direct unit test for AJ Schemes Portal (Clean setup with direct Firebase integration).
"""

import os
import sys
import sqlite3

BASE_DIR = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, BASE_DIR)

from server import DB_PATH, init_db, hash_password, get_db, FIREBASE_CONFIG

def test_database_and_logic():
    print(">>> Initializing clean database...")
    init_db()

    conn = get_db()
    cursor = conn.cursor()

    # 1. Check admin user
    cursor.execute("SELECT * FROM users WHERE id = 'admin'")
    user = cursor.fetchone()
    assert user is not None, "Admin user should exist"
    assert user['password_hash'] == hash_password('ajschemes@098'), "Password hash must match"
    print("✓ Admin credentials verified ('admin' / 'ajschemes@098')")

    # 2. Check Firebase configuration
    assert FIREBASE_CONFIG['projectId'] == 'schemes-25766'
    assert 'schemes-25766-default-rtdb.asia-southeast1.firebasedatabase.app' in FIREBASE_CONFIG['databaseURL']
    print(f"✓ Firebase Realtime Database configured to: {FIREBASE_CONFIG['databaseURL']}")

    conn.close()

    print("\n============================================================")
    print(" ALL TESTS PASSED! APPLICATION CONFIGURED FOR LIVE FIREBASE")
    print("============================================================")

if __name__ == '__main__':
    test_database_and_logic()
