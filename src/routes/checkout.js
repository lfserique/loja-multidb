// -----------------------------------------------------------------------------
// CHECKOUT  ->  o coracao da CONSISTENCIA TRANSACIONAL.
//
// Tudo o que exige ACID acontece em UMA transacao no MySQL:
//   1. bloqueia a linha de cada produto (SELECT ... FOR UPDATE)
//   2. confere estoque; se faltar em QUALQUER item -> ROLLBACK (tudo ou nada)
//   3. baixa o estoque, cria o pedido e os itens
//   4. COMMIT
//
// Depois do COMMIT (e so depois):
//   - Redis: esvazia o carrinho do usuario
//   - Neo4j: projeta as relacoes (:Usuario)-[:COMPROU]->(:Produto)
//
// A projecao no Neo4j e "best effort": se o grafo estiver indisponivel, a
// compra continua valida (o MySQL ja confirmou). Isso e DEGRADACAO GRACIOSA
// -> perde-se temporariamente a recomendacao, nunca a venda. E o outro lado
// da moeda: ALTA DISPONIBILIDADE sem abrir mao da consistencia do nucleo.
// -----------------------------------------------------------------------------
'use strict';

const express = require('express');
const { getPool } = require('../db/mysql');
const { getClient } = require('../db/redis');
const { executar } = require('../db/neo4j');
const { montarCarrinho, chave } = require('./carrinho');
const { exigirLogin } = require('../middleware/sessao');
const { registrar } = require('../debug/registrador');

const router = express.Router();

// POST /api/checkout
router.post('/checkout', exigirLogin, async (req, res, next) => {
  const userId = req.sessao.id;
  const debug = [];

  // Carrinho vem do Redis (quantidades) + MongoDB (nomes p/ exibicao).
  const carrinho = await montarCarrinho(userId, debug);
  if (carrinho.itens.length === 0) {
    return res.status(400).json({ erro: 'Carrinho vazio.', _debug: debug });
  }

  const conn = await getPool().getConnection();
  let pedidoId;
  let totalConfirmado = 0;
  const itensConfirmados = [];

  try {
    await conn.beginTransaction();

    // (1) Cria o cabecalho do pedido (total ajustado ao final).
    const sqlPedido = "INSERT INTO pedidos (usuario_id, total, status) VALUES (:uid, 0, 'CONFIRMADO')";
    const [rPedido] = await conn.execute(sqlPedido, { uid: userId });
    pedidoId = rPedido.insertId;
    registrar(debug, 'mysql', 'criar cabecalho do pedido', sqlPedido, { uid: userId }, { pedidoId });

    // (2) Para cada item: bloqueia a linha, valida estoque, baixa e registra.
    for (const item of carrinho.itens) {
      // FOR UPDATE segura a linha ate o commit -> evita venda concorrente
      // do mesmo estoque (condicao de corrida).
      const sqlSelect = 'SELECT id, nome, preco, estoque FROM produtos WHERE id = :id FOR UPDATE';
      const [linhas] = await conn.execute(sqlSelect, { id: item.id });
      const prod = linhas[0];
      registrar(debug, 'mysql', `bloquear e ler produto #${item.id} (FOR UPDATE)`, sqlSelect, { id: item.id }, prod || null);

      if (!prod) {
        throw new ErroNegocio(`Produto ${item.id} nao existe no cadastro.`);
      }
      if (prod.estoque < item.quantidade) {
        // Qualquer item sem estoque aborta a compra INTEIRA.
        throw new ErroNegocio(
          `Estoque insuficiente para "${prod.nome}" (disponivel: ${prod.estoque}, pedido: ${item.quantidade}).`
        );
      }

      const sqlBaixa = 'UPDATE produtos SET estoque = estoque - :q WHERE id = :id';
      const [rBaixa] = await conn.execute(sqlBaixa, { q: item.quantidade, id: item.id });
      registrar(
        debug, 'mysql', `baixar estoque do produto #${item.id}`, sqlBaixa,
        { q: item.quantidade, id: item.id }, { linhasAfetadas: rBaixa.affectedRows }
      );

      const sqlItem = `INSERT INTO pedido_itens (pedido_id, produto_id, quantidade, preco_unitario)
         VALUES (:pid, :prod, :q, :preco)`;
      const paramsItem = { pid: pedidoId, prod: item.id, q: item.quantidade, preco: prod.preco };
      const [rItem] = await conn.execute(sqlItem, paramsItem);
      registrar(debug, 'mysql', `registrar item do pedido (produto #${item.id})`, sqlItem, paramsItem, {
        itemId: rItem.insertId,
      });

      const subtotal = Number((prod.preco * item.quantidade).toFixed(2));
      totalConfirmado += subtotal;
      itensConfirmados.push({ id: prod.id, nome: prod.nome, quantidade: item.quantidade });
    }

    totalConfirmado = Number(totalConfirmado.toFixed(2));
    const sqlTotal = 'UPDATE pedidos SET total = :t WHERE id = :id';
    await conn.execute(sqlTotal, { t: totalConfirmado, id: pedidoId });
    registrar(debug, 'mysql', 'atualizar total do pedido', sqlTotal, { t: totalConfirmado, id: pedidoId }, { ok: true });

    // (3) COMMIT: a venda so existe depois desta linha.
    await conn.commit();
    registrar(debug, 'mysql', 'COMMIT', 'COMMIT', null, { pedidoId, total: totalConfirmado });
  } catch (err) {
    await conn.rollback(); // tudo ou nada
    conn.release();
    if (err instanceof ErroNegocio) {
      registrar(debug, 'mysql', 'ROLLBACK (estoque insuficiente)', 'ROLLBACK', null, { motivo: err.message });
      res.locals.trace = ['mysql'];
      return res.status(409).json({ erro: err.message, rollback: true, _debug: debug });
    }
    return next(err);
  }
  conn.release();

  // --- A partir daqui a compra JA esta confirmada no MySQL ---

  const trace = ['mysql'];

  // (4) Redis: esvazia o carrinho.
  try {
    const chaveCarrinho = chave(userId);
    await getClient().del(chaveCarrinho);
    registrar(debug, 'redis', 'esvaziar carrinho', `DEL ${chaveCarrinho}`, null, 'OK');
    trace.push('redis');
  } catch (e) {
    console.warn('  [aviso] falha ao limpar carrinho no Redis:', e.message);
    registrar(debug, 'redis', 'esvaziar carrinho', `DEL ${chave(userId)}`, null, { erro: e.message });
  }

  // (5) Neo4j: projeta a compra no grafo de recomendacoes (best effort).
  const cypherProjecao = `MERGE (u:Usuario {id: $uid})
       WITH u
       UNWIND $itens AS item
       MERGE (p:Produto {id: item.id})
         ON CREATE SET p.nome = item.nome
       MERGE (u)-[c:COMPROU]->(p)
       ON CREATE SET c.qtd = item.quantidade, c.em = datetime()
       ON MATCH  SET c.qtd = coalesce(c.qtd,0) + item.quantidade`;
  let recomendacaoAtualizada = false;
  try {
    await executar(cypherProjecao, { uid: userId, itens: itensConfirmados }, 'WRITE');
    recomendacaoAtualizada = true;
    trace.push('neo4j');
    registrar(
      debug, 'neo4j', 'projetar compra no grafo (:Usuario)-[:COMPROU]->(:Produto)',
      cypherProjecao.trim(), { uid: userId, itens: itensConfirmados }, { ok: true }
    );
  } catch (e) {
    // Grafo fora do ar nao derruba a venda: degradacao graciosa.
    console.warn('  [aviso] Neo4j indisponivel; compra confirmada sem projetar recomendacao:', e.message);
    registrar(
      debug, 'neo4j', 'projetar compra no grafo (falhou - best effort)',
      cypherProjecao.trim(), { uid: userId, itens: itensConfirmados },
      { erro: e.message, aviso: 'grafo indisponivel; venda mantida' }
    );
  }

  res.locals.trace = trace;
  res.json({
    ok: true,
    pedidoId,
    total: totalConfirmado,
    itens: itensConfirmados,
    recomendacaoAtualizada,
    _debug: debug,
  });
});

// Erro de regra de negocio (estoque/produto) -> distingue de erro tecnico.
class ErroNegocio extends Error {}

module.exports = router;
