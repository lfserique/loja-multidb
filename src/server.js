// =============================================================================
//  LOJA INTELIGENTE MULTIBANCO  -  Demonstracao de persistencia poliglota
//  Prof. Dr. Luiz Fernando Sirotheau Serique Junior
//
//  Redis   -> sessoes e carrinho          (volatil, alta rotatividade)
//  MongoDB -> vitrine / busca de produtos  (modelo de leitura flexivel)
//  MySQL   -> usuarios, produtos, pedidos  (nucleo transacional ACID)
//  Neo4j   -> recomendacoes                (grafo de relacionamentos)
// =============================================================================
'use strict';

const path = require('path');
const express = require('express');
const cookieParser = require('cookie-parser');

const mysqlDb = require('./db/mysql');
const mongoDb = require('./db/mongo');
const redisDb = require('./db/redis');
const neo4jDb = require('./db/neo4j');
const { rodarSeeds } = require('../seed/run');
const cfg = require('./config');

const authRoutes = require('./routes/auth');
const produtosRoutes = require('./routes/produtos');
const { router: carrinhoRoutes } = require('./routes/carrinho');
const checkoutRoutes = require('./routes/checkout');
const recomendacoesRoutes = require('./routes/recomendacoes');

async function principal() {
  console.log('\nConectando aos bancos de dados...');
  await mysqlDb.conectar();
  await mongoDb.conectar();
  await redisDb.conectar();
  await neo4jDb.conectar();

  // Popula os bancos (idempotente) se SEED_ON_START != 'false'.
  if (process.env.SEED_ON_START !== 'false') {
    console.log('\nPopulando dados de demonstracao...');
    await rodarSeeds();
  }

  const app = express();
  app.use(express.json());
  app.use(cookieParser());

  // ---------------------------------------------------------------------------
  // Trace de arquitetura: cada resposta carrega, no header X-Datastores, quais
  // bancos foram usados na requisicao. O frontend acende os badges correspondentes.
  // ---------------------------------------------------------------------------
  app.use((req, res, next) => {
    res.on('trace-ready', () => {});
    const enviarJson = res.json.bind(res);
    res.json = (corpo) => {
      if (res.locals.trace) {
        res.setHeader('X-Datastores', res.locals.trace.join(','));
      }
      return enviarJson(corpo);
    };
    next();
  });

  // Rotas da API
  app.use('/api', authRoutes);
  app.use('/api', produtosRoutes);
  app.use('/api', carrinhoRoutes);
  app.use('/api', checkoutRoutes);
  app.use('/api', recomendacoesRoutes);

  // Frontend estatico
  app.use(express.static(path.join(__dirname, '..', 'public')));

  // Tratador de erros
  app.use((err, req, res, next) => {
    console.error('  [erro]', err.message);
    res.status(500).json({ erro: 'Erro interno.', detalhe: err.message });
  });

  app.listen(cfg.porta, () => {
    console.log('\n============================================================');
    console.log('  Loja Inteligente Multibanco no ar:  http://localhost:%d', cfg.porta);
    console.log('  Usuarios de teste (senha = senha123):');
    console.log('    ana@loja.dev  |  bruno@loja.dev  |  carla@loja.dev');
    console.log('============================================================\n');
  });
}

principal().catch((err) => {
  console.error('\nFalha ao iniciar a aplicacao:', err.message);
  process.exit(1);
});
