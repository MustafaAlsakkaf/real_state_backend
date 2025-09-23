import { PrismaClient } from "@prisma/client";

const prisma = new PrismaClient();

// Helpers
function randChoice<T>(arr: T[]): T {
  return arr[Math.floor(Math.random() * arr.length)];
}
function randInt(min: number, max: number): number {
  return Math.floor(Math.random() * (max - min + 1)) + min;
}
function fakePhone() {
  return "+9665" + randInt(10000000, 99999999).toString();
}
function fakeName() {
  const first = ["Mohammed", "Ali", "Abdullah", "Fahad", "Omar", "Saud", "Turki"];
  const last = ["Al-Qahtani", "Al-Saqqaf", "Al-Harbi", "Al-Mutairi", "Al-Fahad"];
  return `${randChoice(first)} ${randChoice(last)}`;
}

async function main() {
  console.log("🌱 Starting seed...");

  // --- Developers ---
  const developer1 = await prisma.developer.create({
    data: {
      name: "Alajlan Real Estate",
      description: "Leading real estate developer in Riyadh",
      logo: "https://example.com/logo1.png",
      contactInfo: { phone: "+966500000001" },
    },
  });

  const developer2 = await prisma.developer.create({
    data: {
      name: "XYZ Properties",
      description: "Trusted developer specializing in modern apartments",
      logo: "https://example.com/logo2.png",
      contactInfo: { phone: "+966500000002" },
    },
  });

  // --- Projects ---
  const project1 = await prisma.project.create({
    data: {
      developerId: developer1.id,
      name: "Alajlan Riviera 49",
      city: "Riyadh",
      district: "Al Malqa",
      handoverDate: new Date("2026-03-01"),
      amenities: { pool: true, gym: true },
      salesOfficePhone: "+966511111111",
      photos: ["https://example.com/riviera1.jpg"],
      lat: 24.7743,
      lng: 46.64,
    },
  });

  const project2 = await prisma.project.create({
    data: {
      developerId: developer2.id,
      name: "XYZ Heights",
      city: "Riyadh",
      district: "Hittin",
      handoverDate: new Date("2025-12-01"),
      amenities: { parking: true },
      salesOfficePhone: "+966522222222",
      photos: ["https://example.com/xyz1.jpg"],
      lat: 24.7601,
      lng: 46.6505,
    },
  });

  // --- Units (20+ each) ---
  const unitTypes = ["Apartment", "Villa", "Townhouse"];
  const statuses: ("available" | "reserved" | "sold")[] = [
    "available",
    "reserved",
    "sold",
  ];

  async function generateUnits(projectId: number, projectName: string, count: number) {
    const units: any[] = [];
    for (let i = 0; i < count; i++) {
      const bedrooms = randInt(1, 5);
      const bathrooms = randInt(1, 4);
      const indoorArea = randInt(70, 250);
      const outdoorArea = randInt(5, 60);
      const totalArea = indoorArea + outdoorArea;
      const price = totalArea * randInt(6000, 9000);

      units.push({
        projectId,
        title: `${bedrooms}BR ${randChoice(unitTypes)} – Unit ${i + 1} (${projectName})`,
        unitType: randChoice(unitTypes),
        bedrooms,
        bathrooms,
        indoorArea,
        outdoorArea,
        totalArea,
        priceSar: price,
        paymentPlan: randChoice([
          "10% down + 5 years",
          "20% down + 3 years",
          "15% down + 4 years",
          "Cash only",
        ]),
        status: randChoice(statuses),
      });
    }
    return units;
  }

  const unitsProject1 = await generateUnits(project1.id, "Riviera 49", 20);
  const unitsProject2 = await generateUnits(project2.id, "XYZ Heights", 20);

  await prisma.unit.createMany({
    data: [...unitsProject1, ...unitsProject2],
  });

  const allUnits = await prisma.unit.findMany();

  // --- Clear old FAQs ---
  await prisma.faq.deleteMany();
  console.log("🗑️ Cleared old FAQs");

  // --- Project-level FAQs ---
  await prisma.faq.createMany({
    data: [
      {
        projectId: project1.id,
        question: "When is the handover?",
        answer: "Expected March 2026",
        tags: ["handover", "timeline"],
      },
      {
        projectId: project1.id,
        question: "Does this project include parking?",
        answer: "Yes, parking is available for all units.",
        tags: ["parking"],
      },
      {
        projectId: project1.id,
        question: "Is financing available?",
        answer: "Yes, via banks or developer payment plans.",
        tags: ["payment", "financing"],
      },
      {
        projectId: project2.id,
        question: "When is the handover?",
        answer: "Expected December 2025",
        tags: ["handover", "timeline"],
      },
      {
        projectId: project2.id,
        question: "Is installment available?",
        answer: "Yes, through bank financing",
        tags: ["payment", "financing"],
      },
      {
        projectId: project2.id,
        question: "What amenities are available?",
        answer: "The project includes secure parking and 24/7 security.",
        tags: ["amenities", "parking"],
      },
    ],
  });

  // --- Leads (1 per unit) ---
  for (const unit of allUnits) {
    await prisma.lead.create({
      data: {
        userName: fakeName(),
        phone: fakePhone(),
        email: `user${unit.id}@example.com`,
        unitId: unit.id,
        message: randChoice([
          "Interested in this unit, please call back",
          "Can I schedule a visit?",
          "Looking for financing options",
        ]),
      },
    });
  }

  console.log("✅ Seed completed: developers, projects, units, project FAQs, and leads");
}

main()
  .catch((e) => {
    console.error("❌ Seed error:", e);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
