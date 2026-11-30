import { NextFunction, Request, Response } from "express";
import { ZodError } from "zod";
import { logger } from "../config/logger.js";
import { Prisma } from "../generated/prisma/client.js";
import { AppError, ErrorDetail } from "../utils/errors.js";

const send = (res: Response, req: Request, status: number, code: string, message: string, details?: ErrorDetail[]) =>
  res.status(status).json({ error: { code, message, details, requestId: req.requestId } });

export const errorHandler = (err: unknown, req: Request, res: Response, _next: NextFunction) => {
  if (err instanceof AppError) {
    return send(res, req, err.status, err.code, err.message, err.details);
  }

  if (err instanceof ZodError) {
    const details = err.issues.map((issue) => ({
      field: issue.path.join("."),
      code: issue.code.toUpperCase(),
      message: issue.message,
    }));
    return send(res, req, 400, "VALIDATION_ERROR", "The request contains invalid data", details);
  }

  if (err instanceof Prisma.PrismaClientKnownRequestError) {
    if (err.code === "P2002") {
      return send(res, req, 409, "DUPLICATE", "A record with the same unique value already exists");
    }
    if (err.code === "P2025") {
      return send(res, req, 404, "NOT_FOUND", "Record not found");
    }
  }

  // Malformed JSON body from express.json()
  if (typeof err === "object" && err !== null && (err as { type?: string }).type === "entity.parse.failed") {
    return send(res, req, 400, "INVALID_JSON", "Request body is not valid JSON");
  }

  logger.error({ err, requestId: req.requestId }, "Unhandled error");
  return send(res, req, 500, "INTERNAL_ERROR", "An unexpected error occurred");
};
