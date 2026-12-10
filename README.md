# Loja Inteligente Multibanco — Persistência com bancos NoSQL

**Prof. Dr. Luiz Fernando Sirotheau Serique Junior**

Massive Databases e NoSQL

Uma pequena loja virtual (com login) onde **quatro bancos convivem**, cada um fazendo aquilo que faz de melhor. O objetivo é evidenciar, na prática, como a combinação das ferramentas entrega **consistência transacional** no núcleo e **alta disponibilidade** nas bordas.

---

## Screenshots

| Login | Loja (vitrine + carrinho + recomendações) |
|---|---|
| ![Login](docs/screenshots/login.png) | ![Loja](docs/screenshots/loja.png) |

| Checkout confirmado | Página de Debug (trace de comandos nos bancos) |
|---|---|
| ![Checkout](docs/screenshots/checkout.png) | ![Debug](docs/screenshots/debug.png) |

---

## Quem faz o quê

| Banco | Papel na loja | Por que ele |
|------|----------------|-------------|
| **Redis** | Sessões de usuário e carrinho de compras | Dados voláteis e de alta rotatividade, respondidos em velocidade de memória. Sessão com TTL; carrinho como *hash* `carrinho:<userId>`. |
| **MongoDB** | Vitrine: busca e navegação do catálogo | Documentos ricos (descrição, categoria, tags, atributos) e índice de texto. Modelo de **leitura** flexível, isolado da carga transacional. |
| **MySQL** | Usuários, produtos, pedidos e itens | Núcleo **transacional ACID** (InnoDB). O checkout roda em uma transação com bloqueio de linha (`SELECT … FOR UPDATE`). Fonte da verdade. |
| **Neo4j** | Recomendações | Grafo `(:Usuario)-[:COMPROU]->(:Produto)`. Filtragem colaborativa via travessia ("quem comprou isto também comprou…"). |

### Sobre o Neo4j (a sugestão que você pediu)

O uso mais natural e didático do grafo aqui é um **motor de recomendação por filtragem colaborativa**. Depois de cada compra confirmada no MySQL, projetamos a relação `COMPROU` no grafo; a recomendação é uma consulta Cypher que parte do usuário, encontra quem comprou os mesmos produtos e sugere o que *esses* compraram e ele ainda não tem. É o clássico "quem comprou também comprou", que aparece na lateral da loja.

Isso encaixa perfeitamente no discurso de persistência poliglota: o Neo4j resolve com **uma travessia de grafo** um problema que no modelo relacional exigiria vários *self-joins* caros. E, como ele fica fora do caminho crítico da venda, serve também para demonstrar **degradação graciosa** (veja o roteiro).

Alternativas que também renderiam boa aula, se quiser variar em turmas futuras: navegação por categorias/similaridade de produtos, "frequentemente comprados juntos", ou detecção de fraude por padrões de relacionamento.

---

## Como rodar

### 1. Clonar o repositório

```bash
git clone https://github.com/lfserique/loja-multidb.git
cd loja-multidb
```

### 2. Subir com Docker Compose

Pré-requisito: [Docker](https://docs.docker.com/get-docker/) com Docker Compose (já incluso no Docker Desktop).

MySQL, MongoDB, Redis e Neo4j **já fazem parte da imagem**, junto com a aplicação. Um comando constrói a imagem e sobe um único container, com os dados já populados:

```bash
docker compose up --build
```

Depois abra **http://localhost:3000**. Nada mais a instalar. O primeiro build baixa os quatro bancos e leva alguns minutos; os seguintes usam o cache.

> Já rodava a versão anterior, com um container por banco? Remova os antigos uma vez com `docker compose down --remove-orphans`.

Para parar tudo: `docker compose down` (adicione `-v` para também apagar os dados persistidos).

#### Acessando os bancos

Os cinco processos são gerenciados pelo `supervisord` dentro do container:

```bash
docker compose exec app supervisorctl status          # situação de cada processo
docker compose exec app supervisorctl tail -f mysql   # log de um banco

docker compose exec app mysql -uloja -ploja123 loja
docker compose exec app mongosh loja
docker compose exec app redis-cli
docker compose exec app cypher-shell -u neo4j -p neo4j12345
```

**Neo4j Browser (grafo visual):** abra http://localhost:17474, troque a URL de conexão para `bolt://localhost:17687` e entre com `neo4j` / `neo4j12345`. Para ver o grafo inteiro:

```cypher
MATCH (u:Usuario)-[c:COMPROU]->(p:Produto) RETURN u, c, p
```

Para acessar os outros bancos a partir do host, descomente as portas em `docker-compose.yml`.

> Reunir tudo em uma imagem é uma escolha para facilitar a demonstração. Em produção, cada banco ficaria em seu próprio container, para escalar, atualizar e falhar de forma independente.

### Contas de teste

| E-mail | Senha |
|--------|-------|
| `ana@loja.dev` | `senha123` |
| `bruno@loja.dev` | `senha123` |
| `carla@loja.dev` | `senha123` |

---

## Roteiro sugerido para a aula

Cada ação acende, na faixa **"Trace de arquitetura"** no topo da tela, o(s) banco(s) que responderam — os alunos veem, em tempo real, qual peça entra em cena.

1. **Login** → acende **MySQL + Redis**. Fale: as credenciais são validadas no banco transacional (fonte da verdade dos usuários) e a sessão nasce no Redis, com TTL.
2. **Buscar "gamer" / "ssd"** → acende **MongoDB**. A vitrine é servida por documentos e índice de texto, sem tocar no banco transacional. Leituras da loja escalam sozinhas.
3. **Adicionar itens ao carrinho** → acende **Redis**. Operações O(1) num *hash*; o carrinho não gera carga no MySQL.
4. **Finalizar compra (caminho feliz)** → acende **MySQL + Redis + Neo4j**. Aqui está o coração: a baixa de estoque, o pedido e os itens acontecem **em uma única transação ACID**. Após o *commit*, o carrinho é esvaziado (Redis) e a compra é projetada no grafo (Neo4j). Mostre o **estoque baixando** nos cards (número vem do MySQL).
5. **Consistência sob pressão (rollback)** → adicione uma quantidade maior que o estoque de um item (ex.: 10× *Cadeira Ergonômica*, que tem 6) e finalize. O checkout retorna **409** e você mostra: *nada* foi cobrado, *nenhum* pedido foi criado e o estoque continua **intacto**. É o **tudo-ou-nada** do ACID (`ROLLBACK`), com `SELECT … FOR UPDATE` evitando corrida por estoque.
6. **Recomendações** → acende **Neo4j**. Mostre a seção "Recomendados para você" mudar conforme o histórico. Faça uma compra e veja a recomendação de outra conta se atualizar.

### Demonstrando **alta disponibilidade** (degradação graciosa)

Com Docker, derrube só o grafo no meio da aula:

```bash
docker compose exec app supervisorctl stop neo4j
```

(para religar: `docker compose exec app supervisorctl start neo4j`)

Agora finalize uma compra: **a venda continua confirmada** (o MySQL é a fonte da verdade). Apenas a seção de recomendações fica temporariamente vazia e o `trace` avisa "grafo indisponível; venda mantida". A mensagem central da aula: **o serviço essencial não cai porque um serviço acessório caiu** — responsabilidades isoladas em bancos diferentes tornam o sistema mais resiliente, sem abrir mão da consistência do núcleo.

---

## Os dois ganhos, lado a lado

- **Consistência transacional (MySQL/InnoDB):** o checkout é atômico. Bloqueio de linha (`FOR UPDATE`) impede duas compras concorrentes de vender o mesmo estoque; qualquer item sem saldo aborta a operação inteira com `ROLLBACK`. Preço cobrado é sempre o do cadastro mestre, não o da vitrine.
- **Alta disponibilidade / desempenho (Redis + MongoDB + Neo4j):** sessões, carrinho, vitrine e recomendações vivem fora do banco transacional. Leituras e escritas efêmeras não competem com as transações; e a projeção no grafo é *best effort* — se ele cair, a loja segue vendendo.

---

## Estrutura do projeto

```
loja-multidb/
├── docker-compose.yml        # sobe tudo com um comando
├── Dockerfile                # imagem única: aplicação + os 4 bancos
├── docker/                   # inicialização e configuração dos bancos na imagem
├── .env.example
├── src/
│   ├── server.js             # integra os 4 bancos + expõe o trace (header X-Datastores)
│   ├── config.js
│   ├── db/                    # conexões: mysql, mongo, redis, neo4j (com retry)
│   ├── middleware/sessao.js   # valida sessão no Redis
│   └── routes/
│       ├── auth.js            # login (MySQL) + sessão (Redis)
│       ├── produtos.js        # vitrine (MongoDB) + estoque (MySQL)
│       ├── carrinho.js        # carrinho (Redis)
│       ├── checkout.js        # transação ACID (MySQL) + projeção (Neo4j)
│       └── recomendacoes.js   # filtragem colaborativa (Neo4j)
├── seed/
│   ├── dados.js               # usuários, produtos e histórico de compras
│   ├── run.js                 # seed idempotente dos 4 bancos
│   └── mysql-schema.sql       # DDL de referência
└── public/                    # frontend (vitrine, carrinho, recomendações, trace)
```

O núcleo transacional (comandos de carrinho no Redis e a transação de checkout no MySQL) foi testado contra Redis 7 e MySQL 8 reais, incluindo o cenário de *rollback* por estoque insuficiente.
