// -----------------------------------------------------------------------------
// Neo4j -> GRAFO DE RECOMENDACOES.
// Modelo: (:Usuario {id})-[:COMPROU]->(:Produto {id, nome})
// Depois de cada compra confirmada no MySQL, projetamos a relacao aqui.
// A recomendacao usa filtragem colaborativa ("quem comprou isto tambem
// comprou..."), percorrendo o grafo com Cypher.
// -----------------------------------------------------------------------------
'use strict';

const neo4j = require('neo4j-driver');
const cfg = require('../config');

let driver;

async function conectar() {
  const maxTentativas = 30;
  for (let tentativa = 1; tentativa <= maxTentativas; tentativa++) {
    try {
      driver = neo4j.driver(
        cfg.neo4j.url,
        neo4j.auth.basic(cfg.neo4j.user, cfg.neo4j.password),
        { connectionTimeout: 3000 }
      );
      await driver.verifyConnectivity();
      console.log('  [Neo4j]   conectado em %s', cfg.neo4j.url);
      return driver;
    } catch (err) {
      if (tentativa === maxTentativas) throw err;
      process.stdout.write('.');
      await new Promise((r) => setTimeout(r, 2000));
    }
  }
}

function getDriver() {
  if (!driver) throw new Error('Neo4j nao inicializado. Chame conectar() antes.');
  return driver;
}

// Executa uma query em uma sessao descartavel e ja fecha a sessao.
async function executar(cypher, params = {}, modo = 'READ') {
  const session = driver.session({
    defaultAccessMode: modo === 'WRITE' ? neo4j.session.WRITE : neo4j.session.READ,
  });
  try {
    const res = await session.run(cypher, params);
    return res.records;
  } finally {
    await session.close();
  }
}

// O grafo responde agora? Desiste apos "limiteMs" para nunca prender quem pergunta.
async function disponivel(limiteMs = 1500) {
  let timer;
  const limite = new Promise((resolve) => {
    timer = setTimeout(() => resolve(false), limiteMs);
  });
  const consulta = executar('RETURN 1').then(() => true, () => false);
  try {
    return await Promise.race([consulta, limite]);
  } finally {
    clearTimeout(timer);
  }
}

module.exports = { conectar, getDriver, executar, disponivel, neo4j };
