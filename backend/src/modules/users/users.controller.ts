import { Request, Response } from "express";
import { created, noContent, ok, paginated } from "../../utils/response.js";
import { usersService } from "./users.service.js";
import {
  CreateRoleInput,
  CreateUserInput,
  ListUsersQuery,
  ResetPasswordInput,
  UpdateRoleInput,
  UpdateUserInput,
} from "./users.validation.js";

type IdParams = { id: string };

export const usersController = {
  staffBoard: async (_req: Request, res: Response) => {
    ok(res, await usersService.staffBoard());
  },

  list: async (req: Request, res: Response) => {
    const { items, meta } = await usersService.list(req.query as unknown as ListUsersQuery);
    paginated(res, items, meta);
  },

  get: async (req: Request<IdParams>, res: Response) => {
    ok(res, await usersService.get(req.params.id));
  },

  create: async (req: Request, res: Response) => {
    created(res, await usersService.create(req.user!, req.body as CreateUserInput));
  },

  update: async (req: Request<IdParams>, res: Response) => {
    ok(res, await usersService.update(req.user!, req.params.id, req.body as UpdateUserInput));
  },

  resetPassword: async (req: Request<IdParams>, res: Response) => {
    const { temporaryPassword } = req.body as ResetPasswordInput;
    await usersService.resetPassword(req.user!, req.params.id, temporaryPassword);
    noContent(res);
  },

  listPermissions: async (_req: Request, res: Response) => {
    ok(res, usersService.listPermissions());
  },

  listRoleTemplates: async (_req: Request, res: Response) => {
    ok(res, usersService.listRoleTemplates());
  },

  listRoles: async (_req: Request, res: Response) => {
    ok(res, await usersService.listRoles());
  },

  getRole: async (req: Request<IdParams>, res: Response) => {
    ok(res, await usersService.getRole(req.params.id));
  },

  createRole: async (req: Request, res: Response) => {
    created(res, await usersService.createRole(req.user!, req.body as CreateRoleInput));
  },

  updateRole: async (req: Request<IdParams>, res: Response) => {
    ok(res, await usersService.updateRole(req.user!, req.params.id, req.body as UpdateRoleInput));
  },

  deleteRole: async (req: Request<IdParams>, res: Response) => {
    await usersService.deleteRole(req.params.id);
    noContent(res);
  },
};
