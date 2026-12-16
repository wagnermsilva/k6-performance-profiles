// Jornada de compra fictícia: lista produtos, abre um deles e cria um pedido.
// Uso:  k6 run -e PERFIL=carga k6/teste.js

import http from 'k6/http';
import { check, group, sleep } from 'k6';
import { Rate, Trend } from 'k6/metrics';
import { PERFIL, BASE_URL, USUARIO, SENHA, validarAlvo } from './config.js';
import { PERFIS } from './perfis.js';

validarAlvo();

if (!PERFIS[PERFIL]) {
  throw new Error(`Perfil desconhecido: ${PERFIL}. Use: ${Object.keys(PERFIS).join(', ')}.`);
}

export const options = {
  ...PERFIS[PERFIL],
  summaryTrendStats: ['avg', 'min', 'med', 'p(90)', 'p(95)', 'p(99)', 'max'],
};

const taxaPedidoOk = new Rate('taxa_pedido_ok');
const tempoPedido = new Trend('tempo_pedido_ms', true);

const cabecalhoJson = { 'Content-Type': 'application/json' };

function autenticado(token, nome) {
  return { headers: { ...cabecalhoJson, Authorization: `Bearer ${token}` }, tags: { name: nome } };
}

// Executa uma vez. O token é compartilhado entre os usuários virtuais para
// que o login não domine a medição da jornada.
export function setup() {
  const resposta = http.post(
    `${BASE_URL}/auth/login`,
    JSON.stringify({ usuario: USUARIO, senha: SENHA }),
    { headers: cabecalhoJson, tags: { name: 'POST /auth/login' } }
  );
  const ok = check(resposta, { 'login retornou 200': (r) => r.status === 200 });
  if (!ok) {
    throw new Error(`Login falhou (status ${resposta.status}). A API fictícia está de pé? Rode: node mock-api/server.js`);
  }
  return { token: resposta.json('token') };
}

export default function (dados) {
  group('Listar produtos', () => {
    const pagina = 1 + Math.floor(Math.random() * 10);
    const r = http.get(`${BASE_URL}/produtos?pagina=${pagina}`, autenticado(dados.token, 'GET /produtos'));
    check(r, {
      'lista retornou 200': (x) => x.status === 200,
      'lista tem 20 itens': (x) => x.status === 200 && x.json('itens').length === 20,
    });
  });
  sleep(0.3);

  const produtoId = 1 + Math.floor(Math.random() * 200);
  group('Abrir produto', () => {
    const r = http.get(`${BASE_URL}/produtos/${produtoId}`, autenticado(dados.token, 'GET /produtos/:id'));
    check(r, {
      'detalhe retornou 200': (x) => x.status === 200,
      'detalhe traz o produto pedido': (x) => x.status === 200 && x.json('id') === produtoId,
    });
  });
  sleep(0.3);

  group('Criar pedido', () => {
    const corpo = JSON.stringify({ itens: [{ produtoId, quantidade: 1 + Math.floor(Math.random() * 3) }] });
    const r = http.post(`${BASE_URL}/pedidos`, corpo, autenticado(dados.token, 'POST /pedidos'));
    const ok = check(r, {
      'pedido retornou 201': (x) => x.status === 201,
      'pedido tem id': (x) => x.status === 201 && Boolean(x.json('id')),
    });
    taxaPedidoOk.add(ok);
    tempoPedido.add(r.timings.duration);
  });
  sleep(0.5);
}

function linha(metricas, nome, unidade) {
  const m = metricas[nome];
  if (!m) return '';
  const v = m.values;
  return `${nome.padEnd(18)} média ${v.avg.toFixed(1)}${unidade}  p95 ${v['p(95)'].toFixed(1)}${unidade}  p99 ${v['p(99)'].toFixed(1)}${unidade}  máx ${v.max.toFixed(1)}${unidade}\n`;
}

export function handleSummary(dados) {
  const m = dados.metrics;
  const texto =
    `\nPerfil: ${PERFIL}\n` +
    `Requisições: ${m.http_reqs.values.count} (${m.http_reqs.values.rate.toFixed(1)}/s)\n` +
    `Falhas: ${(m.http_req_failed.values.rate * 100).toFixed(2)}%\n` +
    linha(m, 'http_req_duration', ' ms') +
    linha(m, 'tempo_pedido_ms', ' ms') +
    `Pedidos ok: ${(((m.taxa_pedido_ok && m.taxa_pedido_ok.values.rate) || 0) * 100).toFixed(2)}%\n` +
    `Usuários virtuais (máx.): ${m.vus_max.values.max}\n`;

  const resumo = {
    perfil: PERFIL,
    requisicoes: m.http_reqs.values.count,
    requisicoesPorSegundo: Number(m.http_reqs.values.rate.toFixed(2)),
    taxaFalha: Number(m.http_req_failed.values.rate.toFixed(4)),
    duracaoMs: {
      media: Number(m.http_req_duration.values.avg.toFixed(2)),
      p95: Number(m.http_req_duration.values['p(95)'].toFixed(2)),
      p99: Number(m.http_req_duration.values['p(99)'].toFixed(2)),
      max: Number(m.http_req_duration.values.max.toFixed(2)),
    },
    usuariosVirtuaisMax: m.vus_max.values.max,
    limites: Object.fromEntries(
      Object.entries(m).filter(([, v]) => v.thresholds).map(([k, v]) => [k, v.thresholds])
    ),
  };

  return {
    stdout: texto,
    [`resultados/${PERFIL}.json`]: JSON.stringify(resumo, null, 2),
  };
}
