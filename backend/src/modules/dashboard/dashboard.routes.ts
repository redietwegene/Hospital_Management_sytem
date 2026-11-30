import { Router } from "express";
import { authenticate, requireLocation } from "../../middleware/auth.middleware.js";
import { dashboardController } from "./dashboard.controller.js";

const router = Router();

router.use("/dashboard", authenticate, requireLocation);
router.get("/dashboard/stats", dashboardController.getStats);

export default router;
