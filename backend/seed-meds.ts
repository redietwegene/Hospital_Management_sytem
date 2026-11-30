import { prisma } from './src/config/database.js';

async function main() {
  console.log('Seeding medications...');
  
  const meds = [
    { code: 'MED-001', name: 'Paracetamol', form: 'Tablet', strength: '500mg' },
    { code: 'MED-002', name: 'Ibuprofen', form: 'Tablet', strength: '400mg' },
    { code: 'MED-003', name: 'Amoxicillin', form: 'Capsule', strength: '500mg' },
    { code: 'MED-004', name: 'Ceftriaxone', form: 'Injection', strength: '1g' },
    { code: 'MED-005', name: 'Omeprazole', form: 'Capsule', strength: '20mg' },
    { code: 'MED-006', name: 'Metformin', form: 'Tablet', strength: '500mg' },
    { code: 'MED-007', name: 'Amlodipine', form: 'Tablet', strength: '5mg' },
    { code: 'MED-008', name: 'Salbutamol', form: 'Inhaler', strength: '100mcg' },
    { code: 'MED-009', name: 'Diazepam', form: 'Injection', strength: '10mg/2ml' },
    { code: 'MED-010', name: 'Ondansetron', form: 'Injection', strength: '4mg/2ml' }
  ];

  for (const m of meds) {
    await prisma.medication.upsert({
      where: { code: m.code },
      update: {},
      create: m,
    });
  }

  console.log('Medications seeded successfully!');
}

main().catch(console.error).finally(() => prisma.$disconnect());
