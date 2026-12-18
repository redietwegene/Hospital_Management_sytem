import { randomBytes } from "node:crypto";
import { ADMINISTRATOR_ROLE, PERMISSIONS, PERMISSION_KEYS } from "../../config/permissions.js";
import { PrismaClient } from "../../generated/prisma/client.js";
import { hashPassword } from "../../utils/password.js";
import { COMMON_ICD10 } from "./icd10-common.js";

export interface SeedOptions {
  adminUsername: string;
  // Generated when not provided; returned so it can be shown once.
  adminPassword?: string;
  facilityCode: string;
  facilityName: string;
}

export interface SeedResult {
  createdAdmin: { username: string; password: string; generated: boolean } | null;
  createdFacility: boolean;
}

// Idempotent: safe to run on every install and every update.
export const seedDatabase = async (db: PrismaClient, options: SeedOptions): Promise<SeedResult> => {
  // 1. Permission catalog
  for (const key of PERMISSION_KEYS) {
    const { module, description } = PERMISSIONS[key];
    await db.permission.upsert({ where: { key }, update: { module, description }, create: { key, module, description } });
  }

  // 2. Administrator role always holds every permission
  const adminRole = await db.role.upsert({
    where: { name: ADMINISTRATOR_ROLE },
    update: { isSystem: true },
    create: { name: ADMINISTRATOR_ROLE, description: "Full access to every function", isSystem: true },
  });
  await db.rolePermission.createMany({
    data: PERMISSION_KEYS.map((permissionKey) => ({ roleId: adminRole.id, permissionKey })),
    skipDuplicates: true,
  });

  // 3. First facility
  let createdFacility = false;
  if ((await db.facility.count()) === 0) {
    await db.facility.create({ data: { code: options.facilityCode, name: options.facilityName } });
    createdFacility = true;
  }

  // 3b. Medical record number counter and common patient ID types (hospitals can rename or add more)
  await db.numberSequence.upsert({ where: { key: "mrn" }, update: {}, create: { key: "mrn", prefix: "", padding: 6 } });
  await db.numberSequence.upsert({ where: { key: "receipt" }, update: {}, create: { key: "receipt", prefix: "R", padding: 7 } });
  await db.numberSequence.upsert({ where: { key: "refund" }, update: {}, create: { key: "refund", prefix: "RF", padding: 6 } });
  await db.numberSequence.upsert({ where: { key: "invoice" }, update: {}, create: { key: "invoice", prefix: "INV", padding: 6 } });
  await db.numberSequence.upsert({ where: { key: "purchase_order" }, update: {}, create: { key: "purchase_order", prefix: "PO", padding: 6 } });
  const identifierTypes = [
    { code: "NATIONAL_ID", name: "National ID", sortOrder: 1 },
    { code: "PASSPORT", name: "Passport", sortOrder: 2 },
    { code: "INSURANCE", name: "Insurance number", sortOrder: 3 },
    { code: "OLD_MRN", name: "Previous hospital number", sortOrder: 4 },
  ];
  for (const type of identifierTypes) {
    await db.patientIdentifierType.upsert({ where: { code: type.code }, update: {}, create: type });
  }

  // 3c. Starter list of specialties (each hospital edits its own list)
  const specialties = [
    ["GP", "General practice"],
    ["IM", "Internal medicine"],
    ["PED", "Pediatrics"],
    ["SURG", "General surgery"],
    ["OBGYN", "Obstetrics & gynecology"],
    ["ORTHO", "Orthopedics"],
    ["EM", "Emergency medicine"],
    ["ANES", "Anesthesiology"],
    ["RAD", "Radiology"],
    ["PSY", "Psychiatry"],
    ["OPH", "Ophthalmology"],
    ["ENT", "Ear, nose & throat"],
    ["DERM", "Dermatology"],
    ["CARD", "Cardiology"],
    ["DENT", "Dentistry"],
  ];
  for (const [code, name] of specialties) {
    await db.specialty.upsert({ where: { code }, update: {}, create: { code, name } });
  }

  // 3d. Common ICD-10 diagnoses so doctors can code from day one (the full list can be imported)
  await db.diagnosisCode.createMany({
    data: COMMON_ICD10.map(([code, title]) => ({ code, title })),
    skipDuplicates: true,
  });

  // 4. First administrator, only if nobody holds the Administrator role yet
  let createdAdmin: SeedResult["createdAdmin"] = null;
  const adminCount = await db.userRole.count({ where: { roleId: adminRole.id } });
  if (adminCount === 0) {
    const generated = !options.adminPassword;
    const password = options.adminPassword ?? randomBytes(12).toString("base64url") + "9a";
    await db.user.create({
      data: {
        username: options.adminUsername.toLowerCase(),
        givenName: "System",
        familyName: "Administrator",
        passwordHash: await hashPassword(password),
        mustChangePassword: true,
        roles: { create: { roleId: adminRole.id } },
      },
    });
    createdAdmin = { username: options.adminUsername.toLowerCase(), password, generated };
  }

  return { createdAdmin, createdFacility };
};
