// Validação de input do feedback endpoint (Ex. 3.2 — reescrita conforme AGENTS.md).
// Substitui o `as any` do módulo gerado pelo Copilot por um schema Zod .strict().
// Segue o mesmo padrão de query/validator.ts: safeParse → ValidationError (400).

import { z } from "zod";
import { ValidationError } from "../../shared/errors.js";

/** Limite de tamanho do comentário livre (proteção de custo/abuso). */
export const MAX_COMMENT_LENGTH = 2000;

const feedbackRequestSchema = z
  .object({
    queryId: z
      .string({ required_error: "O campo 'queryId' é obrigatório." })
      .trim()
      .min(1, "queryId não pode ser vazio.")
      .max(200),
    rating: z
      .number({ required_error: "O campo 'rating' é obrigatório." })
      .int("rating deve ser um inteiro.")
      .min(1, "rating deve estar entre 1 e 5.")
      .max(5, "rating deve estar entre 1 e 5."),
    comment: z.string().trim().max(MAX_COMMENT_LENGTH).optional(),
    // Validado como e-mail, mas tratado como DADO PESSOAL: nunca é logado (ver handler).
    attendantEmail: z
      .string({ required_error: "O campo 'attendantEmail' é obrigatório." })
      .trim()
      .email("attendantEmail deve ser um e-mail válido."),
  })
  .strict(); // rejeita campos desconhecidos

/** Corpo validado do POST /api/feedback. */
export type FeedbackRequest = z.infer<typeof feedbackRequestSchema>;

/**
 * Valida e normaliza o corpo da request. Lança ValidationError (400) em entrada inválida.
 */
export function parseFeedbackRequest(body: unknown): FeedbackRequest {
  const result = feedbackRequestSchema.safeParse(body);
  if (!result.success) {
    const issues = result.error.issues.map((i) => ({
      path: i.path.join(".") || "(root)",
      message: i.message,
    }));
    throw new ValidationError("Falha na validação do feedback.", issues);
  }
  return result.data;
}
