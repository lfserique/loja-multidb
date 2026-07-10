// -----------------------------------------------------------------------------
// CARRINHO (Redis)
// Guardado como um HASH  carrinho:<userId> = { produtoId: quantidade }.
// Operacoes O(1), sem tocar no banco transacional. Os dados de exibicao
// (nome/preco) vem da vitrine (MongoDB) na hora de montar a resposta.
// -----------------------------------------------------------------------------
'use strict';

const express = require('express');
const { getClient } = require('../db/redis');
const { getDb } = require('../db/mongo');
const { exigirLogin } = require('../middleware/sessao');
const { registrar } = require('../debug/registrador');

const router = express.Router();

function chave(userId) {
  return `carrinho:${userId}`;
}

// Monta a visao do carrinho: junta as quantidades (Redis) com os dados de
// exibicao dos produtos (MongoDB). Se um array `debug` for passado, registra
// os comandos/resultados de cada operacao nele.
async function montarCarrinho(userId, debug) {
  const bruto = await getClient().hGetAll(chave(userId)); // { "3": "2", "7": "1" }
  if (debug) {
    registrar(debug, 'redis', 'ler itens do carrinho', `HGETALL ${chave(userId)}`, null, bruto);
  }
  const ids = Object.keys(bruto).map(Number);
  if (ids.length === 0) return { itens: [], total: 0 };

  const filtroMongo = { id: { $in: ids } };
  const produtos = await getDb()
    .collection('produtos')
    .find(filtroMongo, { projection: { _id: 0, id: 1, nome: 1, preco: 1 } })
    .toArray();
  if (debug) {
    registrar(
      debug, 'mongo', 'buscar nome/preco dos itens do carrinho',
      `db.produtos.find(${JSON.stringify(filtroMongo)}, { nome: 1, preco: 1 })`,
      filtroMongo, produtos
    );
  }
  const porId = new Map(produtos.map((p) => [p.id, p]));

  let total = 0;
  const itens = ids.map((id) => {
    const p = porId.get(id) || { id, nome: `Produto ${id}`, preco: 0 };
    const quantidade = parseInt(bruto[String(id)], 10);
    const subtotal = Number((p.preco * quantidade).toFixed(2));
    total += subtotal;
    return { id, nome: p.nome, preco: p.preco, quantidade, subtotal };
  });

  return { itens, total: Number(total.toFixed(2)) };
}

// GET /api/carrinho
router.get('/carrinho', exigirLogin, async (req, res, next) => {
  try {
    const debug = [];
    const carrinho = await montarCarrinho(req.sessao.id, debug);
    res.locals.trace = ['redis', 'mongo'];
    res.json({ ...carrinho, _debug: debug });
  } catch (err) {
    next(err);
  }
});

// POST /api/carrinho  { produtoId, quantidade }
// quantidade > 0 soma ao item; quantidade < 0 subtrai; ao chegar a zero (ou menos), remove o item.
router.post('/carrinho', exigirLogin, async (req, res, next) => {
  try {
    const produtoId = parseInt(req.body.produtoId, 10);
    const delta = parseInt(req.body.quantidade, 10);
    if (!produtoId || Number.isNaN(delta)) {
      return res.status(400).json({ erro: 'Informe produtoId e quantidade.' });
    }
    const debug = [];
    const redis = getClient();
    const chaveCarrinho = chave(req.sessao.id);
    if (delta > 0) {
      const novaQtd = await redis.hIncrBy(chaveCarrinho, String(produtoId), delta);
      registrar(
        debug, 'redis', 'incrementar quantidade do item',
        `HINCRBY ${chaveCarrinho} ${produtoId} ${delta}`, null, { novaQuantidade: novaQtd }
      );
    } else if (delta < 0) {
      const novaQtd = await redis.hIncrBy(chaveCarrinho, String(produtoId), delta);
      registrar(
        debug, 'redis', 'decrementar quantidade do item',
        `HINCRBY ${chaveCarrinho} ${produtoId} ${delta}`, null, { novaQuantidade: novaQtd }
      );
      if (novaQtd <= 0) {
        await redis.hDel(chaveCarrinho, String(produtoId));
        registrar(
          debug, 'redis', 'remover item (quantidade zerada)',
          `HDEL ${chaveCarrinho} ${produtoId}`, null, 'removido'
        );
      }
    } else {
      await redis.hDel(chaveCarrinho, String(produtoId));
      registrar(debug, 'redis', 'remover item', `HDEL ${chaveCarrinho} ${produtoId}`, null, 'removido');
    }
    const carrinho = await montarCarrinho(req.sessao.id, debug);
    res.locals.trace = ['redis', 'mongo'];
    res.json({ ...carrinho, _debug: debug });
  } catch (err) {
    next(err);
  }
});

// DELETE /api/carrinho -> esvazia
router.delete('/carrinho', exigirLogin, async (req, res, next) => {
  try {
    await getClient().del(chave(req.sessao.id));
    res.locals.trace = ['redis'];
    res.json({ itens: [], total: 0 });
  } catch (err) {
    next(err);
  }
});

module.exports = { router, montarCarrinho, chave };
