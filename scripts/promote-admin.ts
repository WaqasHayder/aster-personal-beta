/**
 * Aster AI — Secure Server-Side Administrator Initialization CLI
 *
 * Promotes an explicitly named existing user account to ADMIN role.
 * Must be executed locally/server-side by an authorized operator.
 * Public registration never grants ADMIN privileges.
 *
 * Usage:
 *   npm run admin:promote -- --email owner@example.com
 *   npm run admin:promote -- --email owner@example.com --verify-email
 */

import { PrismaClient } from "@prisma/client";

const prisma = new PrismaClient();

function parseArgs(argv: string[]) {
  let email = "";
  let verifyEmail = false;
  let demote = false;

  for (let i = 0; i < argv.length; i++) {
    const arg = argv[i];
    if (arg === "--email" && argv[i + 1]) {
      email = argv[++i].trim().toLowerCase();
    } else if (arg.startsWith("--email=")) {
      email = arg.slice("--email=".length).trim().toLowerCase();
    } else if (arg === "--verify-email") {
      verifyEmail = true;
    } else if (arg === "--demote") {
      demote = true;
    }
  }
  return { email, verifyEmail, demote };
}

async function main() {
  const { email, verifyEmail, demote } = parseArgs(process.argv.slice(2));
  if (!email || !email.includes("@")) {
    console.error("Usage: npm run admin:promote -- --email <user-email> [--verify-email] [--demote]");
    process.exit(1);
  }

  const user = await prisma.user.findUnique({ where: { email } });
  if (!user) {
    console.error(`Error: No user found with email "${email}".`);
    process.exit(1);
  }

  const targetRole = demote ? "USER" : "ADMIN";
  const updated = await prisma.user.update({
    where: { id: user.id },
    data: {
      role: targetRole,
      ...(verifyEmail && !user.emailVerified ? { emailVerified: new Date() } : {}),
    },
    select: {
      id: true,
      email: true,
      name: true,
      role: true,
      emailVerified: true,
    },
  });

  console.log(
    `[Aster Admin Init] Updated ${updated.email} (${updated.name}) -> role=${updated.role}, emailVerified=${updated.emailVerified ? updated.emailVerified.toISOString() : "unverified"}`
  );
}

main()
  .catch((err) => {
    console.error("[Aster Admin Init] Failed:", err);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
