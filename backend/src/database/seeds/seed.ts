import { prisma } from "../../config/database.js";
import { seedDatabase } from "./seed-database.js";

const main = async () => {
  const result = await seedDatabase(prisma, {
    adminUsername: process.env.SEED_ADMIN_USERNAME ?? "admin",
    adminPassword: process.env.SEED_ADMIN_PASSWORD || undefined,
    facilityCode: process.env.SEED_FACILITY_CODE ?? "MAIN",
    facilityName: process.env.SEED_FACILITY_NAME ?? "Main Hospital",
  });

  console.log("Seed complete: permissions and Administrator role synced.");
  if (result.createdFacility) console.log("Created the first facility.");
  if (result.createdAdmin) {
    console.log(`Created administrator "${result.createdAdmin.username}".`);
    if (result.createdAdmin.generated) {
      console.log(`Temporary password (shown once): ${result.createdAdmin.password}`);
    }
    console.log("The password must be changed at first sign-in.");
  }
};

main()
  .catch((err) => {
    console.error(err);
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());
