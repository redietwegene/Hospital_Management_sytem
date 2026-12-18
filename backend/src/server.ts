import app from "./app.js";
import { prisma } from "./config/database.js";
import { env } from "./config/env.js";
import { logger } from "./config/logger.js";
import { startSmsWorker } from "./modules/notifications/notifications.service.js";

const server = app.listen(env.PORT, () => {
  logger.info(`HMS API listening on port ${env.PORT}`);
});

// Sends queued SMS messages in the background.
const stopSmsWorker = startSmsWorker();

const shutdown = (signal: string) => {
  logger.info(`${signal} received, shutting down`);
  stopSmsWorker();
  server.close(async () => {
    await prisma.$disconnect();
    process.exit(0);
  });
  // Force exit if open connections keep the server alive.
  setTimeout(() => process.exit(1), 10_000).unref();
};

process.on("SIGINT", () => shutdown("SIGINT"));
process.on("SIGTERM", () => shutdown("SIGTERM"));
