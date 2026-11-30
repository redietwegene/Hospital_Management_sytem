import { randomUUID } from "node:crypto";
import { NextFunction, Request, Response } from "express";
import { runWithContext } from "../utils/request-context.js";

const REQUEST_ID_PATTERN = /^[A-Za-z0-9._-]{1,64}$/;

export const requestContext = (req: Request, res: Response, next: NextFunction) => {
  const incoming = req.header("x-request-id");
  const requestId = incoming && REQUEST_ID_PATTERN.test(incoming) ? incoming : randomUUID();

  req.requestId = requestId;
  res.setHeader("X-Request-Id", requestId);

  runWithContext({ requestId, ip: req.ip, userAgent: req.header("user-agent") }, next);
};
