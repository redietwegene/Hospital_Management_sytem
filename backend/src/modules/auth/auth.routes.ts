import { Router } from "express";
import { authenticate, authenticateAllowPasswordChange } from "../../middleware/auth.middleware.js";
import { validate } from "../../middleware/validation.middleware.js";
import { authController } from "./auth.controller.js";
import { changePasswordSchema, loginSchema, selectLocationSchema } from "./auth.validation.js";

const router = Router();

router.post("/auth/login", validate({ body: loginSchema }), authController.login);
router.post("/auth/refresh", authController.refresh);
router.post("/auth/logout", authController.logout);
router.get("/auth/me", authenticateAllowPasswordChange, authController.me);
router.post(
  "/auth/change-password",
  authenticateAllowPasswordChange,
  validate({ body: changePasswordSchema }),
  authController.changePassword,
);

router.post("/auth/location", authenticate, validate({ body: selectLocationSchema }), authController.selectLocation);

export default router;
