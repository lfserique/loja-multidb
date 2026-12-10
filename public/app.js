// ===========================================================================
//  Loja Inteligente Multibanco - logica do frontend (vanilla JS, sem build).
//  Cada chamada a API le o header X-Datastores e acende os badges dos bancos
//  usados, com uma linha de log explicando a acao. E o "trace de arquitetura".
// ===========================================================================
'use strict';

const $ = (sel) => document.querySelector(sel);
const brl = (v) => 'R$ ' + Number(v).toFixed(2).replace('.', ',');

let categoriaAtiva = '';
let mapaEstoque = {};

// Monitor do grafo: de quanto em quanto tempo verificar se o Neo4j responde.
const INTERVALO_GRAFO_MS = 2000;
let grafoDisponivel = true;
let timerGrafo = null;

// --------------------------------------------------------------------------
// Debug: cada rota devolve, em "_debug", os comandos/resultados de cada banco
// tocado na requisicao. Guardamos por "feature" (login, vitrine, carrinho,
// checkout, recomendacoes) para o botao "Debug" de cada secao abrir uma aba
// so com o que aquela funcionalidade fez nos bancos.
// --------------------------------------------------------------------------
const debugStore = {};

function registrarDebug(feature, descricao, status, bancos, chamadas) {
  if (!debugStore[feature]) debugStore[feature] = {};
  debugStore[feature][descricao] = { descricao, quando: new Date().toISOString(), status, bancos, chamadas };
}

function abrirDebug(feature) {
  const acoes = Object.values(debugStore[feature] || {}).sort((a, b) => a.quando.localeCompare(b.quando));
  localStorage.setItem('loja-debug:' + feature, JSON.stringify({ feature, geradoEm: new Date().toISOString(), acoes }));
  window.open('debug.html?feature=' + encodeURIComponent(feature), '_blank');
}

// --------------------------------------------------------------------------
// Wrapper de API: dispara a requisicao, le o trace e anima os badges.
// "feature" (opcional) associa a chamada a uma secao para o botao Debug.
// --------------------------------------------------------------------------
async function api(caminho, opcoes = {}, descricaoTrace, feature, rotuloDebug) {
  const resp = await fetch('/api' + caminho, {
    headers: { 'Content-Type': 'application/json' },
    ...opcoes,
  });
  const bancos = (resp.headers.get('X-Datastores') || '').split(',').filter(Boolean);
  acenderBancos(bancos, descricaoTrace);
  let corpo = null;
  try { corpo = await resp.json(); } catch (_) { /* sem corpo */ }
  if (feature) {
    // rotuloDebug agrupa a chamada no painel de debug (estavel, sem variar
    // por parametro de busca) - se omitido, usa a propria descricao do trace.
    registrarDebug(feature, rotuloDebug || descricaoTrace, resp.status, bancos, (corpo && corpo._debug) || []);
  }
  return { ok: resp.ok, status: resp.status, corpo };
}

// Acende os badges dos bancos usados e atualiza a linha de log.
function acenderBancos(bancos, descricao) {
  document.querySelectorAll('.ds').forEach((el) => el.classList.remove('ativo'));
  bancos.forEach((ds) => {
    const el = document.querySelector(`.ds[data-ds="${ds}"]`);
    if (el) el.classList.add('ativo');
  });
  const log = $('#trace-log');
  if (log && descricao) {
    const nomes = { redis: 'Redis', mongo: 'MongoDB', mysql: 'MySQL', neo4j: 'Neo4j' };
    const rotulo = bancos.map((b) => nomes[b] || b).join(' + ') || 'nenhum';
    log.textContent = `${descricao}  \u2192  ${rotulo}`;
  }
}

// ============================ LOGIN ============================
async function entrar() {
  const email = $('#in-email').value.trim();
  const senha = $('#in-senha').value;
  $('#login-erro').textContent = '';
  const r = await api('/login', { method: 'POST', body: JSON.stringify({ email, senha }) },
    'login (valida usuario e cria sessao)', 'login');
  if (!r.ok) {
    $('#login-erro').textContent = (r.corpo && r.corpo.erro) || 'Falha no login.';
    return;
  }
  abrirLoja(r.corpo.usuario);
}

async function sair() {
  pararMonitorGrafo();
  await api('/logout', { method: 'POST' }, 'logout (remove sessao)');
  $('#tela-loja').classList.add('oculto');
  $('#tela-login').classList.remove('oculto');
}

// ============================ LOJA ============================
async function abrirLoja(usuario) {
  $('#lbl-usuario').textContent = usuario.nome;
  $('#tela-login').classList.add('oculto');
  $('#tela-loja').classList.remove('oculto');
  await Promise.all([carregarFiltros(), carregarEstoque()]);
  await carregarProdutos();
  await Promise.all([carregarCarrinho(), carregarRecomendacoes()]);
  iniciarMonitorGrafo();
}

// -------- Vitrine (MongoDB) + estoque (MySQL) --------
async function carregarFiltros() {
  const r = await api('/categorias', {}, 'listar categorias', 'vitrine');
  const cats = (r.corpo && r.corpo.categorias) || [];
  const cont = $('#filtros');
  cont.innerHTML = '';
  const criar = (rotulo, valor) => {
    const b = document.createElement('button');
    b.className = 'filtro' + (categoriaAtiva === valor ? ' ativo' : '');
    b.textContent = rotulo;
    b.onclick = () => { categoriaAtiva = valor; carregarProdutos(); atualizarFiltrosAtivos(); };
    return b;
  };
  cont.appendChild(criar('Todos', ''));
  cats.forEach((c) => cont.appendChild(criar(c, c)));
}
function atualizarFiltrosAtivos() {
  document.querySelectorAll('.filtro').forEach((b) => {
    const val = b.textContent === 'Todos' ? '' : b.textContent;
    b.classList.toggle('ativo', val === categoriaAtiva);
  });
}

async function carregarEstoque() {
  const r = await api('/estoque', {}, 'consultar estoque (fonte da verdade)', 'vitrine');
  mapaEstoque = (r.corpo && r.corpo.estoque) || {};
}

async function carregarProdutos() {
  const q = $('#in-busca').value.trim();
  const params = new URLSearchParams();
  if (q) params.set('q', q);
  if (categoriaAtiva) params.set('categoria', categoriaAtiva);
  const r = await api('/produtos?' + params.toString(), {},
    q ? `buscar "${q}" na vitrine` : 'carregar vitrine', 'vitrine', 'buscar/carregar produtos');
  renderProdutos((r.corpo && r.corpo.produtos) || []);
}

function renderProdutos(produtos) {
  const grade = $('#grade');
  grade.innerHTML = '';
  if (produtos.length === 0) {
    grade.innerHTML = '<div class="grade-vazio">Nenhum produto encontrado.</div>';
    return;
  }
  produtos.forEach((p) => {
    const estoque = mapaEstoque[p.id];
    const semEstoque = estoque === 0;
    const card = document.createElement('div');
    card.className = 'card';
    card.innerHTML = `
      <div class="card-emoji">${p.emoji || '\uD83D\uDCE6'}</div>
      <div class="card-cat">${p.categoria || ''}</div>
      <div class="card-nome">${p.nome}</div>
      <div class="card-preco">${brl(p.preco)}</div>
      <div class="card-estoque ${semEstoque ? 'zero' : ''}">${
        estoque === undefined ? '' : (semEstoque ? 'sem estoque' : 'estoque: ' + estoque)
      }</div>
      <button class="btn-primario">Adicionar</button>`;
    card.querySelector('button').onclick = () => adicionar(p.id);
    if (semEstoque) card.querySelector('button').disabled = true;
    grade.appendChild(card);
  });
}

// -------- Carrinho (Redis) --------
async function adicionar(produtoId, quantidade = 1) {
  const r = await api('/carrinho', {
    method: 'POST',
    body: JSON.stringify({ produtoId, quantidade }),
  }, 'adicionar ao carrinho', 'carrinho', 'alterar itens do carrinho');
  renderCarrinho(r.corpo);
}

async function carregarCarrinho() {
  const r = await api('/carrinho', {}, 'carregar carrinho', 'carrinho', 'carregar carrinho');
  renderCarrinho(r.corpo);
}

async function alterarItem(produtoId, delta) {
  const r = await api('/carrinho', {
    method: 'POST',
    body: JSON.stringify({ produtoId, quantidade: delta }),
  }, delta > 0 ? 'aumentar item' : 'remover item', 'carrinho', 'alterar itens do carrinho');
  renderCarrinho(r.corpo);
}

function renderCarrinho(carrinho) {
  const cont = $('#itens-carrinho');
  cont.innerHTML = '';
  const itens = (carrinho && carrinho.itens) || [];
  if (itens.length === 0) {
    cont.innerHTML = '<div class="carrinho-vazio">Carrinho vazio.</div>';
  } else {
    itens.forEach((it) => {
      const div = document.createElement('div');
      div.className = 'item';
      div.innerHTML = `
        <div>
          <div class="item-nome">${it.nome}</div>
          <div class="item-sub">${it.quantidade} \u00D7 ${brl(it.preco)} = ${brl(it.subtotal)}</div>
        </div>
        <div class="item-qtd">
          <button data-acao="menos">\u2212</button>
          <button data-acao="mais">+</button>
        </div>`;
      div.querySelector('[data-acao="mais"]').onclick = () => alterarItem(it.id, 1);
      div.querySelector('[data-acao="menos"]').onclick = () => alterarItem(it.id, -1);
      cont.appendChild(div);
    });
  }
  $('#total-carrinho').textContent = brl((carrinho && carrinho.total) || 0);
  $('#btn-checkout').disabled = itens.length === 0;
}

// -------- Checkout (MySQL + Neo4j) --------
async function finalizar() {
  const msg = $('#checkout-msg');
  msg.className = 'checkout-msg';
  msg.textContent = 'Processando transacao...';
  $('#btn-checkout').disabled = true;

  const r = await api('/checkout', { method: 'POST' },
    'checkout: transacao ACID e projecao no grafo', 'checkout', 'checkout');

  if (r.ok) {
    msg.className = 'checkout-msg ok';
    const rec = r.corpo.recomendacaoAtualizada ? '' : ' (grafo indisponivel; venda mantida)';
    msg.textContent = `Pedido #${r.corpo.pedidoId} confirmado \u2014 ${brl(r.corpo.total)}${rec}.`;
    // Atualiza estoque (MySQL baixou), carrinho (Redis esvaziou) e recomendacoes (Neo4j).
    await carregarEstoque();
    await carregarProdutos();
    await Promise.all([carregarCarrinho(), carregarRecomendacoes()]);
  } else if (r.status === 409) {
    // Regra de negocio: estoque insuficiente -> ROLLBACK, nada foi cobrado.
    msg.className = 'checkout-msg erro';
    msg.textContent = `${r.corpo.erro} Transacao revertida (rollback): nada foi cobrado nem baixado do estoque.`;
    $('#btn-checkout').disabled = false;
    await carregarEstoque();
    await carregarProdutos();
  } else {
    msg.className = 'checkout-msg erro';
    msg.textContent = (r.corpo && r.corpo.erro) || 'Falha no checkout.';
    $('#btn-checkout').disabled = false;
  }
}

// -------- Recomendacoes (Neo4j) --------
async function carregarRecomendacoes(descricao = 'recomendacoes (quem comprou tambem comprou)') {
  const r = await api('/recomendacoes', {}, descricao, 'recomendacoes', 'recomendacoes');
  const dados = r.corpo || { itens: [], origem: 'indisponivel' };
  grafoDisponivel = dados.origem !== 'indisponivel';
  document.querySelector('.ds[data-ds="neo4j"]').classList.toggle('fora', !grafoDisponivel);
  const cont = $('#lista-rec');
  const origem = $('#rec-origem');
  cont.innerHTML = '';
  const rotulos = {
    colaborativa: 'Baseado em quem comprou o que voce compra',
    populares: 'Mais comprados na loja (voce ainda nao tem historico)',
    indisponivel: 'Grafo fora do ar \u2014 a loja continua vendendo',
  };
  origem.textContent = rotulos[dados.origem] || '';
  if (!dados.itens || dados.itens.length === 0) {
    cont.innerHTML = `<div class="rec-vazio">${grafoDisponivel
      ? 'Sem recomendacoes por enquanto.'
      : 'As recomendacoes voltam sozinhas quando o Neo4j responder.'}</div>`;
    return;
  }
  dados.itens.forEach((it) => {
    const div = document.createElement('div');
    div.className = 'rec';
    div.innerHTML = `
      <div>
        <div class="rec-nome">${it.nome}</div>
        <div class="rec-score">afinidade: ${it.score}</div>
      </div>
      <button>Adicionar</button>`;
    div.querySelector('button').onclick = () => adicionar(it.id);
    cont.appendChild(div);
  });
}

// -------- Monitor do grafo (degradacao graciosa sem refresh) --------
// Verifica o Neo4j em segundo plano e so recarrega a secao quando o estado
// MUDA. Usa fetch direto, e nao api(), para nao mexer no trace a cada rodada.
async function verificarGrafo() {
  try {
    const resp = await fetch('/api/recomendacoes/status');
    if (!resp.ok) return;
    const { disponivel } = await resp.json();
    if (timerGrafo === null || disponivel === grafoDisponivel) return;
    await carregarRecomendacoes(disponivel
      ? 'Neo4j voltou: recomendacoes restauradas'
      : 'Neo4j fora do ar: recomendacoes suspensas, vendas mantidas');
  } catch (_) { /* aplicacao inacessivel: tenta de novo na proxima rodada */ }
}

function iniciarMonitorGrafo() {
  pararMonitorGrafo();
  const rodada = async () => {
    await verificarGrafo();
    // So agenda a proxima depois de terminar esta (e se ninguem parou o monitor).
    if (timerGrafo !== null) timerGrafo = setTimeout(rodada, INTERVALO_GRAFO_MS);
  };
  timerGrafo = setTimeout(rodada, INTERVALO_GRAFO_MS);
}

function pararMonitorGrafo() {
  clearTimeout(timerGrafo);
  timerGrafo = null;
}

// ============================ EVENTOS ============================
function debounce(fn, ms) {
  let t;
  return (...a) => { clearTimeout(t); t = setTimeout(() => fn(...a), ms); };
}

$('#btn-login').onclick = entrar;
$('#in-senha').addEventListener('keydown', (e) => { if (e.key === 'Enter') entrar(); });
$('#btn-logout').onclick = sair;
$('#btn-checkout').onclick = finalizar;
$('#in-busca').addEventListener('input', debounce(carregarProdutos, 300));

document.querySelectorAll('[data-debug]').forEach((btn) => {
  btn.onclick = () => abrirDebug(btn.dataset.debug);
});

// Ja logado? (sessao valida no Redis) -> abre a loja direto.
(async function inicio() {
  const r = await api('/sessao', {}, 'verificar sessao');
  if (r.ok && r.corpo && r.corpo.usuario) abrirLoja(r.corpo.usuario);
})();
