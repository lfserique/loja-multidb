// -----------------------------------------------------------------------------
// MySQL -> banco TRANSACIONAL (fonte da verdade).
// Guarda usuarios, produtos (mestre), pedidos e itens de pedido.
// Usa InnoDB para garantir ACID: o checkout roda dentro de uma transacao
// com bloqueio de linha (SELECT ... FOR UPDATE).
// -----------------------------------------------------------------------------
'use strict';

const mysql = require('mysql2/promise');
const cfg = require('../config');

let pool;

async function conectar() {
  // Tenta conectar algumas vezes: sob docker-compose o MySQL pode demorar
  // alguns segundos a mais que a aplicacao para ficar pronto.
  const maxTentativas = 30;
  for (let tentativa = 1; tentativa <= maxTentativas; tentativa++) {
    try {
      pool = mysql.createPool({
        host: cfg.mysql.host,
        port: cfg.mysql.port,
        user: cfg.mysql.user,
        password: cfg.mysql.password,
        database: cfg.mysql.database,
        waitForConnections: true,
        connectionLimit: 10,
        namedPlaceholders: true,
        decimalNumbers: true,
      });
      const conn = await pool.getConnection();
      await conn.ping();
      conn.release();
      console.log('  [MySQL]   conectado em %s:%d', cfg.mysql.host, cfg.mysql.port);
      return pool;
    } catch (err) {
      if (tentativa === maxTentativas) throw err;
      process.stdout.write('.');
      await new Promise((r) => setTimeout(r, 2000));
    }
  }
}

function getPool() {
  if (!pool) throw new Error('Pool MySQL nao inicializado. Chame conectar() antes.');
  return pool;
}

module.exports = { conectar, getPool };
