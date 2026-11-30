import { NextFunction, Request, Response } from "express";
import { z } from "zod";

interface RequestSchemas {
  body?: z.ZodType;
  query?: z.ZodType;
  params?: z.ZodType;
}

// Replaces body/query/params with the parsed values (coerced, defaults applied, unknown keys stripped).
// A ZodError is turned into a 400 response by the error middleware.
export const validate =
  (schemas: RequestSchemas) =>
  (req: Request, _res: Response, next: NextFunction) => {
    if (schemas.params) req.params = schemas.params.parse(req.params) as Request["params"];
    if (schemas.query) {
      // req.query is a getter in Express 5, so it has to be redefined rather than assigned.
      Object.defineProperty(req, "query", { value: schemas.query.parse(req.query), writable: true });
    }
    if (schemas.body) req.body = schemas.body.parse(req.body ?? {});
    next();
  };

export const idParamSchema = z.object({ id: z.uuid() });
