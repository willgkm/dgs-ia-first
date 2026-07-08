# Exercício 3.2 — Revisão crítica de código gerado por IA

> **Papel:** Desenvolvedor · **Tópico:** Revisão Crítica de Outputs de IA
> **Entregável:** minha revisão, a revisão do Claude, a comparação, e o código reescrito.
> **Código reescrito:** [`handler.ts`](./src/functions/feedback/handler.ts) ·
> [`validator.ts`](./src/functions/feedback/validator.ts) ·
> [`index.ts`](./src/functions/feedback/index.ts)

O Copilot gerou o módulo de feedback abaixo. O Tech Lead pediu revisão antes do merge,
contra o **AGENTS.md** (resumo): *TS strict; Zod para validação de input; pino para
logging (nunca `console.log`); nunca logar dados pessoais (e-mail, nome); imports
estáticos no topo (nunca `require` dinâmico).*

## 1. Minha revisão (antes do Claude)

| # | Problema | Classificação |
|---|----------|---------------|
| 1 | `await request.json() as any` — sem validação, `body.rating` pode ser string, objeto, faltar | **Violação AGENTS.md** (Zod) + **bug potencial** |
| 2 | `console.log('Feedback recebido:', ...)` | **Violação AGENTS.md** (usar pino) |
| 3 | `attendantEmail` incluído no objeto logado | **Segurança / PII** — e-mail é dado pessoal |
| 4 | `const { CosmosClient } = require('@azure/cosmos')` dentro do handler | **Violação AGENTS.md** (import estático no topo) |
| 5 | Cliente Cosmos criado a **cada** request | **Bug de performance** (conexão por chamada) |
| 6 | Sem `try/catch` — falha do Cosmos vira 500 com stack vazada | **Segurança / bug** |

## 2. Revisão do Claude (segundo revisor)

O Claude confirmou os 6 pontos e acrescentou:

| # | Problema | Classificação |
|---|----------|---------------|
| 7 | Schema (quando adicionado) precisa de `.strict()` — senão aceita campos extras arbitrários gravados no Cosmos | **Bug potencial** |
| 8 | `return { status: 200, body: 'OK' }` — texto puro, sem contrato JSON; criação deveria ser **201** | **Qualidade de API** |
| 9 | `@azure/cosmos` não está no `package.json` do starter — o `require` mascara isso em tempo de compilação | **Bug de build** |
| 10 | Registro `app.http` no mesmo arquivo da lógica → impede testar o handler sem disparar o trigger (contraria a convenção de `query/index.ts`) | **Testabilidade / consistência** |

## 3. Comparação humano × Claude (honesta)

- **Concordância total** nos 4 problemas exigidos pelo critério de avaliação
  (`as any` sem Zod, `console.log`, `require` dinâmico, `attendantEmail` logado).
- **Eu não tinha listado:** o `.strict()` (#7), o status 201 vs `body: 'OK'` (#8),
  e a separação registro/lógica (#10). O #10 só ficou óbvio ao comparar com o padrão
  já existente em `query/index.ts` — o Claude puxou o contexto do repositório.
- **O Claude não "inventou" problemas:** todos os 4 extras são verificáveis contra o
  AGENTS.md ou contra o código existente. Nenhum falso positivo.
- Eu havia pegado #5 e #6 (performance e erro), que não estão na lista mínima do
  critério mas são reais — ou seja, a revisão humana também agregou.

## 4. Código reescrito (conforme AGENTS.md)

Dividido em 3 arquivos, seguindo o padrão do `query/`:

- **`validator.ts`** — schema Zod `.strict()` (`queryId`, `rating` inteiro 1–5,
  `comment?`, `attendantEmail` validado como e-mail). `parseFeedbackRequest` lança
  `ValidationError` (400), igual a `parseQueryRequest`. → resolve #1, #7.
- **`handler.ts`** — só a lógica (sem `app.http`):
  - imports **estáticos** no topo, incluindo `CosmosClient` → resolve #4.
  - `logger.child({ route: "feedback" })`; loga **só** `queryId`, `rating`,
    `hasComment` — **nunca** o e-mail → resolve #2, #3.
  - cliente Cosmos instanciado **uma vez** no escopo do módulo, com connection string
    do ambiente e falha explícita no boot se ausente → resolve #5.
  - `try/catch` com `isAppError`/`toClientBody`, respostas JSON estruturadas,
    **201** na criação, 400/500 sem vazar stack → resolve #6, #8.
- **`index.ts`** — registro do `app.http` isolado → resolve #10.

### Sobre a PII (#3) — defesa em profundidade

A defesa **primária** é não logar o e-mail (o handler nunca o coloca no objeto de log).
Como reforço, o `redact` do pino em `shared/logger.ts` hoje cobre só
`authorization`/`apiKey` — dá para estender os `paths` com `*.attendantEmail`/`*.email`
para que, mesmo que alguém logue o objeto inteiro no futuro, o valor saia `[REDACTED]`.

### Nota de dependência (#9)

`@azure/cosmos` **não** está no `package.json` do starter (só `@azure/functions`,
`pino`, `zod`). O código usa import estático correto; antes do merge é preciso:

```bash
npm i @azure/cosmos
```

Não alterei o `package.json` da Prática 2 — a entrega é o código + esta observação.

## 5. Atendimento aos critérios de avaliação

| Critério | Status |
|----------|--------|
| Identifica `as any` sem Zod, `console.log`, `require` dinâmico, `attendantEmail` logado | ✅ pontos #1–#4 |
| Comparação humano × Claude é honesta | ✅ seção 3 (concordâncias e o que cada um agregou) |
| Código reescrito resolve os problemas e segue o AGENTS.md | ✅ seção 4 (mapa problema→correção) |
