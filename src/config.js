// -----------------------------------------------------------------------------
// Configuracao central da aplicacao.
// Todas as credenciais/enderecos vem de variaveis de ambiente, com valores
// padrao adequados tanto para o docker-compose quanto para servicos nativos
// instalados no WSL2 (localhost). Basta exportar as variaveis para apontar
// para outro host.
// -----------------------------------------------------------------------------
'use strict';

module.exports = {
  porta: parseInt(process.env.PORT || '3000', 10),

  // Banco transacional (fonte da verdade)
  mysql: {
    host: process.env.MYSQL_HOST || 'localhost',
    port: parseInt(process.env.MYSQL_PORT || '3306', 10),
    user: process.env.MYSQL_USER || 'loja',
    password: process.env.MYSQL_PASSWORD || 'loja123',
    database: process.env.MYSQL_DATABASE || 'loja',
  },

  // Vitrine / catalogo de leitura
  mongo: {
    url: process.env.MONGO_URL || 'mongodb://localhost:27017',
    database: process.env.MONGO_DATABASE || 'loja',
  },

  // Sessoes e carrinho (dados volateis, alta rotatividade)
  redis: {
    url: process.env.REDIS_URL || 'redis://localhost:6379',
    ttlSessao: parseInt(process.env.REDIS_TTL_SESSAO || '1800', 10), // 30 min
  },

  // Grafo de recomendacoes
  neo4j: {
    url: process.env.NEO4J_URL || 'bolt://localhost:7687',
    user: process.env.NEO4J_USER || 'neo4j',
    password: process.env.NEO4J_PASSWORD || 'neo4j12345',
  },
};
