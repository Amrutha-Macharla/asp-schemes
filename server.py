#!/usr/bin/env python3
"""
AJ Schemes Portal - Backend Server & Static Host with Firebase Realtime Database
Customer Scheme Management Portal for Amrutha Jewellers (AJ)
Supports Admin Portal (/) and Customer Direct Pay Portal (/pay)
NO hardcoded test data - reflects ONLY live data from Firebase.
"""

import os
import sys
import json
import sqlite3
import hashlib
import secrets
import mimetypes
from urllib.parse import urlparse, parse_qs
from http.server import HTTPServer, BaseHTTPRequestHandler

BASE_DIR = os.path.dirname(os.path.abspath(__file__))
DATA_DIR = os.path.join(BASE_DIR, 'data')
PUBLIC_DIR = os.path.join(BASE_DIR, 'public')
DB_PATH = os.path.join(DATA_DIR, 'aj_schemes.db')

os.makedirs(DATA_DIR, exist_ok=True)
os.makedirs(PUBLIC_DIR, exist_ok=True)

# Firebase Realtime Database Configuration
FIREBASE_CONFIG = {
    "apiKey": "AIzaSyDeJqJkf2b50EuTi962yoIzRp3rRbkvYJo",
    "authDomain": "schemes-25766.firebaseapp.com",
    "databaseURL": "https://schemes-25766-default-rtdb.asia-southeast1.firebasedatabase.app",
    "projectId": "schemes-25766",
    "storageBucket": "schemes-25766.firebasestorage.app",
    "messagingSenderId": "793600941863",
    "appId": "1:793600941863:web:37bf4918f0cad30de2d302",
    "measurementId": "G-673ZLBR7MG"
}
FIREBASE_DB_URL = "https://schemes-25766-default-rtdb.asia-southeast1.firebasedatabase.app"

# In-memory session store: session_token -> user_dict
SESSIONS = {}

def get_db():
    conn = sqlite3.connect(DB_PATH)
    conn.row_factory = sqlite3.Row
    return conn

def hash_password(password: str) -> str:
    return hashlib.sha256(password.encode('utf-8')).hexdigest()

def init_db():
    conn = get_db()
    cursor = conn.cursor()

    # Users table
    cursor.execute("""
    CREATE TABLE IF NOT EXISTS users (
        id TEXT PRIMARY KEY,
        password_hash TEXT NOT NULL,
        name TEXT NOT NULL,
        role TEXT DEFAULT 'admin',
        created_at TIMESTAMP DEFAULT CURRENT_TIMESTAMP
    )
    """)

    # Seed admin user
    admin_id = "admin"
    admin_pass = "admin@098"
    admin_hash = hash_password(admin_pass)
    cursor.execute("SELECT id, password_hash FROM users WHERE id = ?", (admin_id,))
    row = cursor.fetchone()
    if not row:
        cursor.execute(
            "INSERT INTO users (id, password_hash, name, role) VALUES (?, ?, ?, ?)",
            (admin_id, admin_hash, "Administrator", "admin")
        )
    else:
        if row['password_hash'] != admin_hash:
            cursor.execute("UPDATE users SET password_hash = ? WHERE id = ?", (admin_hash, admin_id))

    conn.commit()
    conn.close()

class AJSchemeHandler(BaseHTTPRequestHandler):
    def log_message(self, format, *args):
        sys.stderr.write("%s - - [%s] %s\n" % (self.client_address[0], self.log_date_time_string(), format%args))

    def send_json_response(self, data, status_code=200):
        body = json.dumps(data, default=str).encode('utf-8')
        self.send_response(status_code)
        self.send_header('Content-Type', 'application/json; charset=utf-8')
        self.send_header('Content-Length', str(len(body)))
        self.send_header('Access-Control-Allow-Origin', '*')
        self.send_header('Access-Control-Allow-Methods', 'GET, POST, PUT, DELETE, OPTIONS')
        self.send_header('Access-Control-Allow-Headers', 'Content-Type, Authorization, X-Session-Token')
        self.end_headers()
        self.wfile.write(body)

    def send_error_json(self, message, status_code=400):
        self.send_json_response({"success": False, "error": message}, status_code)

    def parse_body_json(self):
        try:
            content_length = int(self.headers.get('Content-Length', 0))
            if content_length == 0:
                return {}
            post_data = self.rfile.read(content_length)
            return json.loads(post_data.decode('utf-8'))
        except Exception:
            return None

    def get_session_token(self):
        token = self.headers.get('X-Session-Token')
        if not token:
            auth_header = self.headers.get('Authorization', '')
            if auth_header.startswith('Bearer '):
                token = auth_header[7:].strip()
        if not token:
            cookie_header = self.headers.get('Cookie', '')
            for cookie in cookie_header.split(';'):
                if '=' in cookie:
                    k, v = cookie.strip().split('=', 1)
                    if k == 'aj_session':
                        token = v
                        break
        return token

    def is_authenticated(self):
        token = self.get_session_token()
        if token and token in SESSIONS:
            return SESSIONS[token]
        return None

    def do_OPTIONS(self):
        self.send_response(204)
        self.send_header('Access-Control-Allow-Origin', '*')
        self.send_header('Access-Control-Allow-Methods', 'GET, POST, PUT, DELETE, OPTIONS')
        self.send_header('Access-Control-Allow-Headers', 'Content-Type, Authorization, X-Session-Token')
        self.end_headers()

    def do_GET(self):
        parsed = urlparse(self.path)
        path = parsed.path

        # Static assets and custom routes
        if not path.startswith('/api/'):
            return self.serve_static(path)

        # Public Session & Firebase Config API
        if path == '/api/session':
            user = self.is_authenticated()
            if user:
                return self.send_json_response({
                    "success": True,
                    "authenticated": True,
                    "user": user,
                    "firebase": FIREBASE_CONFIG
                })
            return self.send_json_response({
                "success": False,
                "authenticated": False,
                "firebase": FIREBASE_CONFIG
            }, 200)

        if path == '/api/firebase/config':
            return self.send_json_response({
                "success": True,
                "config": FIREBASE_CONFIG
            })

        return self.send_error_json("Not Found", 404)

    def do_POST(self):
        parsed = urlparse(self.path)
        path = parsed.path
        body = self.parse_body_json()

        if body is None:
            return self.send_error_json("Invalid JSON payload", 400)

        # POST /api/auth/login
        if path == '/api/auth/login':
            username = body.get('username', '').strip()
            password = body.get('password', '').strip()

            if not username or not password:
                return self.send_error_json("Username and password are required", 400)

            conn = get_db()
            cursor = conn.cursor()
            cursor.execute("SELECT * FROM users WHERE id = ?", (username,))
            user = cursor.fetchone()
            conn.close()

            if not user or user['password_hash'] != hash_password(password):
                return self.send_error_json("Invalid username or password", 401)

            token = secrets.token_hex(24)
            user_data = {
                "id": user['id'],
                "name": user['name'],
                "role": user['role']
            }
            SESSIONS[token] = user_data

            return self.send_json_response({
                "success": True,
                "token": token,
                "user": user_data,
                "firebase": FIREBASE_CONFIG
            })

        # POST /api/auth/logout
        if path == '/api/auth/logout':
            token = self.get_session_token()
            if token and token in SESSIONS:
                del SESSIONS[token]
            return self.send_json_response({"success": True})

        return self.send_error_json("Not Found", 404)

    def serve_static(self, path):
        # Dedicated short routes for customer self-payment
        if path in ('/pay', '/pay/', '/p', '/p/', '/pay.html'):
            file_path = os.path.join(PUBLIC_DIR, 'pay.html')
        elif path == '/' or path == '':
            file_path = os.path.join(PUBLIC_DIR, 'index.html')
        else:
            rel_path = path.lstrip('/')
            file_path = os.path.join(PUBLIC_DIR, rel_path)

        if not os.path.exists(file_path) or os.path.isdir(file_path):
            file_path = os.path.join(PUBLIC_DIR, 'index.html')

        content_type, _ = mimetypes.guess_type(file_path)
        if not content_type:
            content_type = 'text/html' if file_path.endswith('.html') else 'application/octet-stream'

        try:
            with open(file_path, 'rb') as f:
                content = f.read()
            self.send_response(200)
            self.send_header('Content-Type', content_type)
            self.send_header('Content-Length', str(len(content)))
            self.send_header('Cache-Control', 'no-cache, must-revalidate')
            self.end_headers()
            self.wfile.write(content)
        except Exception as e:
            self.send_error_json(f"Error serving file: {str(e)}", 500)

def run_server(port=8085):
    init_db()
    server_address = ('', port)
    httpd = HTTPServer(server_address, AJSchemeHandler)
    print(f"============================================================")
    print(f"  AJ Schemes Portal (Admin & Customer Pay)")
    print(f"  Admin Portal:        http://127.0.0.1:{port}")
    print(f"  Customer Pay Portal: http://127.0.0.1:{port}/pay")
    print(f"  Firebase Realtime:   https://schemes-25766-default-rtdb.asia-southeast1.firebasedatabase.app")
    print(f"============================================================")
    try:
        httpd.serve_forever()
    except KeyboardInterrupt:
        print("\nShutting down server...")
        httpd.server_close()

if __name__ == '__main__':
    port = 8085
    if len(sys.argv) > 1:
        try:
            port = int(sys.argv[1])
        except ValueError:
            pass
    run_server(port)
