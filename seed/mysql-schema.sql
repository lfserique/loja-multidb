-- =============================================================================
--  Schema do banco transacional (MySQL / InnoDB)
--  Referencia para instalacao manual. O seed (npm run seed) ja cria estas
--  tabelas automaticamente com CREATE TABLE IF NOT EXISTS.
--
--  Uso manual (WSL2 com MySQL nativo):
--    sudo mysql < seed/mysql-schema.sql
-- =============================================================================

CREATE DATABASE IF NOT EXISTS loja CHARACTER SET utf8mb4 COLLATE utf8mb4_unicode_ci;

-- Usuario de aplicacao (ajuste a senha conforme seu .env)
CREATE USER IF NOT EXISTS 'loja'@'%' IDENTIFIED BY 'loja123';
GRANT ALL PRIVILEGES ON loja.* TO 'loja'@'%';
FLUSH PRIVILEGES;

USE loja;

CREATE TABLE IF NOT EXISTS usuarios (
  id          INT PRIMARY KEY,
  nome        VARCHAR(120) NOT NULL,
  email       VARCHAR(160) NOT NULL UNIQUE,
  senha_hash  VARCHAR(255) NOT NULL,
  criado_em   TIMESTAMP DEFAULT CURRENT_TIMESTAMP
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS produtos (
  id       INT PRIMARY KEY,
  sku      VARCHAR(40) NOT NULL UNIQUE,
  nome     VARCHAR(180) NOT NULL,
  preco    DECIMAL(10,2) NOT NULL,
  estoque  INT NOT NULL DEFAULT 0,
  ativo    BOOLEAN DEFAULT TRUE
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS pedidos (
  id          INT AUTO_INCREMENT PRIMARY KEY,
  usuario_id  INT NOT NULL,
  total       DECIMAL(10,2) NOT NULL,
  status      VARCHAR(20) NOT NULL DEFAULT 'CONFIRMADO',
  criado_em   TIMESTAMP DEFAULT CURRENT_TIMESTAMP,
  FOREIGN KEY (usuario_id) REFERENCES usuarios(id)
) ENGINE=InnoDB;

CREATE TABLE IF NOT EXISTS pedido_itens (
  id              INT AUTO_INCREMENT PRIMARY KEY,
  pedido_id       INT NOT NULL,
  produto_id      INT NOT NULL,
  quantidade      INT NOT NULL,
  preco_unitario  DECIMAL(10,2) NOT NULL,
  FOREIGN KEY (pedido_id) REFERENCES pedidos(id),
  FOREIGN KEY (produto_id) REFERENCES produtos(id)
) ENGINE=InnoDB;
