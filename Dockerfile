# =============================================================================
#  Imagem "tudo em um": aplicacao + MySQL + MongoDB + Redis + Neo4j.
#  O supervisord mantem os cinco processos no ar (veja docker/supervisord.conf).
#
#  E uma escolha para facilitar a demonstracao em aula. Em producao, cada banco
#  ficaria no seu proprio container.
# =============================================================================

# Imagens oficiais, usadas apenas como origem dos binarios
FROM mongo:7 AS mongo
FROM neo4j:5-community AS neo4j

# Dependencias da aplicacao
FROM node:20-bookworm-slim AS node
WORKDIR /app
COPY package.json package-lock.json ./
RUN npm ci --omit=dev

# Imagem final
FROM ubuntu:24.04

# MySQL 8.0 e Redis 7 vem do apt; as lib* sao exigidas pelo mongod.
# O policy-rc.d impede que o apt tente iniciar os servicos durante o build.
RUN printf '#!/bin/sh\nexit 101\n' > /usr/sbin/policy-rc.d \
 && chmod +x /usr/sbin/policy-rc.d \
 && apt-get update \
 && DEBIAN_FRONTEND=noninteractive apt-get install -y --no-install-recommends \
      ca-certificates supervisor mysql-server-8.0 redis-server \
      libcurl4t64 libssl3t64 libgssapi-krb5-2 \
 && rm -rf /var/lib/apt/lists/* /var/lib/mysql/* \
 && useradd --system --no-create-home mongodb \
 && useradd --system --user-group --home-dir /var/lib/neo4j neo4j \
 && install -d -o neo4j -g neo4j /var/log/neo4j

COPY --from=mongo /usr/bin/mongod /usr/bin/mongosh /usr/bin/

COPY --from=neo4j /opt/java/openjdk /opt/java/openjdk
COPY --from=neo4j --chown=neo4j:neo4j /var/lib/neo4j /var/lib/neo4j
COPY docker/neo4j.conf /tmp/neo4j.conf
RUN cat /tmp/neo4j.conf >> /var/lib/neo4j/conf/neo4j.conf && rm /tmp/neo4j.conf
ENV JAVA_HOME=/opt/java/openjdk \
    NEO4J_HOME=/var/lib/neo4j \
    PATH=/var/lib/neo4j/bin:/opt/java/openjdk/bin:/usr/local/sbin:/usr/local/bin:/usr/sbin:/usr/bin:/sbin:/bin

COPY --from=node /usr/local/bin/node /usr/local/bin/node

# Substitui a configuracao padrao do Ubuntu
COPY docker/mysql.cnf /etc/mysql/mysql.conf.d/mysqld.cnf
COPY docker/supervisord.conf /etc/supervisor/supervisord.conf
COPY docker/entrypoint.sh /usr/local/bin/entrypoint.sh
# Em builds a partir do Windows os arquivos chegam com permissao 777, e o MySQL
# ignora configuracao gravavel por todos.
RUN chmod 644 /etc/mysql/mysql.conf.d/mysqld.cnf \
 && chmod 755 /usr/local/bin/entrypoint.sh

WORKDIR /app
COPY --from=node /app/node_modules ./node_modules
COPY . .

# 3000 loja | 3306 MySQL | 27017 MongoDB | 6379 Redis | 7474/7687 Neo4j
EXPOSE 3000 3306 27017 6379 7474 7687

HEALTHCHECK --interval=10s --timeout=5s --start-period=120s --retries=3 \
  CMD ["node", "-e", "fetch('http://127.0.0.1:' + (process.env.PORT || 3000)).then(r => process.exit(r.ok ? 0 : 1), () => process.exit(1))"]

ENTRYPOINT ["entrypoint.sh"]
