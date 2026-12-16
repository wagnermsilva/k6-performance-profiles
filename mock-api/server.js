// API fictícia usada como alvo dos testes de carga. Roda só na máquina local.
// Não representa nenhum sistema real: o comportamento sob carga (latência que
// cresce com as requisições simultâneas e recusa acima de um limite) foi
// definido aqui, de propósito, para os perfis de teste terem o que medir.
'use strict';

const http = require('http');
const crypto = require('crypto');

const PORTA = Number(process.env.PORTA || 3030);
const LATENCIA_BASE_MS = Number(process.env.LATENCIA_BASE_MS || 15);
const LATENCIA_VARIACAO_MS = Number(process.env.LATENCIA_VARIACAO_MS || 25);
const LATENCIA_POR_SIMULTANEA_MS = Number(process.env.LATENCIA_POR_SIMULTANEA_MS || 2);
const LIMITE_SIMULTANEAS = Number(process.env.LIMITE_SIMULTANEAS || 30);

const USUARIO = process.env.USUARIO_TESTE || 'qa.exemplo@exemplo.invalid';
const SENHA = process.env.SENHA_TESTE || 'senha-de-teste-local';

const catalogo = Array.from({ length: 200 }, (_, i) => ({
  id: i + 1,
  nome: `Produto fictício ${i + 1}`,
  preco: Number((10 + ((i * 37) % 490) + 0.9).toFixed(2)),
  estoque: 50 + (i % 25),
}));

const tokens = new Set();
let emAtendimento = 0;
let recusadas = 0;
let atendidas = 0;

function responder(res, status, corpo) {
  const texto = JSON.stringify(corpo);
  res.writeHead(status, { 'Content-Type': 'application/json; charset=utf-8', 'Content-Length': Buffer.byteLength(texto) });
  res.end(texto);
}

function lerCorpo(req) {
  return new Promise((resolve) => {
    let dados = '';
    req.on('data', (parte) => { dados += parte; });
    req.on('end', () => {
      try { resolve(dados ? JSON.parse(dados) : {}); } catch { resolve(null); }
    });
  });
}

function rotear(req, url, corpo) {
  const { pathname, searchParams } = url;

  if (req.method === 'GET' && pathname === '/health') return [200, { status: 'ok' }];

  if (req.method === 'POST' && pathname === '/auth/login') {
    if (!corpo || corpo.usuario !== USUARIO || corpo.senha !== SENHA) return [401, { erro: 'credenciais inválidas' }];
    const token = crypto.randomBytes(16).toString('hex');
    tokens.add(token);
    return [200, { token }];
  }

  const autorizado = tokens.has((req.headers.authorization || '').replace('Bearer ', ''));

  if (req.method === 'GET' && pathname === '/produtos') {
    if (!autorizado) return [401, { erro: 'não autenticado' }];
    const pagina = Math.max(1, Number(searchParams.get('pagina') || 1));
    const tamanho = 20;
    const itens = catalogo.slice((pagina - 1) * tamanho, pagina * tamanho);
    return [200, { pagina, total: catalogo.length, itens }];
  }

  const detalhe = pathname.match(/^\/produtos\/(\d+)$/);
  if (req.method === 'GET' && detalhe) {
    if (!autorizado) return [401, { erro: 'não autenticado' }];
    const produto = catalogo.find((p) => p.id === Number(detalhe[1]));
    return produto ? [200, produto] : [404, { erro: 'produto não encontrado' }];
  }

  if (req.method === 'POST' && pathname === '/pedidos') {
    if (!autorizado) return [401, { erro: 'não autenticado' }];
    const itens = corpo && corpo.itens;
    const valido = Array.isArray(itens) && itens.length > 0 &&
      itens.every((i) => Number.isInteger(i.produtoId) && Number.isInteger(i.quantidade) && i.quantidade > 0);
    if (!valido) return [400, { erro: 'itens inválidos' }];
    return [201, { id: crypto.randomUUID(), itens: itens.length }];
  }

  return [404, { erro: 'rota inexistente' }];
}

const servidor = http.createServer(async (req, res) => {
  const url = new URL(req.url, 'http://local');

  if (url.pathname === '/metricas') {
    return responder(res, 200, { emAtendimento, atendidas, recusadas });
  }

  if (emAtendimento >= LIMITE_SIMULTANEAS) {
    recusadas += 1;
    return responder(res, 503, { erro: 'servidor sobrecarregado' });
  }

  emAtendimento += 1;
  const corpo = req.method === 'POST' ? await lerCorpo(req) : {};
  const latencia = LATENCIA_BASE_MS + Math.random() * LATENCIA_VARIACAO_MS + emAtendimento * LATENCIA_POR_SIMULTANEA_MS;

  setTimeout(() => {
    const [status, resposta] = rotear(req, url, corpo);
    emAtendimento -= 1;
    atendidas += 1;
    responder(res, status, resposta);
  }, latencia);
});

servidor.listen(PORTA, '127.0.0.1', () => {
  console.log(`API fictícia em http://127.0.0.1:${PORTA} (limite de simultâneas: ${LIMITE_SIMULTANEAS})`);
});
