import cookieParser from "cookie-parser";
import cors from "cors";
import { existsSync } from "node:fs";
import { join, resolve } from "node:path";
import express from "express";
import helmet from "helmet";
import { pinoHttp } from "pino-http";
import { env } from "./config/env.js";
import { logger } from "./config/logger.js";
import { errorHandler } from "./middleware/error.middleware.js";
import { notFoundHandler } from "./middleware/not-found.middleware.js";
import { requestContext } from "./middleware/request-context.middleware.js";
import routes from "./routes/index.js";

const app = express();

// Behind a proxy in production (Nginx, Render…): needed for the real client IP in the audit log.
app.set("trust proxy", /^\d+$/.test(env.TRUST_PROXY) ? Number(env.TRUST_PROXY) : env.TRUST_PROXY);
app.disable("x-powered-by");

app.use(requestContext);
app.use(pinoHttp({ logger, genReqId: (req) => (req as express.Request).requestId }));
app.use(helmet());
app.use(cors({ origin: env.CORS_ORIGINS, credentials: true }));
app.use(express.json({ limit: "1mb" }));
app.use(cookieParser());

app.use("/api", routes);

// The built frontend, when present: its files, and index.html for every other page address
// (the app does its own routing). Unknown /api paths still get the JSON 404 below.
const frontendDist = env.FRONTEND_DIST ? resolve(env.FRONTEND_DIST) : join(import.meta.dirname, "../../frontend/dist");
if (existsSync(join(frontendDist, "index.html"))) {
  // Hashed asset files never change: cache them for a year; index.html is always re-checked.
  app.use("/assets", express.static(join(frontendDist, "assets"), { immutable: true, maxAge: "1y" }));
  app.use(express.static(frontendDist, { index: false, maxAge: 0 }));
  app.get(/^(?!\/api(\/|$)).*/, (_req, res) => res.sendFile(join(frontendDist, "index.html")));
}

app.use(notFoundHandler);
app.use(errorHandler);

export default app;
