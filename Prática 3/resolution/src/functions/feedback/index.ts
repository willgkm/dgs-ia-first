// Registro do trigger HTTP do feedback endpoint (Azure Functions v4).
// Separado de handler.ts para que importar a lógica em testes não dispare o
// registro no load. Este é o módulo que o host das Functions carrega.
// Mesmo padrão de src/functions/query/index.ts.

import { app } from "@azure/functions";
import { feedbackHandler } from "./handler.js";

app.http("feedback", {
  methods: ["POST"],
  authLevel: "function",
  route: "feedback",
  handler: feedbackHandler,
});
