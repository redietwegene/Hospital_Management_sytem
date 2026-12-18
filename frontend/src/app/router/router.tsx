import { Typography } from "@mui/material";
import type { ReactNode } from "react";
import { createBrowserRouter } from "react-router";
import { AppLayout } from "../../components/layout/AppLayout";
import { AuditLogPage } from "../../modules/audit/pages/AuditLogPage";
import { CashierPage } from "../../modules/billing/pages/CashierPage";
import { PricesPage } from "../../modules/billing/pages/PricesPage";
import { ChangePasswordPage } from "../../modules/auth/pages/ChangePasswordPage";
import { LoginPage } from "../../modules/auth/pages/LoginPage";
import { SelectLocationPage } from "../../modules/auth/pages/SelectLocationPage";
import { ConsultationPage } from "../../modules/clinical/pages/ConsultationPage";
import { TestCatalogPage } from "../../modules/clinical/pages/TestCatalogPage";
import { WorklistPage } from "../../modules/clinical/pages/WorklistPage";
import { InpatientPage } from "../../modules/inpatient/pages/InpatientPage";
import { DashboardPage } from "../../modules/dashboard/DashboardPage";
import { PatientPage } from "../../modules/patients/pages/PatientPage";
import { QueuePage } from "../../modules/registration/pages/QueuePage";
import { ReceptionPage } from "../../modules/registration/pages/ReceptionPage";
import { LocationsPage } from "../../modules/settings/pages/LocationsPage";
import { TriagePage } from "../../modules/triage/pages/TriagePage";
import { RoleEditorPage } from "../../modules/users/pages/RoleEditorPage";
import { RolesPage } from "../../modules/users/pages/RolesPage";
import { StaffBoardPage } from "../../modules/users/pages/StaffBoardPage";
import { StaffEditorPage } from "../../modules/users/pages/StaffEditorPage";
import { StaffPage } from "../../modules/users/pages/StaffPage";
import { AppointmentsPage } from "../../modules/appointments/pages/AppointmentsPage";
import { PharmacyStorePage } from "../../modules/pharmacy/pages/PharmacyStorePage";
import { SurgeryBoardPage } from "../../modules/surgery/pages/SurgeryBoardPage";
import { HRDashboardPage } from "../../modules/hr/pages/HRDashboardPage";
import { MedicinesPage } from "../../modules/pharmacy/pages/MedicinesPage";
import { WardsSetupPage } from "../../modules/inpatient/pages/WardsSetupPage";
import { ReportsPage } from "../../modules/reports/pages/ReportsPage";
import { InventoryPage } from "../../modules/inventory/pages/InventoryPage";
import { SmsSettingsPage } from "../../modules/notifications/pages/SmsSettingsPage";
import { AmbulanceDispatchPage } from "../../modules/ambulance/pages/AmbulanceDispatchPage";
import { RequireAuth, RequirePermission } from "./guards";

const guarded = (permissions: string[], element: ReactNode) => (
  <RequirePermission permissions={permissions}>{element}</RequirePermission>
);
// Any one of the permissions opens the page.
const guardedAny = (permissions: string[], element: ReactNode) => (
  <RequirePermission permissions={permissions} any>
    {element}
  </RequirePermission>
);

export const router = createBrowserRouter([
  { path: "/login", element: <LoginPage /> },
  {
    element: <RequireAuth allowPasswordChange allowWithoutLocation />,
    children: [{ path: "/change-password", element: <ChangePasswordPage /> }],
  },
  {
    element: <RequireAuth allowWithoutLocation />,
    children: [{ path: "/select-location", element: <SelectLocationPage /> }],
  },
  {
    element: <RequireAuth />,
    children: [
      {
        element: <AppLayout />,
        children: [
          { index: true, element: <DashboardPage /> },
          { path: "reception", element: guarded(["patients.read"], <ReceptionPage />) },
          { path: "appointments", element: guarded(["appointments.read"], <AppointmentsPage />) },
          { path: "patients/:id", element: guarded(["patients.read"], <PatientPage />) },
          { path: "queue", element: <QueuePage /> },
          { path: "staff-board", element: <StaffBoardPage /> },
          { path: "cashier", element: guarded(["billing.payments.collect"], <CashierPage />) },
          { path: "pharmacy-store", element: guardedAny(["inventory.read", "pharmacy.dispense"], <PharmacyStorePage />) },
          { path: "surgery-board", element: guarded(["surgery.read"], <SurgeryBoardPage />) },
          { path: "ambulance-dispatch", element: guarded(["ambulance.read"], <AmbulanceDispatchPage />) },
          { path: "admin/prices", element: <PricesPage /> },
          { path: "triage/:visitId", element: guarded(["triage.record"], <TriagePage />) },
          { path: "consultation/:visitId", element: guarded(["clinical.read"], <ConsultationPage />) },
          // Privileges depend on the category; the server checks them.
          { path: "worklist/:category", element: <WorklistPage /> },
          { path: "inpatient", element: guarded(["inpatient.read"], <InpatientPage />) },
          { path: "inventory", element: guardedAny(["inventory.read", "inventory.purchase_orders.manage", "inventory.receive"], <InventoryPage />) },
          { path: "reports", element: guardedAny(["reports.operational", "reports.clinical", "reports.financial"], <ReportsPage />) },
          { path: "admin/medicines", element: guarded(["pharmacy.formulary.manage"], <MedicinesPage />) },
          { path: "admin/wards", element: guarded(["inpatient.beds.manage"], <WardsSetupPage />) },
          { path: "admin/tests", element: <TestCatalogPage /> },
          { path: "admin/hr", element: guardedAny(["hr.shifts.read", "hr.payroll.read"], <HRDashboardPage />) },
          { path: "admin/staff", element: guarded(["users.read"], <StaffPage />) },
          { path: "admin/staff/new", element: guarded(["users.create"], <StaffEditorPage />) },
          { path: "admin/staff/:id", element: guarded(["users.read"], <StaffEditorPage />) },
          { path: "admin/roles", element: guarded(["roles.read"], <RolesPage />) },
          { path: "admin/roles/new", element: guarded(["roles.manage"], <RoleEditorPage />) },
          { path: "admin/roles/:id", element: guarded(["roles.read"], <RoleEditorPage />) },
          { path: "admin/locations", element: guarded(["settings.read"], <LocationsPage />) },
          { path: "admin/sms", element: guarded(["settings.manage"], <SmsSettingsPage />) },
          { path: "admin/audit", element: guarded(["audit.read"], <AuditLogPage />) },
          { path: "*", element: <Typography>Page not found.</Typography> },
        ],
      },
    ],
  },
]);
