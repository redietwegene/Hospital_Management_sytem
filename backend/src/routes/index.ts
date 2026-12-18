import { readFileSync } from "node:fs";
import { join } from "node:path";
import { Router } from "express";
import { prisma } from "../config/database.js";
import auditRoutes from "../modules/audit/audit.routes.js";
import authRoutes from "../modules/auth/auth.routes.js";
import billingRoutes from "../modules/billing/billing.routes.js";
import clinicalRoutes from "../modules/clinical/clinical.routes.js";
import diagnosticsRoutes from "../modules/diagnostics/diagnostics.routes.js";
import patientsRoutes from "../modules/patients/patients.routes.js";
import registrationRoutes from "../modules/registration/registration.routes.js";
import triageRoutes from "../modules/triage/triage.routes.js";
import settingsRoutes from "../modules/settings/settings.routes.js";
import usersRoutes from "../modules/users/users.routes.js";
import inpatientRoutes from "../modules/inpatient/inpatient.routes.js";
import pharmacyRoutes from "../modules/pharmacy/pharmacy.routes.js";
import appointmentsRoutes from "../modules/appointments/appointments.routes.js";
import dashboardRoutes from "../modules/dashboard/dashboard.routes.js";
import surgeryRoutes from "../modules/surgery/surgery.routes.js";
import hrRoutes from "../modules/hr/hr.routes.js";
import ambulanceRoutes from "../modules/ambulance/ambulance.routes.js";
import reportsRoutes from "../modules/reports/reports.routes.js";
import inventoryRoutes from "../modules/inventory/inventory.routes.js";
import notificationsRoutes from "../modules/notifications/notifications.routes.js";

// Same relative location from src/routes and dist/routes.
const { version } = JSON.parse(readFileSync(join(import.meta.dirname, "../../package.json"), "utf8")) as { version: string };

const router = Router();

router.get("/health", async (_req, res) => {
  const database = await prisma.$queryRaw`SELECT 1`.then(
    () => "ok",
    () => "unavailable",
  );
  res.status(database === "ok" ? 200 : 503).json({
    status: database === "ok" ? "ok" : "degraded",
    version,
    database,
  });
});

const v1 = Router();
v1.use(authRoutes);
v1.use(usersRoutes);
v1.use(auditRoutes);
v1.use(settingsRoutes);
v1.use(patientsRoutes);
v1.use(clinicalRoutes);
v1.use(diagnosticsRoutes);
v1.use(billingRoutes);
v1.use(triageRoutes);
v1.use(registrationRoutes);
v1.use(inpatientRoutes);
v1.use(pharmacyRoutes);
v1.use(appointmentsRoutes);
v1.use(dashboardRoutes);
v1.use(surgeryRoutes);
v1.use(hrRoutes);
v1.use(ambulanceRoutes);
v1.use(reportsRoutes);
v1.use(inventoryRoutes);
v1.use(notificationsRoutes);

router.use("/v1", v1);

export default router;
