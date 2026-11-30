import cookieParser from "cookie-parser";
import cors from "cors";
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

// Behind Nginx in production deployments.
app.set("trust proxy", "loopback");
app.disable("x-powered-by");

app.use(requestContext);
app.use(pinoHttp({ logger, genReqId: (req) => (req as express.Request).requestId }));
app.use(helmet());
app.use(cors({ origin: env.CORS_ORIGINS, credentials: true }));
app.use(express.json({ limit: "1mb" }));
app.use(cookieParser());

app.use("/api", routes);
app.use(notFoundHandler);
app.use(errorHandler);

export default app;
