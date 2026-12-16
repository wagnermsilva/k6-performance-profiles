// Perfis de carga. Cada um responde a uma pergunta diferente:
//   smoke       o teste e o ambiente funcionam?
//   carga       o sistema aguenta o volume esperado no dia a dia?
//   estresse    onde o sistema começa a degradar?
//   pico        ele sobrevive a uma subida brusca de acessos?
//   resistencia a degradação aparece com o tempo (vazamento, fila)?
//
// ESCALA reduz as durações para uma validação rápida (ex.: -e ESCALA=0.1).

import { ESCALA } from './config.js';

function segundos(duracao) {
  const m = /^(\d+)(s|m|h)$/.exec(duracao);
  if (!m) throw new Error(`Duração inválida: ${duracao}`);
  return Number(m[1]) * { s: 1, m: 60, h: 3600 }[m[2]];
}

function escalar(estagios) {
  return estagios.map((e) => ({
    target: e.target,
    duration: `${Math.max(1, Math.round(segundos(e.duration) * ESCALA))}s`,
  }));
}

const limitesPadrao = {
  http_req_failed: ['rate<0.01'],
  http_req_duration: ['p(95)<400', 'p(99)<800'],
  taxa_pedido_ok: ['rate>0.99'],
};

// No estresse os limites são frouxos de propósito: o objetivo é achar o ponto
// de quebra, não reprovar o teste por ele existir.
const limitesEstresse = {
  http_req_failed: ['rate<0.30'],
  http_req_duration: ['p(95)<3000'],
};

export const PERFIS = {
  smoke: {
    vus: 1,
    duration: `${Math.max(5, Math.round(30 * ESCALA))}s`,
    thresholds: limitesPadrao,
  },
  carga: {
    stages: escalar([
      { duration: '1m', target: 10 },
      { duration: '3m', target: 10 },
      { duration: '30s', target: 0 },
    ]),
    thresholds: limitesPadrao,
  },
  estresse: {
    stages: escalar([
      { duration: '1m', target: 20 },
      { duration: '1m', target: 60 },
      { duration: '1m', target: 120 },
      { duration: '1m', target: 200 },
      { duration: '1m', target: 0 },
    ]),
    thresholds: limitesEstresse,
  },
  pico: {
    stages: escalar([
      { duration: '30s', target: 5 },
      { duration: '10s', target: 150 },
      { duration: '1m', target: 150 },
      { duration: '10s', target: 5 },
      { duration: '30s', target: 5 },
    ]),
    thresholds: limitesEstresse,
  },
  resistencia: {
    stages: escalar([
      { duration: '2m', target: 10 },
      { duration: '30m', target: 10 },
      { duration: '1m', target: 0 },
    ]),
    thresholds: limitesPadrao,
  },
};
