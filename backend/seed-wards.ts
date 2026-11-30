import { prisma } from './src/config/database';

async function main() {
  console.log('Seeding wards and locations...');
  
  // 1. Get the admin user
  const admin = await prisma.user.findFirst({ where: { username: 'admin' } });
  if (!admin) {
    console.log('Admin user not found. Cannot assign location.');
    return;
  }

  // 2. Ensure at least one facility exists
  let facility = await prisma.facility.findFirst();
  if (!facility) {
    facility = await prisma.facility.create({
      data: {
        name: 'Main Hospital',
        code: 'MH',
      }
    });
    console.log('Created Main Hospital facility');
  }

  // 3. Ensure a location exists and assign admin
  let location = await prisma.location.findFirst({ where: { facilityId: facility.id } });
  if (!location) {
    location = await prisma.location.create({
      data: {
        facilityId: facility.id,
        name: 'Main Inpatient Ward Desk',
        isActive: true,
      }
    });
    console.log('Created Main Inpatient Ward location');
  }

  // Assign admin to location if not already
  const userLocation = await prisma.userLocation.findFirst({
    where: { locationId: location.id, userId: admin.id }
  });
  if (!userLocation) {
    await prisma.userLocation.create({
      data: {
        locationId: location.id,
        userId: admin.id
      }
    });
    console.log('Assigned admin to location');
  }

  // 4. Create a Ward and some Beds if none exist
  const existingWards = await prisma.ward.findMany();
  if (existingWards.length === 0) {
    const generalWard = await prisma.ward.create({
      data: {
        facilityId: facility.id,
        name: 'General Male Ward',
        description: 'Standard inpatient care for male adults',
        isActive: true,
        beds: {
          create: [
            { code: 'GMW-01', status: 'available', isActive: true },
            { code: 'GMW-02', status: 'available', isActive: true },
            { code: 'GMW-03', status: 'occupied', isActive: true },
            { code: 'GMW-04', status: 'cleaning', isActive: true },
          ]
        }
      }
    });
    console.log('Created General Male Ward with 4 beds');

    const maternityWard = await prisma.ward.create({
      data: {
        facilityId: facility.id,
        name: 'Maternity Ward',
        description: 'Post-natal care',
        isActive: true,
        beds: {
          create: [
            { code: 'MAT-01', status: 'available', isActive: true },
            { code: 'MAT-02', status: 'available', isActive: true },
          ]
        }
      }
    });
    console.log('Created Maternity Ward with 2 beds');
  } else {
    console.log('Wards already exist, skipping creation.');
  }

  console.log('Seed completed successfully!');
}

main().catch(console.error).finally(() => prisma.$disconnect());
