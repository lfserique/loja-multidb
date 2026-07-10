// -----------------------------------------------------------------------------
// Seed idempotente dos quatro bancos.
//   - Roda automaticamente no start do servidor (rodarSeeds), usando as
//     conexoes ja abertas.
//   - Tambem roda de forma independente:  npm run seed
// Tudo usa upsert/MERGE/IF NOT EXISTS -> seguro reexecutar quantas vezes quiser.
// -----------------------------------------------------------------------------
'use strict';

const bcrypt = require('bcryptjs');
const { usuarios, produtos, historicoCompras, SENHA_PADRAO } = require('./dados');

const mysqlDb = require('../src/db/mysql');
const mongoDb = require('../src/db/mongo');
const neo4jDb = require('../src/db/neo4j');

// ---------- MySQL: schema + usuarios + produtos (mestre) ----------
async function seedMysql() {
  const pool = mysqlDb.getPool();

  const ddl = [
    `CREATE TABLE IF NOT EXISTS usuarios (
       id INT PRIMARY KEY,
       nome VARCHAR(120) NOT NULL,
       email VARCHAR(160) NOT NULL UNIQUE,
       senha_hash VARCHAR(255) NOT NULL,
       criado_em TIMESTAMP DEFAULT CURRENT_TIMESTAMP
     ) ENGINE=InnoDB`,
    `CREATE TABLE IF NOT EXISTS produtos (
       id INT PRIMARY KEY,
       sku VARCHAR(40) NOT NULL UNIQUE,
       nome VARCHAR(180) NOT NULL,
       preco DECIMAL(10,2) NOT NULL,
       estoque INT NOT NULL DEFAULT 0,
       ativo BOOLEAN DEFAULT TRUE
     ) ENGINE=InnoDB`,
    `CREATE TABLE IF NOT EXISTS pedidos (
       id INT AUTO_INCREMENT PRIMARY KEY,
       usuario_id INT NOT NULL,
       total DECIMAL(10,2) NOT NULL,
       status VARCHAR(20) NOT NULL DEFAULT 'CONFIRMADO',
       criado_em TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
       FOREIGN KEY (usuario_id) REFERENCES usuarios(id)
     ) ENGINE=InnoDB`,
    `CREATE TABLE IF NOT EXISTS pedido_itens (
       id INT AUTO_INCREMENT PRIMARY KEY,
       pedido_id INT NOT NULL,
       produto_id INT NOT NULL,
       quantidade INT NOT NULL,
       preco_unitario DECIMAL(10,2) NOT NULL,
       FOREIGN KEY (pedido_id) REFERENCES pedidos(id),
       FOREIGN KEY (produto_id) REFERENCES produtos(id)
     ) ENGINE=InnoDB`,
  ];
  for (const sql of ddl) await pool.query(sql);

  const hash = await bcrypt.hash(SENHA_PADRAO, 10);
  for (const u of usuarios) {
    await pool.execute(
      `INSERT INTO usuarios (id, nome, email, senha_hash) VALUES (:id, :nome, :email, :hash)
       ON DUPLICATE KEY UPDATE nome=VALUES(nome), email=VALUES(email), senha_hash=VALUES(senha_hash)`,
      { id: u.id, nome: u.nome, email: u.email, hash }
    );
  }

  for (const p of produtos) {
    // Nao sobrescreve o estoque em reexecucoes (para nao "recarregar" vendas
    // durante a demonstracao); apenas mantem nome/preco/sku atualizados.
    await pool.execute(
      `INSERT INTO produtos (id, sku, nome, preco, estoque, ativo)
       VALUES (:id, :sku, :nome, :preco, :estoque, TRUE)
       ON DUPLICATE KEY UPDATE sku=VALUES(sku), nome=VALUES(nome), preco=VALUES(preco)`,
      { id: p.id, sku: p.sku, nome: p.nome, preco: p.preco, estoque: p.estoque }
    );
  }
  console.log('  [MySQL]   %d usuarios, %d produtos', usuarios.length, produtos.length);
}

// ---------- MongoDB: vitrine (documentos ricos) + indice de texto ----------
async function seedMongo() {
  const db = mongoDb.getDb();
  const col = db.collection('produtos');

  for (const p of produtos) {
    const doc = {
      id: p.id,
      sku: p.sku,
      nome: p.nome,
      preco: p.preco,
      categoria: p.categoria,
      emoji: p.emoji,
      descricao: p.descricao,
      tags: p.tags,
      ativo: true,
    };
    await col.updateOne({ id: p.id }, { $set: doc }, { upsert: true });
  }

  // Indice de texto para a busca da vitrine (idempotente).
  await col.createIndex(
    { nome: 'text', descricao: 'text', tags: 'text' },
    { name: 'busca_texto', default_language: 'portuguese' }
  );
  console.log('  [MongoDB] %d produtos na vitrine + indice de texto', produtos.length);
}

// ---------- Neo4j: grafo de recomendacoes ----------
async function seedNeo4j() {
  // Garante restricoes de unicidade (idempotente).
  await neo4jDb.executar(
    'CREATE CONSTRAINT usuario_id IF NOT EXISTS FOR (u:Usuario) REQUIRE u.id IS UNIQUE',
    {}, 'WRITE'
  );
  await neo4jDb.executar(
    'CREATE CONSTRAINT produto_id IF NOT EXISTS FOR (p:Produto) REQUIRE p.id IS UNIQUE',
    {}, 'WRITE'
  );

  const nomePorId = new Map(produtos.map((p) => [p.id, p.nome]));

  for (const [usuarioId, produtoIds] of historicoCompras) {
    const itens = produtoIds.map((pid) => ({ id: pid, nome: nomePorId.get(pid) || `Produto ${pid}` }));
    await neo4jDb.executar(
      `MERGE (u:Usuario {id: $uid})
       WITH u
       UNWIND $itens AS item
       MERGE (p:Produto {id: item.id}) ON CREATE SET p.nome = item.nome
       MERGE (u)-[:COMPROU]->(p)`,
      { uid: usuarioId, itens },
      'WRITE'
    );
  }
  console.log('  [Neo4j]   %d historicos de compra projetados', historicoCompras.length);
}

// Chamado pelo servidor (conexoes ja abertas).
async function rodarSeeds() {
  await seedMysql();
  await seedMongo();
  await seedNeo4j();
}

// Execucao independente:  npm run seed
async function standalone() {
  console.log('Conectando aos bancos para seed...');
  await mysqlDb.conectar();
  await mongoDb.conectar();
  await neo4jDb.conectar();
  console.log('Populando dados...');
  await rodarSeeds();
  console.log('\nSeed concluido.');
  process.exit(0);
}

if (require.main === module) {
  standalone().catch((err) => {
    console.error('Falha no seed:', err.message);
    process.exit(1);
  });
}

module.exports = { rodarSeeds };
