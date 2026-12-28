#!/usr/bin/env bash
# Builds the database of a new TEST server, once: two users, all tables, the demo users and the price history.
# It cannot delete a database: it stops when the owner already exists.
#
# Needs /run/bions-test/app.env and setup.env, and the oracle container running (docs/runbooks/aws-server.md).
set -euo pipefail
cd "$(dirname "$0")"
run=${BIONS_RUN_DIR:-/run/bions-test}

setting() { sed -n "s/^$2=//p" "$run/$1" | tr -d '\r'; }
owner_password=$(setting setup.env DB_OWNER_PASSWORD)
app_password=$(setting app.env DB_PASSWORD)
admin_password=A$(openssl rand -hex 14)
for password in "$owner_password" "$app_password"; do
  [[ "$password" =~ ^[A-Za-z0-9]{20,}$ ]] || { echo "DB_OWNER_PASSWORD and DB_PASSWORD need 20 or more letters and digits, nothing else." >&2; exit 1; }
done

# Runs the SQL it reads from stdin. SQL*Plus repeats a statement that failed, password included, so on an error only the
# error numbers are shown.
sql() {
  local output errors
  output=$(docker compose exec -T -w /tmp/bns_db -e NLS_LANG=AMERICAN_AMERICA.AL32UTF8 oracle sqlplus -s "$@") || true
  errors=$(grep -oE '\b(ORA|SP2|PLS)-[0-9]+' <<<"$output" | sort | uniq -c || true)
  [[ -z "$errors" && "$output" == *"$marker"* ]] || { echo "The database refused a step: ${errors:-no answer}" >&2; exit 1; }
}
marker=STEP_FINISHED

docker compose exec -T -u root oracle rm -rf /tmp/bns_db
docker compose cp ../../database_template/db oracle:/tmp/bns_db

echo "1/3 Users"
sql / as sysdba <<SQL
WHENEVER SQLERROR EXIT FAILURE
-- The image comes with admin passwords of its own. Nobody needs the new one: on this host "sqlplus / as sysdba" is enough.
ALTER USER sys IDENTIFIED BY "$admin_password" CONTAINER=ALL;
ALTER USER system IDENTIFIED BY "$admin_password" ACCOUNT LOCK CONTAINER=ALL;
ALTER SESSION SET CONTAINER = FREEPDB1;
ALTER USER pdbadmin ACCOUNT LOCK;
CREATE USER bions_owner IDENTIFIED BY "$owner_password";
CREATE USER bions_app IDENTIFIED BY "$app_password";
DECLARE
  n NUMBER;
BEGIN
  SELECT COUNT(*) INTO n FROM dba_tablespaces WHERE tablespace_name = 'USERS';
  IF n = 0 THEN
    EXECUTE IMMEDIATE q'[CREATE TABLESPACE users DATAFILE '/opt/oracle/oradata/FREE/FREEPDB1/users01.dbf' SIZE 100M AUTOEXTEND ON NEXT 50M MAXSIZE 10G]';
  END IF;
END;
/
ALTER USER bions_owner DEFAULT TABLESPACE users QUOTA UNLIMITED ON users;
GRANT CONNECT, RESOURCE TO bions_owner;
-- The app reads and changes rows (the right to change them follows in step 2). It cannot create, change or drop a table.
GRANT CREATE SESSION TO bions_app;
GRANT SELECT ANY TABLE, INSERT ANY TABLE ON SCHEMA bions_owner TO bions_app;
CREATE TRIGGER bions_app.use_owner_tables AFTER LOGON ON bions_app.SCHEMA
BEGIN
  EXECUTE IMMEDIATE 'ALTER SESSION SET CURRENT_SCHEMA = bions_owner';
END;
/
PROMPT $marker
EXIT
SQL

echo "2/3 Tables and demo data"
sql /nolog <<SQL
CONNECT bions_owner/"$owner_password"@localhost:1521/FREEPDB1
@00-run-all.sql
DECLARE
  n NUMBER;
BEGIN
  -- SQL*Plus calls a broken trigger only a warning, and the ledger rules are triggers.
  SELECT (SELECT COUNT(*) FROM user_objects WHERE status <> 'VALID') + (SELECT COUNT(*) FROM user_triggers WHERE status <> 'ENABLED') INTO n FROM dual;
  IF n > 0 THEN RAISE_APPLICATION_ERROR(-20001, 'A view or trigger is broken or switched off'); END IF;
  -- The app changes rows everywhere, except in the record of who did what: there it can only read and add.
  FOR t IN (SELECT table_name FROM user_tables WHERE table_name <> 'BNS_AUDIT_EVENT') LOOP
    EXECUTE IMMEDIATE 'GRANT UPDATE, DELETE ON ' || t.table_name || ' TO bions_app';
  END LOOP;
END;
/
PROMPT $marker
EXIT
SQL

echo "3/3 Demo passwords, price history and checks, as the app's own user"
for script in seed-dev seed-market-history db-check check-data; do
  docker compose run --rm setup "scripts/$script.js"
done
echo "The database is ready."
