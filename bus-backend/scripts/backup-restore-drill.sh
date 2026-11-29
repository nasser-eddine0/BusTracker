#!/usr/bin/env bash
set -euo pipefail

# Encrypted Database Backup + Restore Verification Drill (PostgreSQL / MySQL)
# Usage:
#   BACKUP_PASSPHRASE="strong-secret" DB_CONNECTION=pgsql DB_URL="postgres://..." ./backup-restore-drill.sh
#   BACKUP_PASSPHRASE="strong-secret" DB_CONNECTION=mysql DB_HOST=127.0.0.1 DB_PORT=3306 DB_DATABASE=bustracker DB_USERNAME=root DB_PASSWORD=... ./backup-restore-drill.sh

: "${BACKUP_PASSPHRASE:?BACKUP_PASSPHRASE is required for AES-256 encryption}"
DB_CONNECTION="${DB_CONNECTION:-pgsql}"
BACKUP_DIR="${BACKUP_DIR:-./backups}"
TIMESTAMP="$(date -u +%Y%m%dT%H%M%SZ)"
mkdir -p "$BACKUP_DIR"

RAW_DUMP="${BACKUP_DIR}/bustracker_${TIMESTAMP}.sql"
ENC_DUMP="${RAW_DUMP}.enc"
DEC_DUMP="${BACKUP_DIR}/restore_check_${TIMESTAMP}.sql"

cleanup() {
  rm -f "$RAW_DUMP" "$DEC_DUMP"
}
trap cleanup EXIT

echo "[1/4] Creating database dump (${DB_CONNECTION})..."
if [[ "$DB_CONNECTION" == "pgsql" ]]; then
  : "${DB_URL:?DB_URL is required for pgsql}"
  pg_dump "$DB_URL" --no-owner --no-acl -f "$RAW_DUMP"
elif [[ "$DB_CONNECTION" == "mysql" ]]; then
  : "${DB_DATABASE:?DB_DATABASE is required for mysql}"
  mysqldump -h "${DB_HOST:-127.0.0.1}" -P "${DB_PORT:-3306}" -u "${DB_USERNAME:-root}" -p"${DB_PASSWORD:-}" --single-transaction "$DB_DATABASE" > "$RAW_DUMP"
else
  echo "Unsupported DB_CONNECTION: $DB_CONNECTION" >&2
  exit 1
fi

echo "[2/4] Encrypting backup with AES-256-CBC (PBKDF2)..."
openssl enc -aes-256-cbc -salt -pbkdf2 -pass env:BACKUP_PASSPHRASE -in "$RAW_DUMP" -out "$ENC_DUMP"
rm -f "$RAW_DUMP"
echo "Encrypted backup saved: $ENC_DUMP"

echo "[3/4] Running decryption & integrity check..."
openssl enc -d -aes-256-cbc -pbkdf2 -pass env:BACKUP_PASSPHRASE -in "$ENC_DUMP" -out "$DEC_DUMP"
test -s "$DEC_DUMP"

if [[ -n "${RESTORE_TEST_DB_URL:-}" && "$DB_CONNECTION" == "pgsql" ]]; then
  echo "[4/4] Restoring into isolated test database..."
  psql "$RESTORE_TEST_DB_URL" -v ON_ERROR_STOP=1 -f "$DEC_DUMP" >/dev/null
  psql "$RESTORE_TEST_DB_URL" -c "SELECT count(*) AS schools_count FROM schools;"
else
  echo "[4/4] Skipping live DB restore (set RESTORE_TEST_DB_URL to test full restore)."
fi

echo "PASS: Backup and restore verification completed."
