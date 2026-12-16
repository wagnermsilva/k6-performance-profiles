# k6 Performance Profiles

Perfis de teste de carga com **k6**, organizados para responder perguntas diferentes: o teste funciona, o sistema aguenta o volume do dia a dia, onde ele começa a degradar, se sobrevive a um pico e se piora com o tempo. O alvo é uma **API fictícia local**, incluída no repositório.

> **Status: versão 0.1.** Os cinco perfis foram executados localmente em 16/12/2026, com k6 v2.3.0. O smoke rodou com a duração completa. Carga, estresse, pico e resistência rodaram em **escala reduzida** (veja [Resultados](#resultados-da-validação-local)). Os números abaixo medem a API fictícia deste repositório, não um sistema real.

## Problema que resolve

Muita equipe roda "um teste de carga" com um único número de usuários e conclui que o sistema "aguenta". Esse projeto mostra o outro jeito: um perfil por pergunta, limites (thresholds) declarados no código e uma jornada realista em vez de um endpoint isolado.

## Como funciona

```mermaid
flowchart LR
    P[perfis.js: estágios e limites] --> T[teste.js: jornada de compra]
    C[config.js: alvo e trava de segurança] --> T
    T -->|requisições| A[mock-api: latência cresce e acima do limite responde 503]
    T --> M[métricas do k6]
    M --> L{Limites atendidos?}
    L -->|Sim| OK[Aprovado]
    L -->|Não| NOK[Reprovado: código de saída diferente de zero]
    M --> J[resultados/perfil.json]
```

A jornada tem três etapas agrupadas (lista, produto, pedido). Cada perfil muda só o formato da carga; os limites de aprovação ficam declarados no código.

## Valor para a rotina de qualidade

- Cada perfil responde uma pergunta diferente, em vez de um único número de usuários.
- Os limites de aprovação ficam versionados, então o critério "passou" não depende de quem olha o gráfico.
- A trava de alvo remoto impede apontar carga para um sistema sem autorização.
- Roda em qualquer máquina, sem depender de ambiente de terceiros.

## O que tem

| Parte | O que faz |
|---|---|
| `mock-api/server.js` | API fictícia em Node.js, sem dependências. Latência cresce com as requisições simultâneas e acima de um limite ela responde 503 |
| `k6/perfis.js` | Os cinco perfis, com estágios e limites de aprovação |
| `k6/teste.js` | Jornada de compra: lista produtos, abre um produto, cria um pedido. Verifica status e corpo da resposta, agrupa por etapa e gera um resumo em JSON |
| `k6/config.js` | Configuração e a **trava de segurança** do alvo |

Usuário e senha usados pelo teste (`qa.exemplo@exemplo.invalid` e `senha-de-teste-local`) são fictícios e valem só para a API local deste repositório.

## Perfis

| Perfil | Pergunta que responde | Formato |
|---|---|---|
| `smoke` | O teste e o ambiente funcionam? | 1 usuário virtual, 30 s |
| `carga` | Aguenta o volume esperado? | sobe a 10 usuários em 1 min, mantém 3 min |
| `estresse` | Onde começa a degradar? | sobe até 200 usuários em degraus de 1 min |
| `pico` | Sobrevive a uma subida brusca? | de 5 a 150 usuários em 10 s, mantém 1 min |
| `resistencia` | Piora com o tempo? | 10 usuários por 30 min |

Carga e resistência usam limites estritos: falha abaixo de 1%, p95 abaixo de 400 ms, p99 abaixo de 800 ms e pelo menos 99% dos pedidos criados. Estresse e pico usam limites frouxos de propósito, porque o objetivo ali é achar o ponto de quebra, não reprovar o teste por ele existir.

## Como rodar

Pré-requisitos: [k6](https://grafana.com/docs/k6/latest/set-up/install-k6/) e Node.js.

Em um terminal, suba a API fictícia:

```powershell
node mock-api/server.js
```

Em outro terminal, rode um perfil:

```powershell
k6 run -e PERFIL=smoke k6/teste.js
```

Para uma validação rápida dos perfis longos, reduza as durações com `ESCALA` (por exemplo, 10% do tempo):

```powershell
k6 run -e PERFIL=carga -e ESCALA=0.1 k6/teste.js
```

O resumo de cada execução é gravado em `resultados/<perfil>.json`, que o `.gitignore` não versiona.

## Trava de segurança

Teste de carga contra um sistema que você não administra pode derrubá-lo e ser tratado como ataque. Por isso o alvo padrão é `http://127.0.0.1:3030`, e qualquer outro endereço faz o teste **parar antes da primeira requisição**, a menos que você confirme que tem autorização do responsável:

```powershell
k6 run -e BASE_URL=https://seu-ambiente -e CONFIRMO_AUTORIZACAO=sim k6/teste.js
```

Use isso só em ambiente seu ou com autorização por escrito.

## Resultados da validação local

Máquina de desenvolvimento, k6 v2.3.0, API fictícia com limite de 30 requisições simultâneas. Cada linha é **uma** execução, não uma média de várias.

| Perfil | Escala | Requisições | Falhas | p95 | Usuários (máx.) |
|---|---|---|---|---|---|
| smoke | completa (30 s) | 79 | 0,00% | 42 ms | 1 |
| carga | 20% da duração | 1.153 | 0,00% | 43 ms | 10 |
| estresse | 20% da duração | 11.539 | 7,32% | 92 ms | 200 |
| pico | 30% da duração | 7.570 | 3,36% | 93 ms | 150 |
| resistencia | 3% da duração | 1.450 | 0,00% | 43 ms | 10 |

### Exemplo de resultado (smoke, resumo gravado pelo teste)

```json
{
  "perfil": "smoke",
  "requisicoes": 79,
  "taxaFalha": 0,
  "duracaoMs": { "media": 30.21, "p95": 42.32, "p99": 42.89 },
  "usuariosVirtuaisMax": 1,
  "limites": "todos atendidos (falha < 1%, p95 < 400 ms, p99 < 800 ms, pedidos criados > 99%)"
}
```

O que isso mostra, e o que não mostra:

- Em carga e resistência a API fictícia respondeu sem falhas. Em estresse e pico ela começou a **recusar requisições** (503), e é isso que a taxa de falha reflete.
- A latência **não** explodiu no estresse. A API fictícia recusa com resposta imediata, então as respostas rejeitadas são rápidas e puxam o p95 para baixo. Num sistema real a leitura seria outra: olhe a taxa de falha junto com a latência, nunca só um dos dois.
- A resistência rodou só 3% da duração (cerca de 1 minuto). Ela **não** prova que não há degradação em 30 minutos. Para isso, rode sem `ESCALA`.
- Estresse e pico aprovaram porque os limites deles são frouxos. Não forcei uma reprovação por limite, então esse comportamento (código de saída diferente de zero) segue o que o k6 documenta e não foi exercitado aqui.

## Limitações

- O alvo é uma API fictícia. A latência e o ponto de recusa foram **definidos por mim** para dar o que medir, então os números não dizem nada sobre um sistema real.
- Os perfis longos (carga, estresse, pico e resistência) não foram executados na duração completa.
- O login roda uma vez (`setup()`) e o token é compartilhado entre os usuários virtuais, para o login não dominar a medição da jornada. Isso não mede o custo de autenticar a cada sessão.
- Sem integração contínua por enquanto. Os testes foram executados só localmente.
- Não há relatório HTML nem envio de métricas para um painel. O resumo é um JSON e um texto no terminal.

## Estrutura

```
mock-api/server.js
k6/config.js
k6/perfis.js
k6/teste.js
resultados/        (saída das execuções, não versionada)
```

## Licença

MIT. Veja [LICENSE](LICENSE).
