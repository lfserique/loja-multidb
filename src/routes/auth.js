// -----------------------------------------------------------------------------
// AUTENTICACAO
// login  -> valida credenciais no MYSQL (fonte da verdade dos usuarios) e
//           cria a sessao no REDIS (token com TTL). Dois bancos, um fluxo.
// logout -> remove a sessao do Redis.
// sessao -> retorna o usuario logado (usado pelo front ao carregar).
// -----------------------------------------------------------------------------
'use strict';

const express = require('express');
const bcrypt = require('bcryptjs');
const crypto = require('crypto');
const { getPool } = require('../db/mysql');
const { getClient } = require('../db/redis');
const { exigirLogin } = require('../middleware/sessao');
const { registrar } = require('../debug/registrador');
const cfg = require('../config');

const router = express.Router();

// POST /api/login  { email, senha }
router.post('/login', async (req, res, next) => {
  const { email, senha } = req.body || {};
  if (!email || !senha) {
    return res.status(400).json({ erro: 'Informe email e senha.' });
  }
  const debug = [];
  try {
    // (1) MySQL: busca o usuario e confere a senha.
    const sql = 'SELECT id, nome, email, senha_hash FROM usuarios WHERE email = :email';
    const [linhas] = await getPool().execute(sql, { email });
    registrar(
      debug, 'mysql', 'buscar usuario por email', sql, { email },
      linhas.map((l) => ({ ...l, senha_hash: '***' }))
    );

    const usuario = linhas[0];
    const senhaOk = usuario && (await bcrypt.compare(senha, usuario.senha_hash));
    if (!senhaOk) {
      return res.status(401).json({ erro: 'Credenciais invalidas.', _debug: debug });
    }

    // (2) Redis: cria a sessao com TTL e devolve o token via cookie httpOnly.
    const token = crypto.randomUUID();
    const dados = { id: usuario.id, nome: usuario.nome, email: usuario.email };
    const chaveSessao = `sessao:${token}`;
    await getClient().set(chaveSessao, JSON.stringify(dados), {
      EX: cfg.redis.ttlSessao,
    });
    registrar(
      debug, 'redis', 'criar sessao com TTL',
      `SET ${chaveSessao} '<usuario-em-json>' EX ${cfg.redis.ttlSessao}`,
      { chave: chaveSessao, ttlSegundos: cfg.redis.ttlSessao }, 'OK'
    );

    res.cookie('sid', token, { httpOnly: true, sameSite: 'lax' });
    res.locals.trace = ['mysql', 'redis'];
    res.json({ usuario: dados, ttl: cfg.redis.ttlSessao, _debug: debug });
  } catch (err) {
    next(err);
  }
});

// POST /api/logout
router.post('/logout', exigirLogin, async (req, res, next) => {
  try {
    await getClient().del(`sessao:${req.tokenSessao}`);
    res.clearCookie('sid');
    res.locals.trace = ['redis'];
    res.json({ ok: true });
  } catch (err) {
    next(err);
  }
});

// GET /api/sessao  -> quem esta logado?
router.get('/sessao', exigirLogin, (req, res) => {
  res.locals.trace = ['redis'];
  res.json({ usuario: req.sessao });
});

module.exports = router;
