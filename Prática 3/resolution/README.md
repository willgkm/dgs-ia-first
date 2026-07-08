# Prática 3 — Fase de Governança e Validação · Entregas do **Desenvolvedor**

Resolução dos 2 exercícios do papel **Desenvolvedor** do Cenário-Âncora 3
([enunciado](../Cenário/cenario-3-exercicios-fase-governanca.md)).

Os arquivos `.ts` são escritos para serem colocados no starter repo da Prática 2
(`Prática 2 - V2/Anexo-D-starter-repo-novatech-assistant/novatech-assistant/`), nos
mesmos caminhos aqui espelhados. Eles seguem os padrões já usados nos arquivos
preenchidos do starter (`query/validator.ts`, `query/handler.ts`, `shared/errors.ts`,
`shared/logger.ts`): imports ESM com sufixo `.js`, Zod `.strict()`, `ValidationError`/
`isAppError`/`toClientBody`, `logger.child` (pino, nunca `console.log`).

## Entregas

| Exercício | Tópico | Raciocínio | Código |
|-----------|--------|-----------|--------|
| **3.1** — Structured output + verificações determinísticas | Harness Engineering | [exercicio-3.1-structured-output.md](./exercicio-3.1-structured-output.md) | [`src/services/response-validator.ts`](./src/services/response-validator.ts) |
| **3.2** — Revisão crítica de código gerado por IA | Revisão Crítica de Outputs de IA | [exercicio-3.2-revisao-feedback.md](./exercicio-3.2-revisao-feedback.md) | [`src/functions/feedback/`](./src/functions/feedback) (`handler.ts`, `validator.ts`, `index.ts`) |

## Estrutura

```
Prática 3/resolution/
├── README.md
├── exercicio-3.1-structured-output.md      # schema, código Copilot v1, code review, correções
├── exercicio-3.2-revisao-feedback.md       # revisão humana × Claude, comparação, walkthrough
└── src/
    ├── services/
    │   └── response-validator.ts           # Ex 3.1 (versão final corrigida)
    └── functions/feedback/
        ├── handler.ts                       # Ex 3.2 — lógica (sem app.http)
        ├── validator.ts                     # Ex 3.2 — schema Zod do feedback
        └── index.ts                         # Ex 3.2 — registro do trigger (mirror de query/index.ts)
```

## Observação de dependência

O Ex 3.2 usa `@azure/cosmos`, que **não** está no `package.json` do starter. Para
compilar/rodar de fato dentro do starter repo: `npm i @azure/cosmos` (detalhes no
markdown do 3.2). O `package.json` da Prática 2 **não** foi alterado.
