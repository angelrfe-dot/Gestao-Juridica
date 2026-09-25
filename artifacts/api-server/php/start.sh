#!/bin/sh
set -eu
ROOT=$(CDPATH= cd -- "$(dirname "$0")" && pwd)
PORT=${PORT:-8080}
LOCAL=0
if [ -z "${DB_PASSWORD:-}" ]; then
  LOCAL=1; STORE="$ROOT/.storage/mariadb"; mkdir -p "$STORE"; chmod 700 "$STORE"
  DB_PORT=${DB_PORT:-3307}; export DB_HOST=127.0.0.1 DB_PORT
  if [ ! -d "$STORE/mysql" ]; then
    mariadb-install-db \
      --datadir="$STORE" \
      --auth-root-authentication-method=normal \
      --skip-test-db >/dev/null 2>&1
  fi
  mariadbd \
    --datadir="$STORE" \
    --bind-address=127.0.0.1 \
    --port="$DB_PORT" \
    --socket="$STORE/mysqld.sock" \
    --skip-networking=0 \
    --log-error="$STORE/error.log" >/dev/null 2>&1 &
  DB_PID=$!; trap 'kill "$DB_PID" 2>/dev/null || true' EXIT INT TERM
  for i in $(seq 1 30); do mysqladmin --protocol=tcp -h127.0.0.1 -P"$DB_PORT" ping >/dev/null 2>&1 && break; sleep 1; done
  mysql --protocol=tcp -h127.0.0.1 -P"$DB_PORT" -uroot < "$ROOT/schema.sql" >/dev/null
  export DB_DATABASE=law_office DB_USERNAME=law_office
  if [ -f "$STORE/.env" ]; then
    DB_PASSWORD=$(sed -n 's/^DB_PASSWORD=//p' "$STORE/.env")
  else
    DB_PASSWORD="workspace-only-$(date +%s)-$$"
  fi
  export DB_PASSWORD
  mysql --protocol=tcp -h127.0.0.1 -P"$DB_PORT" -uroot -e "CREATE USER IF NOT EXISTS 'law_office'@'127.0.0.1' IDENTIFIED BY '${DB_PASSWORD}'; ALTER USER 'law_office'@'127.0.0.1' IDENTIFIED BY '${DB_PASSWORD}'; GRANT ALL ON law_office.* TO 'law_office'@'127.0.0.1'; FLUSH PRIVILEGES;" >/dev/null
  umask 077; printf 'DB_HOST=%s\nDB_PORT=%s\nDB_DATABASE=law_office\nDB_USERNAME=law_office\nDB_PASSWORD=%s\n' "$DB_HOST" "$DB_PORT" "$DB_PASSWORD" > "$STORE/.env"
else
  export DB_HOST=${DB_HOST:-127.0.0.1} DB_PORT=${DB_PORT:-3306} DB_DATABASE=${DB_DATABASE:-law_office} DB_USERNAME=${DB_USERNAME:-law_office}
fi
php -r '$p=new PDO("mysql:host=".getenv("DB_HOST").";port=".getenv("DB_PORT").";dbname=".getenv("DB_DATABASE"),getenv("DB_USERNAME"),getenv("DB_PASSWORD")); if(!$p->query("SELECT id FROM roles WHERE name=\"admin\"")->fetch()){ $p->exec("INSERT INTO roles(name) VALUES(\"admin\")"); } $rid=$p->query("SELECT id FROM roles WHERE name=\"admin\"")->fetchColumn(); $s=$p->prepare("INSERT IGNORE INTO users(name,email,password_hash,role_id) VALUES(?,?,?,?)"); $s->execute(["Administrador","admin@example.test",password_hash("ChangeMe123!",PASSWORD_DEFAULT),$rid]); $s=$p->prepare("INSERT INTO clients(person_type,name,document,status) SELECT ?,?,?,? WHERE NOT EXISTS (SELECT 1 FROM clients WHERE name=?)"); foreach([["individual","Ana Souza","seed-ana","active"],["company","Construtora Horizonte Ltda","seed-horizonte","active"],["individual","Bruno Lima","seed-bruno","inactive"]] as $x){$s->execute([$x[0],$x[1],$x[2],$x[3],$x[1]]);}'
php -S 0.0.0.0:"$PORT" -t "$ROOT/public"