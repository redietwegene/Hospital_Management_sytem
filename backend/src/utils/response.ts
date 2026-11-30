import { Response } from "express";
import { PageMeta } from "./pagination.js";

export const ok = <T>(res: Response, data: T, status = 200) => res.status(status).json({ data });

export const created = <T>(res: Response, data: T) => ok(res, data, 201);

export const paginated = <T>(res: Response, data: T[], meta: PageMeta) => res.status(200).json({ data, meta });

export const noContent = (res: Response) => res.status(204).end();
