import { Router } from "express";
import { authenticate } from "../../middleware/auth.middleware.js";
import { requireAnyPermission, requirePermission } from "../../middleware/permission.middleware.js";
import { idParamSchema, validate } from "../../middleware/validation.middleware.js";
import { usersController } from "./users.controller.js";
import {
  createRoleSchema,
  createUserSchema,
  listUsersQuerySchema,
  resetPasswordSchema,
  updateRoleSchema,
  updateUserSchema,
} from "./users.validation.js";

const router = Router();

router.use(["/users", "/roles", "/role-templates", "/permissions", "/staff-board"], authenticate);

// Everyone signed in can see who is working where.
router.get("/staff-board", usersController.staffBoard);

router.get("/users", requirePermission("users.read"), validate({ query: listUsersQuerySchema }), usersController.list);
router.post("/users", requirePermission("users.create"), validate({ body: createUserSchema }), usersController.create);
router.get("/users/:id", requirePermission("users.read"), validate({ params: idParamSchema }), usersController.get);
router.patch(
  "/users/:id",
  requirePermission("users.update"),
  validate({ params: idParamSchema, body: updateUserSchema }),
  usersController.update,
);
router.post(
  "/users/:id/reset-password",
  requirePermission("users.reset_password"),
  validate({ params: idParamSchema, body: resetPasswordSchema }),
  usersController.resetPassword,
);

// Staff managers need the catalog to give extra privileges.
router.get("/permissions", requireAnyPermission("roles.read", "users.read"), usersController.listPermissions);
router.get("/role-templates", requirePermission("roles.read"), usersController.listRoleTemplates);

// Staff managers need the role list to assign roles.
router.get("/roles", requireAnyPermission("roles.read", "users.read"), usersController.listRoles);
router.post("/roles", requirePermission("roles.manage"), validate({ body: createRoleSchema }), usersController.createRole);
router.get("/roles/:id", requirePermission("roles.read"), validate({ params: idParamSchema }), usersController.getRole);
router.patch(
  "/roles/:id",
  requirePermission("roles.manage"),
  validate({ params: idParamSchema, body: updateRoleSchema }),
  usersController.updateRole,
);
router.delete(
  "/roles/:id",
  requirePermission("roles.manage"),
  validate({ params: idParamSchema }),
  usersController.deleteRole,
);

export default router;
