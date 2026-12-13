import cors from "cors";
import express from "express";
import { rateLimit } from "express-rate-limit";
import helmet from "helmet";
import pino from "pino";
import { pinoHttp } from "pino-http";
import swagger from "swagger-ui-express";
import type { Env } from "./config/env.js";
import { createSupabaseAccess } from "./config/supabase.js";
import type { SupabaseAccess } from "./config/supabase.js";
import { endpointBinder } from "./controllers/endpoints.js";
import type { EndpointInfo } from "./controllers/endpoints.js";
import { openApi } from "./docs/openapi.js";
import { authenticate } from "./middlewares/access.js";
import { registerAdmin } from "./routes/admin.js";
import { registerResumeGenerator } from "./routes/resume-generator.js";
import { registerWorkspace } from "./routes/workspace.js";
import { errorHandler, forbidden, notFound } from "./utils/http.js";

export function createApp(env: Env, supabase?: SupabaseAccess) {
  const app = express();
  const logger = pino({ level: env.logLevel });
  app.disable("x-powered-by");
  if (env.trustProxyHops) app.set("trust proxy", env.trustProxyHops);
  app.use(
    pinoHttp({
      logger,
      quietReqLogger: true,
      quietResLogger: true,
      serializers: {
        req: (request) => ({
          id: request.id,
          method: request.method,
          path: request.url?.split("?")[0],
        }),
        res: (response) => ({ statusCode: response.statusCode }),
        err: (error) => ({ type: error.type }),
      },
    }),
  );
  app.use(helmet({ strictTransportSecurity: env.nodeEnv === "production" }));
  app.use(
    cors({
      origin(origin, callback) {
        if (!origin || env.frontendOrigins.includes(origin))
          callback(null, true);
        else callback(forbidden("This origin is not allowed."));
      },
      allowedHeaders: ["Authorization", "Content-Type"],
      methods: ["GET", "POST", "PATCH", "DELETE", "OPTIONS"],
    }),
  );
  app.use(
    rateLimit({
      windowMs: 60_000,
      limit: 240,
      standardHeaders: "draft-8",
      legacyHeaders: false,
      handler: (_req, res) =>
        res.status(429).json({
          success: false,
          error: {
            code: "RATE_LIMITED",
            message: "Too many requests. Try again soon.",
          },
        }),
    }),
  );
  app.use(express.json({ limit: "256kb" }));
  app.get("/health", (_req, res) =>
    res.json({ success: true, data: { status: "ok" } }),
  );

  const router = express.Router();
  const definitions: EndpointInfo[] = [];
  const register = endpointBinder(router, definitions);
  registerWorkspace(register);
  registerAdmin(register);
  registerResumeGenerator(register, env);
  app.use(
    "/api/v1",
    authenticate(supabase ?? createSupabaseAccess(env, logger)),
    router,
  );

  if (env.nodeEnv !== "production") {
    const spec = openApi(definitions);
    app.get("/api-docs/openapi.json", (_req, res) => res.json(spec));
    app.use(
      "/api-docs",
      swagger.serve,
      swagger.setup(spec, { swaggerOptions: { validatorUrl: null } }),
    );
  }

  app.use((_request, _response, next) => next(notFound("Endpoint")));
  app.use(errorHandler);
  return { app, logger };
}
