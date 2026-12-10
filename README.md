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

Isso encaixa perfeitamente no discurso de persistência poliglota: o Neo4j resolve com **uma travessia de grafo** um problema que no modelo relacional exigiria vários *self-joins* caros. E, como ele fica fora do caminho crítico da venda, serve também para demonstrar **degradação graciosa** (veja a [Atividade 6](#atividade-6--derrubar-o-grafo-com-a-loja-no-ar)).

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

## Roteiro de atividades

Sete atividades, nesta ordem, para ver cada banco fazendo o seu papel. As atividades 1 a 5 tratam do uso normal e da **consistência**; a 6, da **disponibilidade**; a 7 fecha a comparação.

**Antes de começar**

1. Comece com os dados originais, para que os números batam com os do roteiro. **Atenção:** isto apaga pedidos e carrinhos anteriores.

   ```bash
   docker compose down -v
   docker compose up --build -d --wait
   ```

2. Abra http://localhost:3000 e deixe um terminal na pasta do projeto ao lado do navegador.
3. Conheça os dois instrumentos de observação:
   - **Trace de arquitetura** (faixa no topo): acende os bancos usados na *última* chamada. Algumas ações disparam várias chamadas seguidas, e só a última permanece acesa.
   - **Botão Debug** (em cada seção): abre uma aba com os comandos enviados a cada banco e os resultados.

### Atividade 1 — Entrar na loja (MySQL + Redis)

1. Entre com `ana@loja.dev` / `senha123`.
2. No terminal, veja a sessão que acabou de ser criada:

   ```bash
   docker compose exec app redis-cli --scan --pattern "sessao:*"
   ```

3. Copie a chave exibida e consulte quantos segundos ela ainda tem de vida:

   ```bash
   docker compose exec app redis-cli ttl "sessao:COLE-AQUI"
   ```

**Observe:** o tempo de vida é de no máximo 1800 segundos (30 minutos) e recomeça a cada ação na loja.

**Por quê:** a senha é conferida no MySQL, fonte da verdade dos usuários. A sessão é temporária e lida a todo momento, por isso vive no Redis, que a apaga sozinho quando expira.

### Atividade 2 — Buscar produtos (MongoDB)

1. Digite `gamer` na busca e, depois, `ssd`.
2. Clique em **Debug** na seção Vitrine e localize a ação "buscar/carregar produtos".

**Observe:** o trace acende só o **MongoDB**, e o comando usa `$text`, o índice de texto sobre nome, descrição e tags.

**Por quê:** navegar no catálogo é a operação mais frequente de uma loja. Atendida por outro banco, ela não disputa recursos com as vendas.

### Atividade 3 — Comprar (transação no MySQL)

1. Anote o estoque do **SSD NVMe 1TB** (25) e os produtos em **Recomendados para você**.
2. Adicione o SSD ao carrinho. Veja como ele está guardado no Redis (o carrinho da Ana é o de número 1):

   ```bash
   docker compose exec app redis-cli hgetall carrinho:1
   ```

3. Clique em **Finalizar compra** e, em seguida, em **Debug do checkout**.

**Observe:**
- O estoque do SSD caiu para 24.
- No Debug, a sequência no MySQL vai de `INSERT INTO pedidos` até `COMMIT`. Só **depois** do `COMMIT` aparecem o `DEL` do carrinho (Redis) e o `MERGE` da compra (Neo4j).

**Por quê:** baixar o estoque e registrar o pedido precisam acontecer juntos, ou não acontecer. É o que a transação ACID garante.

### Atividade 4 — Ver as recomendações mudarem (Neo4j)

1. Compare as recomendações da Ana com as que você anotou: entraram produtos como **Memória RAM** e **Monitor**.
2. Saia e entre com `bruno@loja.dev` / `senha123`. O **SSD** aparece entre as recomendações dele.
3. Veja o grafo no Neo4j Browser (http://localhost:17474, conexão `bolt://localhost:17687`, acesso `neo4j` / `neo4j12345`):

   ```cypher
   MATCH (u:Usuario)-[c:COMPROU]->(p:Produto) RETURN u, c, p
   ```

**Observe:** Ana e Bruno compraram o mesmo teclado. Pelo grafo, siga o caminho Bruno → teclado → Ana → SSD.

**Por quê:** "quem comprou isto também comprou" é uma travessia de relacionamentos, direta no grafo e trabalhosa com vários *joins* no modelo relacional.

### Atividade 5 — Pôr a consistência à prova (MySQL)

**5.1 Estoque insuficiente: tudo ou nada**

1. Ainda como Bruno, adicione ao carrinho 1 **Teclado Mecânico** e 7 **Cadeiras Ergonômicas** (há só 6 em estoque).
2. Finalize a compra.

**Observe:** a compra é recusada e o estoque dos **dois** produtos continua igual, inclusive o do teclado, que tinha saldo. No Debug do checkout, o estoque do teclado chega a ser baixado, mas a falta de cadeiras leva ao `ROLLBACK`, que desfaz tudo.

**5.2 Duas compras disputando o mesmo produto**

1. Com o botão **−**, reduza o carrinho a 1 cadeira e retire o teclado.
2. No terminal, abra o MySQL:

   ```bash
   docker compose exec app mysql -uloja -ploja123 loja
   ```

3. Faça o papel de outro cliente que está comprando a cadeira neste instante:

   ```sql
   START TRANSACTION;
   SELECT nome, estoque FROM produtos WHERE id = 8 FOR UPDATE;
   ```

4. Na loja, finalize a compra. Ela fica em "Processando transacao...". Enquanto espera, faça uma busca na vitrine.
5. Em até 50 segundos (depois disso o MySQL desiste da espera), libere a linha no terminal e saia:

   ```sql
   ROLLBACK;
   exit
   ```

**Observe:** a compra ficou parada até a linha ser liberada e então foi concluída. A busca, atendida pelo MongoDB, respondeu o tempo todo.

**5.3 Preço alterado só na vitrine**

1. Mude o preço do mousepad no MongoDB para R$ 1,00:

   ```bash
   docker compose exec app mongosh loja --quiet --eval 'db.produtos.updateOne({id: 9}, {$set: {preco: 1}})'
   ```

2. Apague a busca para recarregar a vitrine, adicione 1 **Mousepad XL** e finalize.
3. Restaure o preço:

   ```bash
   docker compose exec app mongosh loja --quiet --eval 'db.produtos.updateOne({id: 9}, {$set: {preco: 89.9}})'
   ```

**Observe:** a vitrine e o carrinho mostraram R$ 1,00, mas o pedido foi confirmado por **R$ 89,90**.

**Por quê:** a vitrine é uma cópia para leitura. O valor cobrado vem sempre do cadastro mestre, no MySQL.

### Atividade 6 — Derrubar o grafo com a loja no ar

Esta atividade demonstra a **degradação graciosa**. Deixe a loja visível e **não recarregue a página** em nenhum momento.

1. Derrube o Neo4j:

   ```bash
   docker compose exec app supervisorctl stop neo4j
   ```

   **Observe:** em poucos segundos, as recomendações **saem sozinhas** da tela e o Neo4j fica apagado no trace.

2. Com o grafo fora do ar, compre 1 **Webcam Full HD**.

   **Observe:** o pedido é confirmado com o aviso "grafo indisponivel; venda mantida", e o estoque baixa normalmente.

3. Religue o Neo4j:

   ```bash
   docker compose exec app supervisorctl start neo4j
   ```

   **Observe:** depois de alguns segundos, tempo de o Neo4j iniciar, as recomendações **voltam sozinhas**.

4. Procure a compra da webcam no grafo (Bruno é o usuário 2):

   ```bash
   docker compose exec app cypher-shell -u neo4j -p neo4j12345 'MATCH (:Usuario {id: 2})-[:COMPROU]->(p:Produto) RETURN p.nome'
   ```

   **Observe:** a webcam **não** está lá. A venda existe no MySQL, mas não foi projetada no grafo.

**Por quê:** o serviço essencial não cai porque um serviço acessório caiu. O preço é uma divergência: esta loja não reenvia ao grafo as compras feitas durante a queda.

**Para discutir:** como garantir que essas compras cheguem ao grafo depois que ele voltar?

### Atividade 7 — Fechar a comparação

1. Em grupo, preencham a tabela com o que observaram, antes de abrir o gabarito:

   | Pergunta | Consistência | Disponibilidade e desempenho |
   |---|---|---|
   | Quais bancos são responsáveis? | | |
   | Em que atividades isso apareceu? | | |
   | Que mecanismo garante o resultado? | | |
   | O que acontece quando algo dá errado? | | |

2. Respondam: se fosse preciso ficar com um único banco, qual seria, e o que a loja perderia?

<details>
<summary><strong>Gabarito</strong></summary>

| Pergunta | Consistência | Disponibilidade e desempenho |
|---|---|---|
| Quais bancos são responsáveis? | MySQL (InnoDB) | Redis, MongoDB e Neo4j |
| Em que atividades isso apareceu? | 3 e 5 | 1, 2, 4 e 6 |
| Que mecanismo garante o resultado? | Transação ACID, bloqueio de linha (`FOR UPDATE`) e preço lido do cadastro mestre | Sessão, carrinho, vitrine e recomendações fora do banco transacional; projeção no grafo em *best effort* |
| O que acontece quando algo dá errado? | `ROLLBACK`: a operação inteira é desfeita | Se o grafo cai, só as recomendações saem do ar; a venda continua |

A pergunta 2 é aberta. O MySQL é o candidato natural, por ser o único que guarda o que não pode ser perdido nem ficar incoerente: usuários, estoque e pedidos. A loja perderia a velocidade das sessões e do carrinho em memória, o isolamento das leituras do catálogo e a simplicidade das recomendações por grafo.

</details>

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
