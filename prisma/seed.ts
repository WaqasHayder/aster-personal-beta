import { PrismaClient } from "@prisma/client";
import { randomBytes, scryptSync } from "crypto";

const prisma = new PrismaClient();

function hashPassword(password: string): string {
  const salt = randomBytes(16).toString("hex");
  const derived = scryptSync(password, salt, 64).toString("hex");
  return `${salt}:${derived}`;
}

async function main() {
  // 1. Default application settings
  const defaultSettings: Array<{ key: string; value: string }> = [
    { key: "registration_enabled", value: "true" },
    { key: "rate_limit_rpm", value: "60" },
    { key: "max_upload_mb", value: "20" },
    { key: "feature_canvas", value: "true" },
    { key: "feature_memory", value: "true" },
    { key: "feature_projects", value: "true" },
    { key: "feature_image_gen", value: "true" },
    { key: "feature_web_research", value: "true" },
  ];

  for (const s of defaultSettings) {
    await prisma.appSetting.upsert({
      where: { key: s.key },
      update: {},
      create: s,
    });
  }

  // 2. Seed unconfigured provider templates (disabled and unverified by default —
  // never shown as connected until an administrator adds credentials and tests connection)
  const providerTemplates = [
    {
      name: "OpenAI",
      slug: "openai",
      type: "openai",
      baseUrl: process.env.OPENAI_BASE_URL || "https://api.openai.com/v1",
    },
    {
      name: "Anthropic",
      slug: "anthropic",
      type: "anthropic",
      baseUrl: "https://api.anthropic.com/v1",
    },
    {
      name: "Google Gemini",
      slug: "gemini",
      type: "gemini",
      baseUrl: "https://generativelanguage.googleapis.com/v1beta",
    },
    {
      name: "DeepSeek",
      slug: "deepseek",
      type: "deepseek",
      baseUrl: "https://api.deepseek.com/v1",
    },
    {
      name: "Ollama",
      slug: "ollama",
      type: "ollama",
      baseUrl: process.env.OLLAMA_BASE_URL || "http://localhost:11434",
    },
  ];

  for (const p of providerTemplates) {
    await prisma.aIProvider.upsert({
      where: { slug: p.slug },
      update: {},
      create: {
        name: p.name,
        slug: p.slug,
        type: p.type,
        baseUrl: p.baseUrl,
        isEnabled: false,
        isVerified: false,
      },
    });
  }

  // 3. Optional initial admin account if SEED_ADMIN_EMAIL + SEED_ADMIN_PASSWORD are provided
  const adminEmail = process.env.SEED_ADMIN_EMAIL;
  const adminPassword = process.env.SEED_ADMIN_PASSWORD;
  if (adminEmail && adminPassword) {
    const existing = await prisma.user.findUnique({ where: { email: adminEmail.toLowerCase() } });
    if (!existing) {
      await prisma.user.create({
        data: {
          email: adminEmail.toLowerCase(),
          name: process.env.SEED_ADMIN_NAME || "Aster Administrator",
          firstName: (process.env.SEED_ADMIN_NAME || "Aster").split(" ")[0],
          passwordHash: hashPassword(adminPassword),
          role: "ADMIN",
          emailVerified: new Date(),
          preferences: { create: {} },
        },
      });
      console.log(`Seeded admin account: ${adminEmail}`);
    }
  }

  console.log("Aster AI database seed complete.");
}

main()
  .catch((e) => {
    console.error(e);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
