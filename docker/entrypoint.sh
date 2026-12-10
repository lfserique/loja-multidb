#!/bin/bash
# -----------------------------------------------------------------------------
# Prepara os diretorios de dados em /data (so na primeira execucao) e entrega o
# controle ao supervisord, que inicia os bancos e a aplicacao.
# -----------------------------------------------------------------------------
set -euo pipefail

# Mesmos valores padrao de src/config.js
MYSQL_DATABASE="${MYSQL_DATABASE:-loja}"
MYSQL_USER="${MYSQL_USER:-loja}"
MYSQL_PASSWORD="${MYSQL_PASSWORD:-loja123}"
MYSQL_ROOT_PASSWORD="${MYSQL_ROOT_PASSWORD:-root123}"
NEO4J_PASSWORD="${NEO4J_PASSWORD:-neo4j12345}"

mkdir -p /data/mongo /data/redis /data/neo4j /var/log/loja /var/run/mysqld
chown mysql:mysql /var/run/mysqld
chown mongodb /data/mongo
chown redis /data/redis
chown neo4j /data/neo4j

# MySQL: inicializa em pasta temporaria e so entao renomeia, para que uma
# interrupcao no meio do caminho nao deixe um banco pela metade.
if [ ! -d /data/mysql ]; then
  echo "Primeira execucao: inicializando o MySQL..."
  rm -rf /data/mysql.tmp
  install -d -o mysql -g mysql /data/mysql.tmp
  mysqld --no-defaults --initialize-insecure --user=mysql --datadir=/data/mysql.tmp \
    >> /var/log/loja/mysql.log 2>&1 || { cat /var/log/loja/mysql.log; exit 1; }
  mv /data/mysql.tmp /data/mysql
fi

# Executado pelo mysqld a cada start (idempotente): banco, usuario e senhas.
cat > /etc/mysql/loja-init.sql <<SQL
CREATE DATABASE IF NOT EXISTS \`${MYSQL_DATABASE}\` CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;
CREATE USER IF NOT EXISTS '${MYSQL_USER}'@'%' IDENTIFIED BY '${MYSQL_PASSWORD}';
GRANT ALL PRIVILEGES ON \`${MYSQL_DATABASE}\`.* TO '${MYSQL_USER}'@'%';
ALTER USER 'root'@'localhost' IDENTIFIED BY '${MYSQL_ROOT_PASSWORD}';
SQL
chown mysql /etc/mysql/loja-init.sql
chmod 600 /etc/mysql/loja-init.sql

# Neo4j: a senha inicial so pode ser definida antes do primeiro start.
if [ ! -d /data/neo4j/databases ]; then
  echo "Primeira execucao: definindo a senha do Neo4j..."
  setpriv --reuid=neo4j --regid=neo4j --clear-groups \
    neo4j-admin dbms set-initial-password "$NEO4J_PASSWORD" > /dev/null
fi

echo "Iniciando MySQL, MongoDB, Redis, Neo4j e a aplicacao..."
exec supervisord -c /etc/supervisor/supervisord.conf
