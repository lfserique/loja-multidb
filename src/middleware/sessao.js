// -----------------------------------------------------------------------------
// Middleware de sessao.
// Le o cookie "sid", busca a sessao no Redis e renova o TTL a cada requisicao
// (sliding expiration). Se nao houver sessao valida, responde 401.
// -----------------------------------------------------------------------------
'use strict';

const { getClient } = require('../db/redis');
const cfg = require('../config');

async function exigirLogin(req, res, next) {
  const token = req.cookies && req.cookies.sid;
  if (!token) {
    return res.status(401).json({ erro: 'Sessao ausente. Faca login.' });
  }
  try {
    const redis = getClient();
    const bruto = await redis.get(`sessao:${token}`);
    if (!bruto) {
      return res.status(401).json({ erro: 'Sessao expirada. Faca login novamente.' });
    }
    // Renova o TTL: enquanto o usuario navega, a sessao continua viva.
    await redis.expire(`sessao:${token}`, cfg.redis.ttlSessao);
    req.sessao = JSON.parse(bruto);
    req.tokenSessao = token;
    next();
  } catch (err) {
    next(err);
  }
}

module.exports = { exigirLogin };
