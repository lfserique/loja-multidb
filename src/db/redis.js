// -----------------------------------------------------------------------------
// Redis -> SESSOES e CARRINHO (dados volateis, alta rotatividade).
//   - sessao:<token>   -> string JSON com dados do usuario logado (com TTL)
//   - carrinho:<userId> -> hash { produtoId: quantidade }
// Tira do banco transacional toda a carga de leitura/escrita efemera,
// respondendo em velocidade de memoria.
// -----------------------------------------------------------------------------
'use strict';

const { createClient } = require('redis');
const cfg = require('../config');

let client;

async function conectar() {
  const maxTentativas = 30;
  for (let tentativa = 1; tentativa <= maxTentativas; tentativa++) {
    try {
      client = createClient({ url: cfg.redis.url });
      client.on('error', (e) => console.error('  [Redis] erro:', e.message));
      await client.connect();
      await client.ping();
      console.log('  [Redis]   conectado em %s', cfg.redis.url);
      return client;
    } catch (err) {
      if (tentativa === maxTentativas) throw err;
      process.stdout.write('.');
      await new Promise((r) => setTimeout(r, 2000));
    }
  }
}

function getClient() {
  if (!client) throw new Error('Redis nao inicializado. Chame conectar() antes.');
  return client;
}

module.exports = { conectar, getClient };
