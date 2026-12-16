// Configuração e trava de segurança dos testes.
// Teste de carga contra um sistema que você não administra pode derrubá-lo e
// pode ser tratado como ataque. Por isso o alvo padrão é a API local e qualquer
// outro endereço exige uma confirmação explícita.

export const PERFIL = __ENV.PERFIL || 'smoke';
export const BASE_URL = (__ENV.BASE_URL || 'http://127.0.0.1:3030').replace(/\/$/, '');
export const USUARIO = __ENV.USUARIO_TESTE || 'qa.exemplo@exemplo.invalid';
export const SENHA = __ENV.SENHA_TESTE || 'senha-de-teste-local';
export const ESCALA = Number(__ENV.ESCALA || 1);

const HOSTS_LOCAIS = ['127.0.0.1', 'localhost', '[::1]'];

export function validarAlvo() {
  const host = BASE_URL.replace(/^https?:\/\//, '').split('/')[0].split(':')[0].replace(/^\[|\]$/g, '');
  const local = HOSTS_LOCAIS.includes(host) || HOSTS_LOCAIS.includes(`[${host}]`);
  if (local) return;
  if (__ENV.CONFIRMO_AUTORIZACAO === 'sim') return;
  throw new Error(
    `O alvo ${BASE_URL} não é local. Teste de carga só deve rodar contra um ambiente seu ou com autorização por escrito do responsável. ` +
    'Se você tem essa autorização, execute de novo com -e CONFIRMO_AUTORIZACAO=sim.'
  );
}
