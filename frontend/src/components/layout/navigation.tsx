import AdminPanelSettingsIcon from "@mui/icons-material/AdminPanelSettings";
import BiotechIcon from "@mui/icons-material/Biotech";
import MonitorIcon from "@mui/icons-material/Monitor";
import ScienceIcon from "@mui/icons-material/Science";
import FormatListNumberedIcon from "@mui/icons-material/FormatListNumbered";
import HowToRegIcon from "@mui/icons-material/HowToReg";
import PeopleAltIcon from "@mui/icons-material/PeopleAlt";
import PointOfSaleIcon from "@mui/icons-material/PointOfSale";
import SellIcon from "@mui/icons-material/Sell";
import ApartmentIcon from "@mui/icons-material/Apartment";
import DashboardIcon from "@mui/icons-material/Dashboard";
import GroupIcon from "@mui/icons-material/Group";
import HistoryIcon from "@mui/icons-material/History";
import HotelIcon from "@mui/icons-material/Hotel";
import CalendarMonthIcon from '@mui/icons-material/CalendarMonth';
import MedicationIcon from '@mui/icons-material/Medication';
import VaccinesIcon from '@mui/icons-material/Vaccines';
import WorkHistoryIcon from '@mui/icons-material/WorkHistory';
import MinorCrashIcon from '@mui/icons-material/MinorCrash';
import AssessmentIcon from "@mui/icons-material/Assessment";
import BedIcon from "@mui/icons-material/Bed";
import SmsIcon from "@mui/icons-material/Sms";
import InventoryIcon from "@mui/icons-material/Inventory2";
import MedicationLiquidIcon from "@mui/icons-material/MedicationLiquid";
import type { ReactNode } from "react";

export interface NavItem {
  label: string;
  to: string;
  icon: ReactNode;
  // Shown only when the user has all of these.
  permissions?: string[];
  // Shown only when the user has at least one of these.
  anyPermissions?: string[];
  // Shown only when the user is signed in at a location that offers services.
  needsServiceLocation?: boolean;
}

export interface NavSection {
  title?: string;
  items: NavItem[];
}

// Add entries here as modules are implemented.
export const NAVIGATION: NavSection[] = [
  { items: [{ label: "Dashboard", to: "/", icon: <DashboardIcon /> }] },
  {
    title: "Patient care",
    items: [
      { label: "Appointments", to: "/appointments", icon: <CalendarMonthIcon />, permissions: ["appointments.read"] },
      { label: "Reception", to: "/reception", icon: <HowToRegIcon />, permissions: ["patients.read"] },
      { label: "Cashier", to: "/cashier", icon: <PointOfSaleIcon />, permissions: ["billing.payments.collect"] },
      { label: "Pharmacy Store", to: "/pharmacy-store", icon: <MedicationIcon />, anyPermissions: ["inventory.read", "pharmacy.dispense"] },
      { label: "Surgery Board", to: "/surgery-board", icon: <VaccinesIcon />, permissions: ["surgery.read"] },
      { label: "Ambulance Dispatch", to: "/ambulance-dispatch", icon: <MinorCrashIcon />, permissions: ["ambulance.read"] },
      { label: "Bed Board", to: "/inpatient", icon: <HotelIcon />, permissions: ["inpatient.read"] },
      // Everyone can see who works where.
      { label: "Who's on duty", to: "/staff-board", icon: <PeopleAltIcon /> },
      {
        label: "Queue",
        to: "/queue",
        icon: <FormatListNumberedIcon />,
        needsServiceLocation: true,
        anyPermissions: [
          "registration.queue.manage",
          "registration.check_in",
          "triage.record",
          "encounters.manage",
          "lab.samples.collect",
          "radiology.studies.perform",
        ],
      },
      {
        label: "Laboratory",
        to: "/worklist/laboratory",
        icon: <ScienceIcon />,
        needsServiceLocation: true,
        anyPermissions: ["lab.worklist.read", "lab.samples.collect", "lab.results.enter", "lab.results.verify"],
      },
      {
        label: "Radiology",
        to: "/worklist/imaging",
        icon: <MonitorIcon />,
        needsServiceLocation: true,
        anyPermissions: ["radiology.worklist.read", "radiology.studies.perform", "radiology.reports.write", "radiology.reports.verify"],
      },
    ],
  },
  {
    title: "Administration",
    items: [
      { label: "Inventory", to: "/inventory", icon: <InventoryIcon />, anyPermissions: ["inventory.read", "inventory.purchase_orders.manage", "inventory.receive"] },
      { label: "Reports", to: "/reports", icon: <AssessmentIcon />, anyPermissions: ["reports.operational", "reports.clinical", "reports.financial"] },
      { label: "HR & Payroll", to: "/admin/hr", icon: <WorkHistoryIcon />, anyPermissions: ["hr.shifts.read", "hr.payroll.read"] },
      { label: "Staff accounts", to: "/admin/staff", icon: <GroupIcon />, permissions: ["users.read"] },
      { label: "Roles & privileges", to: "/admin/roles", icon: <AdminPanelSettingsIcon />, permissions: ["roles.read"] },
      { label: "Hospital & locations", to: "/admin/locations", icon: <ApartmentIcon />, permissions: ["settings.read"] },
      { label: "Prices & payment rules", to: "/admin/prices", icon: <SellIcon />, anyPermissions: ["billing.price_lists.manage", "billing.read"] },
      {
        label: "Tests & imaging",
        to: "/admin/tests",
        icon: <BiotechIcon />,
        anyPermissions: ["lab.catalog.manage", "radiology.catalog.manage", "billing.price_lists.manage"],
      },
      { label: "Medicines", to: "/admin/medicines", icon: <MedicationLiquidIcon />, permissions: ["pharmacy.formulary.manage"] },
      { label: "Wards & beds", to: "/admin/wards", icon: <BedIcon />, permissions: ["inpatient.beds.manage"] },
      { label: "SMS messages", to: "/admin/sms", icon: <SmsIcon />, permissions: ["settings.manage"] },
      { label: "Audit log", to: "/admin/audit", icon: <HistoryIcon />, permissions: ["audit.read"] },
    ],
  },
];
