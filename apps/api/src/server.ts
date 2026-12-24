import Fastify from "fastify";
import { assertEncryptionKey } from "@bother-me-not/db";
import { registerRawBody } from "./plugins/raw-body.js";
import { registerAuth } from "./plugins/auth.js";
import { registerAuthRoutes } from "./routes/auth/auth.routes.js";
import { registerErrorHandler } from "./plugins/error-handler.js"; 
import { registerProjectRoutes } from "./routes/projects/projects.routes.js";
import { registerAiConfigRoutes } from "./routes/projects/ai-config.routes.js";
import { registerConnectionRoutes } from "./routes/projects/connections.routes.js";
import { registerSignalRoutes } from "./routes/projects/signals.routes.js";
import { registerNotificationChannelRoutes } from "./routes/projects/notification.routes.js";
import { registerDeliveryRoutes } from "./routes/projects/deliveries.routes.js";
import { registerProjectContextRoutes } from "./routes/projects/context.routes.js";
import { registerRuleRoutes } from "./routes/projects/rules.routes.js";
import { registerGithubAppSetupRoute } from "./routes/github-app/setup.routes.js";
import { registerGithubAppWebhookRoute } from "./routes/github-app/webhook.routes.js";



async function main() {

  assertEncryptionKey();

  const app = Fastify({ logger: true });
  await registerErrorHandler(app);
  
  app.get("/health", async () => ({ status: "ok" }));
  
  await registerRawBody(app);
  await registerAuth(app);
  await registerAuthRoutes(app);
  await registerProjectRoutes(app);
  await registerAiConfigRoutes(app);
  await registerConnectionRoutes(app);
  await registerSignalRoutes(app);
  await registerNotificationChannelRoutes(app);
  await registerDeliveryRoutes(app);
  await registerProjectContextRoutes(app);
  await registerRuleRoutes(app);
  await registerGithubAppSetupRoute(app);
  await registerGithubAppWebhookRoute(app);

  const port = Number(process.env.PORT ?? 3000);

  await app.listen({ port, host: "0.0.0.0" });
}

main().catch((err) => {
  console.error("Failed to start server:", err);
  process.exit(1);
});
