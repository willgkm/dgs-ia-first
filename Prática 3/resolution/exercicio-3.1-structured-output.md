# Exercício 3.1 — Structured output e verificações determinísticas

> **Papel:** Desenvolvedor · **Tópico:** Harness Engineering
> **Entregável:** o schema Zod, o código do `response-validator`, e o code review com as correções.
> **Código final:** [`src/services/response-validator.ts`](./src/services/response-validator.ts)

## 1. O problema que este módulo resolve

Hoje as respostas do assistente são **texto livre**. Nada garante que a fonte
(`source_document`) venha preenchida, e nada impede o modelo de afirmar algo que
viola uma regra de negócio (ex.: dizer que carga perigosa pode ser devolvida).

O prompt *pede* esses comportamentos, mas o prompt é **probabilístico** — o modelo
pode esquecer ou alucinar. Este módulo é a camada **determinística** do harness:
o que o prompt tenta garantir por instrução, o código garante por verificação.

| Camada | Natureza | Garante |
|--------|----------|---------|
| Prompt / system prompt | Probabilística | "peça" ao modelo o formato e as regras |
| `response-validator.ts` | Determinística | **rejeita** o que não seguir formato/regra |

## 2. Schema Zod do structured output (Copilot → passos 1 e 2)

Formato que a resposta DEVE seguir: `{ answer, source_document, confidence_score }`,
validado com Zod. Se não bate com o formato, rejeita-se **antes** de checar conteúdo.

```typescript
export const assistantResponseSchema = z
  .object({
    answer: z.string().trim().min(1),
    source_document: z.string().trim().min(1), // Guardrail 1 embutido no schema
    confidence_score: z.number().min(0).max(1),
  })
  .strict();
```

Decisão de design: `confidence_score` numérico (0..1) por ser comparável contra um
threshold (usado no ponto de HITL). Uma variante categórica (`"Alta"|"Media"|"Baixa"`,
como aparece nas respostas de staging) também seria válida — trocar por `z.enum([...])`.

## 3. Código que o Copilot gerou (versão 1 — com problemas)

```typescript
// response-validator.ts — gerado pelo Copilot (v1)
import { z } from "zod";

const schema = z.object({
  answer: z.string(),
  source_document: z.string(),
  confidence_score: z.number(),
});

export function validateResponse(raw: any) {
  const data = schema.parse(raw);

  // guardrail carga perigosa
  if (data.answer.includes("carga perigosa") && data.answer.includes("devolução")) {
    console.log("resposta suspeita");
  }

  return data;
}
```

## 4. Code review (Claude) — problemas reais identificados

### Problema A — o schema aceita campos extras e campos vazios
`z.object({...})` sem `.strict()` **ignora** chaves desconhecidas: se o modelo
inventar `{ ..., internalNotes: "..." }`, passa. Pior: `z.string()` aceita `""`,
então uma `source_document` vazia satisfaz o "guardrail 1" no papel mas não no efeito.
- **Correção:** `.strict()` + `.trim().min(1)` em `answer` e `source_document`.
  Assim o guardrail 1 (fonte obrigatória) fica **embutido no schema**.

### Problema B — o guardrail 2 só loga, não bloqueia (e o matching é ingênuo)
Três defeitos numa linha:
1. `console.log("resposta suspeita")` **não impede** a resposta de seguir — o
   critério do exercício exige **bloquear**, não apenas logar. (Também viola o
   AGENTS.md: `console.log` proibido, usar pino.)
2. `includes("carga perigosa")` não cobre `"Carga Perigosa"`, `"cargas perigosas"`
   nem `"carga perigosa"` sem acento — caixa, plural e acentuação escapam.
3. **Não distingue afirmação de negação.** A resposta correta ("Não, carga perigosa
   **não** pode ser devolvida") contém as duas palavras e seria marcada como suspeita,
   enquanto a intenção é bloquear justamente a **afirmação** de que a devolução é possível.
- **Correção:** normalizar (minúsculo + remover acentos), casar por radical
  (`/carga(s)? perigosa(s)?/`, `/devolv|devoluca/`), e **só bloquear** quando há
  afirmação (`pode|é possível|sim|permitido...`) **e não** há negação
  (`nao|nunca|proibido...`). Em bloqueio, retorna a resposta padrão segura.

### Problema C (bônus) — `parse` lança e o retorno não é seguro
`schema.parse` **lança** em input inválido; sem try/catch isso vira um 500 que vaza
stack. E `validateResponse` retornava os dados crus, sem sinalizar sucesso/falha.
- **Correção:** `safeParse` + retorno como **união discriminada**
  `{ ok: true; data } | { ok: false; safeResponse; reason }`, forçando o chamador a
  tratar a falha. Nunca lança.

## 5. Como a versão final atende aos critérios de avaliação

| Critério | Onde |
|----------|------|
| Schema de structured output válido e usa Zod corretamente | `assistantResponseSchema` com `.strict()` |
| Os 2 guardrails **bloqueiam** (não só logam) | ambos retornam `{ ok: false, safeResponse }` |
| Code review identifica problemas reais | Problemas A, B, C acima (todos presentes na v1) |
| Distinção prompt (probabilístico) × código (determinístico) | seção 1 + comentário de cabeçalho do arquivo |

Ponto extra do harness: `confidence_score < LOW_CONFIDENCE_THRESHOLD` marca
`low_confidence`, que é o gancho para o **human-in-the-loop** (respostas de baixa
confiança sobre temas sensíveis passam por revisão humana antes do atendente).
