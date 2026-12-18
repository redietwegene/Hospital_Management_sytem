import { Request, Response } from "express";
import { ok } from "../../utils/response.js";
import { notificationsService } from "./notifications.service.js";
import { GatewayInput, OutboxQuery, TemplatesInput, TestSmsInput } from "./notifications.validation.js";

export const notificationsController = {
  getGateway: async (_req: Request, res: Response) => ok(res, await notificationsService.getGateway()),
  saveGateway: async (req: Request, res: Response) => ok(res, await notificationsService.saveGateway(req.user!, req.body as GatewayInput)),
  getTemplates: async (_req: Request, res: Response) => ok(res, await notificationsService.getTemplates()),
  saveTemplates: async (req: Request, res: Response) => ok(res, await notificationsService.saveTemplates(req.user!, req.body as TemplatesInput)),
  sendTest: async (req: Request, res: Response) => ok(res, await notificationsService.sendTest(req.user!, req.body as TestSmsInput)),
  outbox: async (req: Request, res: Response) => ok(res, await notificationsService.outbox(req.query as unknown as OutboxQuery)),
  retry: async (req: Request<{ id: string }>, res: Response) => ok(res, await notificationsService.retry(req.params.id)),
};
