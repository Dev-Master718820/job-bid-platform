import "dotenv/config";
import { createApp } from "./app.js";
import { readEnv } from "./config/env.js";

const env = readEnv(process.env);
const { app, logger } = createApp(env);
const server = app.listen(env.port, () =>
  logger.info(
    { port: env.port, supabaseOrigin: new URL(env.url).origin },
    "Job Bid API listening",
  ),
);
server.on("error", (error: NodeJS.ErrnoException) => {
  logger.error({ code: error.code }, "API server could not start");
  process.exitCode = 1;
});

function shutdown(signal: string) {
  logger.info({ signal }, "Shutting down");
  const force = setTimeout(() => server.closeAllConnections(), 10_000).unref();
  server.close((error) => {
    clearTimeout(force);
    if (error) process.exitCode = 1;
  });
}
process.once("SIGTERM", () => shutdown("SIGTERM"));
process.once("SIGINT", () => shutdown("SIGINT"));
