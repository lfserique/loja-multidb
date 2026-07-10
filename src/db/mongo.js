// -----------------------------------------------------------------------------
// MongoDB -> VITRINE (modelo de leitura otimizado).
// Guarda os produtos como documentos ricos (descricao, categoria, tags,
// atributos flexiveis) para alimentar a busca e a navegacao da loja.
// E um modelo de leitura desnormalizado: o preco tambem aparece aqui, mas a
// fonte da verdade para cobranca continua sendo o MySQL.
// -----------------------------------------------------------------------------
'use strict';

const { MongoClient } = require('mongodb');
const cfg = require('../config');

let db;

async function conectar() {
  const maxTentativas = 30;
  for (let tentativa = 1; tentativa <= maxTentativas; tentativa++) {
    try {
      const client = new MongoClient(cfg.mongo.url, { serverSelectionTimeoutMS: 3000 });
      await client.connect();
      db = client.db(cfg.mongo.database);
      await db.command({ ping: 1 });
      console.log('  [MongoDB] conectado em %s', cfg.mongo.url);
      return db;
    } catch (err) {
      if (tentativa === maxTentativas) throw err;
      process.stdout.write('.');
      await new Promise((r) => setTimeout(r, 2000));
    }
  }
}

function getDb() {
  if (!db) throw new Error('MongoDB nao inicializado. Chame conectar() antes.');
  return db;
}

module.exports = { conectar, getDb };
