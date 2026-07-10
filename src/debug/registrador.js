// -----------------------------------------------------------------------------
// Registrador de debug: cada rota mantem um array local e chama registrar()
// depois de cada operacao de banco, guardando o comando executado (com seus
// parametros) e o resultado obtido. A rota devolve esse array no corpo da
// resposta como "_debug" -> o frontend usa isso para montar a aba "Debug".
// -----------------------------------------------------------------------------
'use strict';

function registrar(lista, banco, operacao, comando, parametros, resultado) {
  lista.push({ banco, operacao, comando, parametros: parametros ?? null, resultado });
}

module.exports = { registrar };
