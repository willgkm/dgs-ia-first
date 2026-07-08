// HTTP trigger do feedback endpoint (Ex. 3.2) — lógica do handler (sem registro).
// Versão reescrita do módulo gerado pelo Copilot, corrigindo as violações do AGENTS.md:
//   • `as any`                → parseFeedbackRequest (Zod .strict) em ./validator.ts
//   • console.log             → logger (pino) estruturado
//   • attendantEmail logado   → NUNCA logado (dado pessoal); só metadados não-PII
//   • require('@azure/cosmos') → import estático no topo
//   • cliente recriado/request → singleton no escopo do módulo
//   • sem tratamento de erro   → try/catch com isAppError/toClientBody
//
// O registro do trigger fica em ./index.ts, para importar esta lógica em testes
// sem disparar app.http no load (mesmo padrão de query/handler.ts + query/index.ts).
//
// NOTA DE DEPENDÊNCIA: `@azure/cosmos` ainda NÃO está no package.json do starter.
// Antes de subir este código, adicionar:  npm i @azure/cosmos

import type { HttpRequest, HttpResponseInit, InvocationContext } from "@azure/functions";
import { CosmosClient } from "@azure/cosmos";
import { parseFeedbackRequest } from "./validator.js";
import { isAppError } from "../../shared/errors.js";
import { logger } from "../../shared/logger.js";

const log = logger.child({ route: "feedback" });

// Cliente Cosmos instanciado UMA vez no load do módulo (não por request).
// A connection string vem do ambiente; a ausência é detectada no boot, não em runtime.
const connectionString = process.env.COSMOS_CONNECTION_STRING;
if (!connectionString) {
  // Falha explícita na inicialização — melhor do que um erro obscuro no 1º request.
  throw new Error("COSMOS_CONNECTION_STRING não configurada.");
}
const container = new CosmosClient(connectionString)
  .database("novatech")
  .container("feedbacks");

export async function feedbackHandler(
  request: HttpRequest,
  context: InvocationContext,
): Promise<HttpResponseInit> {
  const reqLog = log.child({ requestId: context.invocationId });

  // 1) Parse do corpo. JSON malformado é distinto de "campo inválido".
  let rawBody: unknown;
  try {
    rawBody = await request.json();
  } catch {
    reqLog.warn({ code: "INVALID_JSON" }, "corpo da requisição não é JSON válido");
    return {
      status: 400,
      jsonBody: { code: "INVALID_JSON", message: "O corpo da requisição não é um JSON válido." },
    };
  }

  // 2) Validação + persistência.
  try {
    const feedback = parseFeedbackRequest(rawBody);

    // Log SEM PII: nunca o e-mail. Só metadados úteis para diagnóstico.
    reqLog.info(
      { queryId: feedback.queryId, rating: feedback.rating, hasComment: Boolean(feedback.comment) },
      "feedback recebido",
    );

    await container.items.create({
      ...feedback,
      timestamp: new Date().toISOString(),
    });

    return { status: 201, jsonBody: { code: "CREATED", message: "Feedback registrado." } };
  } catch (err: unknown) {
    if (isAppError(err)) {
      reqLog.warn({ code: err.code, status: err.statusCode }, "feedback rejeitado");
      return { status: err.statusCode, jsonBody: err.toClientBody() };
    }
    // Erro inesperado (ex.: falha do Cosmos): loga internamente, responde genérico.
    reqLog.error({ err: String(err) }, "erro inesperado ao registrar feedback");
    return {
      status: 500,
      jsonBody: { code: "INTERNAL_ERROR", message: "Erro interno ao registrar o feedback." },
    };
  }
}
