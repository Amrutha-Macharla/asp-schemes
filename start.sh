#!/usr/bin/env bash
# AJ Schemes Portal Startup Script
DIR="$( cd "$( dirname "${BASH_SOURCE[0]}" )" >/dev/null 2>&1 && pwd )"
PORT=${1:-8085}

echo "============================================================"
echo " Starting AJ Schemes Portal..."
echo " Open in browser: http://localhost:${PORT}"
echo " Default Login:  admin / admin@098"
echo "============================================================"

python3 "${DIR}/server.py" "${PORT}"
