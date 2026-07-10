// -----------------------------------------------------------------------------
// Dados de demonstracao compartilhados pelos quatro bancos.
// Os IDs sao FIXOS de proposito: o mesmo produto tem o mesmo id no MySQL,
// no MongoDB e no Neo4j, garantindo coerencia entre as fontes.
// -----------------------------------------------------------------------------
'use strict';

const usuarios = [
  { id: 1, nome: 'Ana Souza', email: 'ana@loja.dev' },
  { id: 2, nome: 'Bruno Lima', email: 'bruno@loja.dev' },
  { id: 3, nome: 'Carla Dias', email: 'carla@loja.dev' },
];
const SENHA_PADRAO = 'senha123';

const produtos = [
  { id: 1, sku: 'KB-MEC-01', nome: 'Teclado Mecanico RGB', preco: 349.9, estoque: 15, categoria: 'Perifericos', emoji: '\u2328\uFE0F', descricao: 'Teclado mecanico com switches azuis, iluminacao RGB e keycaps em ABS.', tags: ['teclado', 'mecanico', 'rgb', 'gamer'] },
  { id: 2, sku: 'MO-GAM-02', nome: 'Mouse Gamer 16000 DPI', preco: 199.9, estoque: 20, categoria: 'Perifericos', emoji: '\uD83D\uDDB1\uFE0F', descricao: 'Mouse optico de alta precisao com 8 botoes programaveis.', tags: ['mouse', 'gamer', 'preciso'] },
  { id: 3, sku: 'HS-PRO-03', nome: 'Headset Surround 7.1', preco: 289.0, estoque: 12, categoria: 'Audio', emoji: '\uD83C\uDFA7', descricao: 'Headset com som surround 7.1 e microfone com cancelamento de ruido.', tags: ['headset', 'audio', 'surround', 'gamer'] },
  { id: 4, sku: 'MN-27-04', nome: 'Monitor 27" 144Hz', preco: 1499.0, estoque: 8, categoria: 'Monitores', emoji: '\uD83D\uDDA5\uFE0F', descricao: 'Monitor IPS de 27 polegadas, 144Hz, 1ms, ideal para jogos e trabalho.', tags: ['monitor', '144hz', 'ips'] },
  { id: 5, sku: 'WC-HD-05', nome: 'Webcam Full HD 1080p', preco: 259.9, estoque: 18, categoria: 'Perifericos', emoji: '\uD83D\uDCF7', descricao: 'Webcam 1080p com foco automatico e microfone estereo.', tags: ['webcam', 'video', 'streaming'] },
  { id: 6, sku: 'SSD-1TB-06', nome: 'SSD NVMe 1TB', preco: 549.0, estoque: 25, categoria: 'Armazenamento', emoji: '\uD83D\uDCBE', descricao: 'SSD NVMe PCIe 4.0 com leitura de ate 7000 MB/s.', tags: ['ssd', 'nvme', 'armazenamento', 'rapido'] },
  { id: 7, sku: 'RAM-32-07', nome: 'Memoria RAM 32GB DDR5', preco: 799.0, estoque: 14, categoria: 'Componentes', emoji: '\uD83E\uDDE0', descricao: 'Kit 2x16GB DDR5 6000MHz com dissipador.', tags: ['ram', 'ddr5', 'memoria'] },
  { id: 8, sku: 'CH-ERG-08', nome: 'Cadeira Ergonomica', preco: 1290.0, estoque: 6, categoria: 'Acessorios', emoji: '\uD83E\uDE91', descricao: 'Cadeira ergonomica com apoio lombar e braco ajustavel.', tags: ['cadeira', 'ergonomica', 'conforto'] },
  { id: 9, sku: 'MP-XL-09', nome: 'Mousepad XL', preco: 89.9, estoque: 40, categoria: 'Acessorios', emoji: '\uD83D\uDFE9', descricao: 'Mousepad extra grande com base antiderrapante e borda costurada.', tags: ['mousepad', 'xl', 'acessorio'] },
  { id: 10, sku: 'MIC-USB-10', nome: 'Microfone USB Condensador', preco: 459.0, estoque: 10, categoria: 'Audio', emoji: '\uD83C\uDF99\uFE0F', descricao: 'Microfone condensador USB para podcast e streaming.', tags: ['microfone', 'usb', 'podcast', 'streaming'] },
  { id: 11, sku: 'HUB-USBC-11', nome: 'Hub USB-C 7 em 1', preco: 219.0, estoque: 22, categoria: 'Acessorios', emoji: '\uD83D\uDD0C', descricao: 'Hub USB-C com HDMI, leitor de cartao e 3 portas USB 3.0.', tags: ['hub', 'usb-c', 'adaptador'] },
  { id: 12, sku: 'NB-14-12', nome: 'Notebook 14" i7', preco: 4999.0, estoque: 5, categoria: 'Computadores', emoji: '\uD83D\uDCBB', descricao: 'Notebook 14 polegadas, Core i7, 16GB RAM, SSD 512GB.', tags: ['notebook', 'i7', 'portatil'] },
];

// Historico sintetico de compras para o grafo de recomendacoes ja nascer util.
// Usa os 3 usuarios reais + usuarios sinteticos (so existem no grafo).
// Formato: [usuarioId, [produtoIds...]]
const historicoCompras = [
  [1, [1, 2]],           // Ana: teclado + mouse
  [2, [1, 3, 8]],        // Bruno: teclado + headset + cadeira
  [3, [2, 3, 9]],        // Carla: mouse + headset + mousepad
  [101, [1, 3, 10]],     // sinteticos...
  [102, [2, 9, 5]],
  [103, [1, 8, 9]],
  [104, [3, 10, 5]],
  [105, [4, 6, 7]],
  [106, [12, 6, 7]],
  [107, [4, 7, 6]],
];

module.exports = { usuarios, produtos, historicoCompras, SENHA_PADRAO };
