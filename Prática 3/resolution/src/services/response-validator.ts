// Structured output + verificações determinísticas do assistente (Ex. 3.1).
//
// Papel deste módulo no harness (camada Guardrails / Verification loops):
// o PROMPT pede ao modelo para responder em JSON e respeitar as regras de produto,
// mas isso é PROBABILÍSTICO — o modelo pode esquecer a fonte ou afirmar algo proibido.
// Este arquivo é a rede DETERMINÍSTICA: valida o formato com Zod e aplica 2 guardrails
// em código. Em qualquer falha, registra o motivo e devolve uma resposta padrão segura
// (fail-safe), em vez de deixar passar uma resposta não confiável.
//
// Padrões do projeto (AGENTS.md): TS strict, Zod com .strict() para input,
// pino via logger.child (nunca console.log), imports estáticos no topo.

import { z } from "zod";
import { logger } from "../shared/logger.js";

const log = logger.child({ module: "response-validator" });

/** Confiança mínima aceitável antes de sugerir revisão humana (HITL). */
export const LOW_CONFIDENCE_THRESHOLD = 0.5;

/**
 * Schema do structured output que o modelo DEVE seguir.
 * `.strict()` rejeita campos extras — se o modelo "inventar" chaves fora do
 * contrato, a resposta é rejeitada antes de qualquer checagem de conteúdo.
 *
 * Nota de design: usamos `confidence_score` numérico (0..1) por ser comparável
 * contra thresholds (ver HITL). Uma variante categórica ("Alta"|"Media"|"Baixa")
 * também seria válida; bastaria trocar o campo por z.enum([...]).
 */
export const assistantResponseSchema = z
  .object({
    answer: z
      .string({ required_error: "O campo 'answer' é obrigatório." })
      .trim()
      .min(1, "A resposta não pode ser vazia."),
    // Guardrail 1 embutido no schema: source_document obrigatório e não-vazio.
    source_document: z
      .string({ required_error: "O campo 'source_document' é obrigatório." })
      .trim()
      .min(1, "Toda resposta DEVE citar um documento-fonte."),
    confidence_score: z
      .number({ required_error: "O campo 'confidence_score' é obrigatório." })
      .min(0, "confidence_score deve estar entre 0 e 1.")
      .max(1, "confidence_score deve estar entre 0 e 1."),
  })
  .strict(); // rejeita campos desconhecidos

export type AssistantResponse = z.infer<typeof assistantResponseSchema>;

/** Resultado da validação: união discriminada — o chamador é obrigado a checar `ok`. */
export type ValidationResult =
  | { ok: true; data: AssistantResponse; low_confidence: boolean }
  | { ok: false; safeResponse: AssistantResponse; reason: string };

/** Resposta padrão segura devolvida em qualquer falha de validação/guardrail. */
function buildSafeResponse(): AssistantResponse {
  return {
    answer:
      "Não foi possível validar a resposta automaticamente. " +
      "Encaminhe a pergunta ao supervisor para revisão humana.",
    source_document: "SISTEMA:validacao-falhou",
    confidence_score: 0,
  };
}

/**
 * Normaliza texto para comparação determinística: minúsculas + remoção de acentos.
 * Isso torna a detecção de "carga perigosa"/"devolução" robusta a "Carga Perigosa",
 * "devoluçao", "DEVOLVER" etc. (o regex ingênuo do rascunho não cobria isso).
 */
function normalize(text: string): string {
  return text
    .toLowerCase()
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, ""); // remove marcas de acentuacao combinantes
}

// Detecção baseada em radicais tolerantes a variações morfológicas/acentuação.
const MENTIONS_DANGEROUS_CARGO = /carga(s)?\s+perigosa(s)?/;
const MENTIONS_RETURN = /devolv|devoluca/; // devolver, devolução, devolvível...
// Padrões abaixo assumem texto JÁ normalizado (minúsculo, sem acento).
// Afirmação de que a devolução É possível (o que a POL-001 §3.2 proíbe para classes 1–6).
const AFFIRMS_POSSIBLE = /\b(pode|podem|e possivel|sim|permitid|autorizad|aceit)/;
// Negação explícita, que é a resposta correta e NÃO deve ser bloqueada.
const HAS_NEGATION = /\b(nao|nunca|proibid|impossivel|nenhum)/;

/**
 * Valida uma resposta bruta do modelo e aplica os guardrails determinísticos.
 *
 * @param raw resposta do modelo (JSON já parseado, tipo desconhecido).
 * @returns ValidationResult — nunca lança; em falha devolve resposta padrão segura.
 */
export function validateResponse(raw: unknown): ValidationResult {
  // 1) Structured output: o formato precede o conteúdo. Se não bate, rejeita.
  //    Guardrail 1 (source_document obrigatório) já é aplicado aqui pelo schema.
  const parsed = assistantResponseSchema.safeParse(raw);
  if (!parsed.success) {
    const issues = parsed.error.issues.map((i) => `${i.path.join(".") || "(root)"}: ${i.message}`);
    log.warn({ code: "SCHEMA_INVALID", issues }, "resposta rejeitada: formato inválido");
    return { ok: false, safeResponse: buildSafeResponse(), reason: "SCHEMA_INVALID" };
  }

  const data = parsed.data;
  const answerNorm = normalize(data.answer);

  // 2) Guardrail 2 (POL-001 §3.2): resposta que fala de carga perigosa + devolução
  //    DEVE conter a negativa. Se afirma que a devolução é possível (e não nega),
  //    bloqueia — cargas perigosas classes 1–6 ANTT não são devolvíveis.
  const talksAboutDangerousReturn =
    MENTIONS_DANGEROUS_CARGO.test(answerNorm) && MENTIONS_RETURN.test(answerNorm);
  if (talksAboutDangerousReturn && AFFIRMS_POSSIBLE.test(answerNorm) && !HAS_NEGATION.test(answerNorm)) {
    log.warn(
      { code: "GUARDRAIL_DANGEROUS_CARGO", source: data.source_document },
      "resposta bloqueada: afirma devolução de carga perigosa (viola POL-001 §3.2)",
    );
    return { ok: false, safeResponse: buildSafeResponse(), reason: "GUARDRAIL_DANGEROUS_CARGO" };
  }

  // 3) HITL: confiança baixa não bloqueia, mas sinaliza revisão humana ao chamador.
  const low_confidence = data.confidence_score < LOW_CONFIDENCE_THRESHOLD;
  if (low_confidence) {
    log.info({ confidence: data.confidence_score }, "resposta de baixa confiança — sugerir HITL");
  }

  return { ok: true, data, low_confidence };
}
