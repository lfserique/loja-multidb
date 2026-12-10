// -----------------------------------------------------------------------------
// RECOMENDACOES (Neo4j)
// Filtragem colaborativa via travessia de grafo: "quem comprou os mesmos
// produtos que voce tambem comprou...". Se o usuario ainda nao tem historico,
// cai num fallback de "mais populares".
//
// Servido totalmente pelo grafo, sem tocar no banco transacional -> se o
// Neo4j estiver fora do ar, a loja continua vendendo (a secao apenas fica
// vazia). Disponibilidade por isolamento de responsabilidades.
// -----------------------------------------------------------------------------
'use strict';

const express = require('express');
const { executar, disponivel } = require('../db/neo4j');
const { exigirLogin } = require('../middleware/sessao');
const { registrar } = require('../debug/registrador');

const router = express.Router();

// "Quem comprou tambem comprou" para o usuario logado.
const CYPHER_COLABORATIVO = `
MATCH (eu:Usuario {id: $uid})-[:COMPROU]->(:Produto)<-[:COMPROU]-(outro:Usuario)
MATCH (outro)-[:COMPROU]->(rec:Produto)
WHERE NOT (eu)-[:COMPROU]->(rec)
RETURN rec.id AS id, rec.nome AS nome, count(DISTINCT outro) AS score
ORDER BY score DESC, rec.nome ASC
LIMIT 6
`;

// Fallback: produtos mais comprados no geral (para usuario sem historico).
const CYPHER_POPULARES = `
MATCH (:Usuario)-[c:COMPROU]->(rec:Produto)
RETURN rec.id AS id, rec.nome AS nome, count(c) AS score
ORDER BY score DESC, rec.nome ASC
LIMIT 6
`;

// Converte os Records do driver Neo4j (com Integer para "score") em objetos planos.
function mapear(registros) {
  return registros.map((r) => ({
    id: r.get('id'),
    nome: r.get('nome'),
    score: r.get('score').toNumber ? r.get('score').toNumber() : Number(r.get('score')),
  }));
}

// GET /api/recomendacoes/status -> { disponivel: true|false }
// Consultada pelo front a cada poucos segundos para tirar e recolocar as
// recomendacoes sem refresh. Nao passa por exigirLogin de proposito: a
// verificacao automatica nao deve renovar o TTL da sessao no Redis.
router.get('/recomendacoes/status', async (req, res) => {
  res.json({ disponivel: await disponivel() });
});

// GET /api/recomendacoes
router.get('/recomendacoes', exigirLogin, async (req, res, next) => {
  const debug = [];
  try {
    let registros = await executar(CYPHER_COLABORATIVO, { uid: req.sessao.id });
    let origem = 'colaborativa';
    let itens = mapear(registros);
    registrar(
      debug, 'neo4j', 'recomendacao colaborativa (quem comprou tambem comprou)',
      CYPHER_COLABORATIVO.trim(), { uid: req.sessao.id }, itens
    );

    if (itens.length === 0) {
      registros = await executar(CYPHER_POPULARES, {});
      itens = mapear(registros);
      origem = 'populares';
      registrar(debug, 'neo4j', 'fallback: produtos mais populares', CYPHER_POPULARES.trim(), {}, itens);
    }

    res.locals.trace = ['neo4j'];
    res.json({ origem, itens, _debug: debug });
  } catch (err) {
    // Grafo indisponivel: retorna vazio em vez de derrubar a pagina.
    console.warn('  [aviso] recomendacoes indisponiveis:', err.message);
    registrar(
      debug, 'neo4j', 'erro ao consultar recomendacoes',
      CYPHER_COLABORATIVO.trim(), { uid: req.sessao.id }, { erro: err.message }
    );
    res.locals.trace = []; // nenhum banco respondeu
    res.json({ origem: 'indisponivel', itens: [], _debug: debug });
  }
});

module.exports = router;
