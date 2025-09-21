import { PrismaClient } from "@prisma/client";

const prisma = new PrismaClient();

async function main() {
  // إنشاء مطور
  const dev = await prisma.developer.create({
    data: {
      name: "Alajlan Real Estate",
      description: "Leading developer in Riyadh",
      contactInfo: { email: "info@alajlan.sa", phone: "+9665XXXXXXX" }
    }
  });

  console.log("✅ Developer created:", dev);
}

main()
  .catch(e => console.error(e))
  .finally(async () => await prisma.$disconnect());
