import { LocationService, PrismaClient } from "../../generated/prisma/client.js";

// Example locations for trying reception → triage → OPD. Not part of a real installation:
// each hospital builds its own tree under Hospital & locations.
interface DemoLocation {
  code: string;
  name: string;
  services: LocationService[];
  parent?: string;
  // Groups (like OPD) are not signed in to; their shared queue is served by the rooms inside.
  isLoginLocation?: boolean;
  specialtyCode?: string;
}

const LOCATIONS: DemoLocation[] = [
  { code: "RECEPTION", name: "Main Reception", services: ["registration"] },
  { code: "TRIAGE-ADULT", name: "Triage Adult", services: ["triage"] },
  { code: "TRIAGE-CHILD", name: "Triage Child", services: ["triage"] },
  // Registration and triage in one place.
  { code: "FRONT-DESK", name: "Front Desk", services: ["registration", "triage"] },
  // Shared OPD queue with rooms inside it.
  { code: "OPD", name: "OPD", services: ["consultation"], isLoginLocation: false },
  { code: "OPD-ROOM-1", name: "OPD Room 1", services: ["consultation"], parent: "OPD" },
  { code: "OPD-ROOM-2", name: "OPD Room 2", services: ["consultation"], parent: "OPD" },
  { code: "PED-OPD", name: "Pediatric OPD", services: ["consultation"], specialtyCode: "PED" },
  { code: "EYE", name: "Eye Clinic", services: ["consultation"], specialtyCode: "OPH" },
  { code: "CASHIER", name: "Cashier", services: ["cashier"] },
  // Samples are taken and tested in the same place.
  { code: "LAB", name: "Laboratory", services: ["sample_collection", "laboratory"] },
  { code: "RADIOLOGY", name: "Radiology (X-ray & Ultrasound)", services: ["radiology"] },
  // Whoever receives the patient registers and triages here.
  { code: "EMERGENCY", name: "Emergency", services: ["emergency"] },
];

// Suggested next steps (matching age first; least busy suggested among equals).
const ROUTES: { from: string; to: string; service: LocationService; minAgeYears?: number; maxAgeYears?: number }[] = [
  { from: "RECEPTION", to: "TRIAGE-CHILD", service: "triage", maxAgeYears: 15 },
  { from: "RECEPTION", to: "TRIAGE-ADULT", service: "triage", minAgeYears: 15 },
  { from: "TRIAGE-CHILD", to: "PED-OPD", service: "consultation" },
  { from: "TRIAGE-ADULT", to: "OPD-ROOM-1", service: "consultation" },
  { from: "TRIAGE-ADULT", to: "OPD-ROOM-2", service: "consultation" },
  { from: "FRONT-DESK", to: "PED-OPD", service: "consultation", maxAgeYears: 15 },
  { from: "FRONT-DESK", to: "OPD-ROOM-1", service: "consultation", minAgeYears: 15 },
  { from: "FRONT-DESK", to: "OPD-ROOM-2", service: "consultation", minAgeYears: 15 },
];

const num = (code: string, name: string, unit: string, low: number | null, high: number | null) => ({
  code,
  name,
  unit,
  kind: "number" as const,
  low,
  high,
});
const choice = (code: string, name: string, options: string[], abnormal: string[]) => ({
  code,
  name,
  kind: "choice" as const,
  options,
  abnormal,
});
const txt = (code: string, name: string) => ({ code, name, kind: "text" as const });

// Prices are in the facility currency (major units, e.g. birr).
const TESTS: {
  code: string;
  name: string;
  category: "laboratory" | "imaging";
  price: number;
  specimen?: string;
  modality?: string;
  parameters?: object[];
}[] = [
  {
    code: "CBC",
    name: "Complete blood count (CBC)",
    category: "laboratory",
    specimen: "Blood (EDTA)",
    price: 150,
    parameters: [
      num("WBC", "White blood cells", "×10³/µL", 4, 11),
      num("HGB", "Haemoglobin", "g/dL", 12, 17),
      num("HCT", "Haematocrit", "%", 36, 50),
      num("PLT", "Platelets", "×10³/µL", 150, 400),
    ],
  },
  {
    code: "BF",
    name: "Blood film for malaria (BF)",
    category: "laboratory",
    specimen: "Blood",
    price: 50,
    parameters: [
      choice("MAL", "Malaria parasite", ["Negative", "P. falciparum", "P. vivax", "Mixed"], ["P. falciparum", "P. vivax", "Mixed"]),
    ],
  },
  { code: "RBS", name: "Random blood sugar", category: "laboratory", specimen: "Blood", price: 40, parameters: [num("GLU", "Glucose", "mg/dL", 70, 140)] },
  { code: "ESR", name: "Erythrocyte sedimentation rate (ESR)", category: "laboratory", specimen: "Blood", price: 40, parameters: [num("ESR", "ESR", "mm/hr", 0, 20)] },
  {
    code: "UA",
    name: "Urinalysis",
    category: "laboratory",
    specimen: "Urine",
    price: 60,
    parameters: [
      choice("COLOR", "Colour", ["Yellow", "Amber", "Red", "Other"], ["Red"]),
      choice("PROT", "Protein", ["Negative", "Trace", "+", "++", "+++"], ["+", "++", "+++"]),
      choice("GLU", "Glucose", ["Negative", "Trace", "+", "++", "+++"], ["+", "++", "+++"]),
      num("WBC", "WBC", "/HPF", 0, 5),
      num("RBC", "RBC", "/HPF", 0, 3),
      txt("OTHER", "Other findings"),
    ],
  },
  {
    code: "STOOL",
    name: "Stool examination",
    category: "laboratory",
    specimen: "Stool",
    price: 50,
    parameters: [
      choice("CONS", "Consistency", ["Formed", "Soft", "Watery", "Bloody"], ["Watery", "Bloody"]),
      txt("OVA", "Ova / parasites"),
    ],
  },
  {
    code: "HIV",
    name: "HIV rapid test",
    category: "laboratory",
    specimen: "Blood",
    price: 0,
    parameters: [choice("HIV", "HIV", ["Non-reactive", "Reactive"], ["Reactive"])],
  },
  {
    code: "HCG",
    name: "Urine pregnancy test (HCG)",
    category: "laboratory",
    specimen: "Urine",
    price: 50,
    parameters: [choice("HCG", "HCG", ["Negative", "Positive"], [])],
  },
  { code: "CXR", name: "Chest X-ray", category: "imaging", modality: "X-ray", price: 250 },
  { code: "US-ABD", name: "Abdominal ultrasound", category: "imaging", modality: "Ultrasound", price: 400 },
  { code: "US-OBS", name: "Obstetric ultrasound", category: "imaging", modality: "Ultrasound", price: 350 },
  { code: "US-PEL", name: "Pelvic ultrasound", category: "imaging", modality: "Ultrasound", price: 350 },
];

// Idempotent: existing demo locations are updated, their routes replaced.
export const seedDemoLocations = async (db: PrismaClient) => {
  const facility = await db.facility.findFirst({ where: { isActive: true }, orderBy: { createdAt: "asc" } });
  if (!facility) throw new Error("No active facility. Run the main seed first (npm run db:seed).");
  const specialties = new Map((await db.specialty.findMany()).map((s) => [s.code, s.id]));

  const ids = new Map<string, string>();
  for (const location of LOCATIONS) {
    const data = {
      name: location.name,
      services: location.services,
      isLoginLocation: location.isLoginLocation ?? true,
      isActive: true,
      parentId: location.parent ? ids.get(location.parent)! : null,
      specialtyId: location.specialtyCode ? (specialties.get(location.specialtyCode) ?? null) : null,
    };
    const saved = await db.location.upsert({
      where: { facilityId_code: { facilityId: facility.id, code: location.code } },
      update: data,
      create: { ...data, code: location.code, facilityId: facility.id },
    });
    ids.set(location.code, saved.id);
  }

  const fromIds = [...new Set(ROUTES.map((r) => ids.get(r.from)!))];
  await db.locationRoute.deleteMany({ where: { fromLocationId: { in: fromIds } } });
  await db.locationRoute.createMany({
    data: ROUTES.map((r, sortOrder) => ({
      fromLocationId: ids.get(r.from)!,
      toLocationId: ids.get(r.to)!,
      service: r.service,
      minAgeYears: r.minAgeYears ?? null,
      maxAgeYears: r.maxAgeYears ?? null,
      sortOrder,
    })),
  });

  // Starter prices (in the facility currency) and "when patients pay" rules.
  const digits = new Intl.NumberFormat("en", { style: "currency", currency: facility.currency }).resolvedOptions().maximumFractionDigits ?? 2;
  const price = (major: number) => Math.round(major * 10 ** digits);
  const services = [
    { code: "CARD", name: "Card fee", category: "registration" as const, priceMinor: price(50) },
    { code: "CONSULT", name: "Consultation", category: "consultation" as const, priceMinor: price(100) },
    { code: "EYE-CONSULT", name: "Eye specialist consultation", category: "consultation" as const, priceMinor: price(200) },
  ];
  const serviceIds = new Map<string, string>();
  for (const service of services) {
    const saved = await db.billableService.upsert({
      where: { facilityId_code: { facilityId: facility.id, code: service.code } },
      update: {},
      create: { ...service, facilityId: facility.id },
    });
    serviceIds.set(service.code, saved.id);
  }
  if ((await db.chargeRule.count({ where: { facilityId: facility.id } })) === 0) {
    await db.chargeRule.createMany({
      data: [
        // Triage is free. Before seeing the doctor, stable patients pay the card fee…
        { facilityId: facility.id, service: "consultation", billableServiceId: serviceIds.get("CARD")!, payBefore: true },
        // …and the consultation fee.
        { facilityId: facility.id, service: "consultation", billableServiceId: serviceIds.get("CONSULT")!, payBefore: true },
        { facilityId: facility.id, service: "consultation", locationId: ids.get("EYE")!, billableServiceId: serviceIds.get("EYE-CONSULT")!, payBefore: true },
      ],
    });
  }

  // Emergency patients are charged the card fee but pay once stable.
  if ((await db.chargeRule.count({ where: { facilityId: facility.id, service: "emergency" } })) === 0) {
    await db.chargeRule.create({
      data: { facilityId: facility.id, service: "emergency", billableServiceId: serviceIds.get("CARD")!, payBefore: false },
    });
  }

  // Lab tests and imaging studies, each with its own price. Existing ones are left as the hospital edited them.
  let tests = 0;
  for (const test of TESTS) {
    const exists = await db.orderableTest.findUnique({ where: { facilityId_code: { facilityId: facility.id, code: test.code } } });
    if (exists) continue;
    const serviceCode = (test.category === "laboratory" ? "LAB-" : "IMG-") + test.code;
    const service = await db.billableService.upsert({
      where: { facilityId_code: { facilityId: facility.id, code: serviceCode } },
      update: {},
      create: { facilityId: facility.id, code: serviceCode, name: test.name, category: test.category, priceMinor: price(test.price) },
    });
    await db.orderableTest.create({
      data: {
        facilityId: facility.id,
        code: test.code,
        name: test.name,
        category: test.category,
        specimen: test.specimen ?? null,
        modality: test.modality ?? null,
        parameters: test.parameters ?? [],
        billableServiceId: service.id,
      },
    });
    tests++;
  }

  return {
    facility: facility.name,
    currency: facility.currency,
    locations: LOCATIONS.map((l) => l.name),
    routes: ROUTES.length,
    tests: TESTS.length,
    newTests: tests,
  };
};
