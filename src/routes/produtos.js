// -----------------------------------------------------------------------------
// VITRINE (MongoDB)
// Busca e navegacao do catalogo. Le documentos ricos do MongoDB.
// A carga de leitura da loja fica isolada aqui, sem tocar no banco
// transacional -> leituras e escritas escalam de forma independente.
// -----------------------------------------------------------------------------
'use strict';

const express = require('express');
const { getDb } = require('../db/mongo');
const { getPool } = require('../db/mysql');
const { exigirLogin } = require('../middleware/sessao');
const { registrar } = require('../debug/registrador');

const router = express.Router();

// GET /api/estoque -> mapa { produtoId: estoque } lido do MYSQL.
// A vitrine (nome/preco/descricao) vem do MongoDB, mas o estoque REAL e a
// fonte da verdade transacional -> vem do MySQL. O front sobrepoe esse dado
// nos cards para os alunos verem o estoque baixar apos a compra (e ficar
// intacto quando um checkout sofre rollback).
router.get('/estoque', exigirLogin, async (req, res, next) => {
  try {
    const debug = [];
    const sql = 'SELECT id, estoque FROM produtos';
    const [linhas] = await getPool().query(sql);
    registrar(debug, 'mysql', 'ler estoque de todos os produtos', sql, null, linhas);

    const mapa = {};
    for (const l of linhas) mapa[l.id] = l.estoque;
    res.locals.trace = ['mysql'];
    res.json({ estoque: mapa, _debug: debug });
  } catch (err) {
    next(err);
  }
});

// GET /api/produtos?q=texto&categoria=...
router.get('/produtos', exigirLogin, async (req, res, next) => {
  try {
    const { q, categoria } = req.query;
    const filtro = { ativo: true };

    if (q && q.trim()) {
      // Usa o indice de texto (nome/descricao/tags) criado no seed.
      filtro.$text = { $search: q.trim() };
    }
    if (categoria && categoria.trim()) {
      filtro.categoria = categoria.trim();
    }

    const debug = [];
    const produtos = await getDb()
      .collection('produtos')
      .find(filtro, { projection: { _id: 0 } })
      .limit(60)
      .toArray();
    registrar(
      debug, 'mongo', 'buscar produtos na vitrine',
      `db.produtos.find(${JSON.stringify(filtro)}).limit(60)`, filtro, produtos
    );

    res.locals.trace = ['mongo'];
    res.json({ total: produtos.length, produtos, _debug: debug });
  } catch (err) {
    next(err);
  }
});

// GET /api/categorias  -> lista distinta para o filtro
router.get('/categorias', exigirLogin, async (req, res, next) => {
  try {
    const debug = [];
    const filtro = { ativo: true };
    const cats = await getDb().collection('produtos').distinct('categoria', filtro);
    registrar(
      debug, 'mongo', 'listar categorias distintas',
      `db.produtos.distinct('categoria', ${JSON.stringify(filtro)})`, filtro, cats
    );

    res.locals.trace = ['mongo'];
    res.json({ categorias: cats.sort(), _debug: debug });
  } catch (err) {
    next(err);
  }
});

module.exports = router;
