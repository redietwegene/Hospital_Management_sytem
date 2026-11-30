import { prisma } from "../../config/database.js";
import { seedDemoLocations } from "./demo-locations.js";

// npm run db:seed:demo — example data for trying the app locally. Never run on a real hospital's database.
const main = async () => {
  const result = await seedDemoLocations(prisma);
  console.log(`Demo locations in "${result.facility}": ${result.locations.join(", ")}`);
  console.log(`Next-step routes: ${result.routes}`);
  console.log(`Prices (${result.currency}): card fee, consultation, eye consultation; triage is free; card fee and consultation are paid before the doctor.`);
  console.log(`Lab & imaging tests: ${result.tests} (${result.newTests} added now), each with its own price.`);
};

main()
  .catch((err) => {
    console.error(err);
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());
