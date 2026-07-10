// ===========================================================================
//  Pagina de Debug - aberta pelo botao "Debug" de cada funcionalidade da loja.
//  Le do localStorage (chave "loja-debug:<feature>") os comandos e resultados
//  que a aba principal registrou para aquela secao e renderiza um a um.
// ===========================================================================
'use strict';

const NOMES_FEATURE = {
  login: 'Login',
  vitrine: 'Vitrine (busca de produtos)',
  carrinho: 'Carrinho',
  checkout: 'Checkout',
  recomendacoes: 'Recomendacoes',
};

const NOMES_BANCO = { mysql: 'MySQL', mongo: 'MongoDB', redis: 'Redis', neo4j: 'Neo4j' };

function escapeHtml(valor) {
  return String(valor)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function formatarJson(valor) {
  if (valor === null || valor === undefined) return '(nenhum)';
  return JSON.stringify(valor, null, 2);
}

function formatarQuando(iso) {
  try {
    return new Date(iso).toLocaleString('pt-BR');
  } catch (_) {
    return iso;
  }
}

function renderizarChamada(c) {
  const nomeBanco = NOMES_BANCO[c.banco] || c.banco;
  const parametrosHtml = c.parametros !== null && c.parametros !== undefined
    ? `<div class="debug-rotulo">Parametros</div><pre class="debug-bloco">${escapeHtml(formatarJson(c.parametros))}</pre>`
    : '';
  return `
    <div class="debug-chamada">
      <div class="debug-chamada-topo">
        <span class="tag ${c.banco}">${escapeHtml(nomeBanco)}</span>
        <span class="debug-chamada-operacao">${escapeHtml(c.operacao)}</span>
      </div>
      <div class="debug-rotulo">Comando</div>
      <pre class="debug-bloco">${escapeHtml(c.comando)}</pre>
      ${parametrosHtml}
      <div class="debug-rotulo">Resultado</div>
      <pre class="debug-bloco">${escapeHtml(formatarJson(c.resultado))}</pre>
    </div>`;
}

function renderizarAcao(acao) {
  const bancos = (acao.bancos || [])
    .map((b) => `<span class="tag ${b}">${escapeHtml(NOMES_BANCO[b] || b)}</span>`)
    .join(' ');
  const chamadas = (acao.chamadas || []).length
    ? acao.chamadas.map(renderizarChamada).join('')
    : '<p class="debug-chamada-operacao" style="color:var(--muted)">Nenhuma chamada de banco registrada para esta acao.</p>';
  return `
    <div class="debug-acao">
      <div class="debug-acao-topo">
        <div class="debug-acao-titulo">${escapeHtml(acao.descricao)}</div>
        <div class="debug-acao-meta">${formatarQuando(acao.quando)} &middot; HTTP ${acao.status} &middot; ${bancos}</div>
      </div>
      ${chamadas}
    </div>`;
}

(function principal() {
  const params = new URLSearchParams(window.location.search);
  const feature = params.get('feature') || '';
  const raiz = document.getElementById('raiz');

  let dados = null;
  try {
    dados = JSON.parse(localStorage.getItem('loja-debug:' + feature) || 'null');
  } catch (_) {
    dados = null;
  }

  const titulo = NOMES_FEATURE[feature] || feature || 'Debug';
  const acoes = (dados && dados.acoes) || [];

  raiz.innerHTML = `
    <div class="debug-topo">
      <h1>&#128027; Debug &middot; ${escapeHtml(titulo)}</h1>
      <p>${acoes.length
        ? `Comandos e resultados nos bancos para as ultimas acoes desta secao. Gerado em ${formatarQuando(dados.geradoEm)}.`
        : 'Nenhuma acao registrada ainda para esta secao. Interaja com a loja e clique em "Debug" novamente.'}</p>
    </div>
    ${acoes.length
      ? acoes.map(renderizarAcao).join('')
      : '<div class="debug-vazio">Sem dados por enquanto.</div>'}
  `;
})();
