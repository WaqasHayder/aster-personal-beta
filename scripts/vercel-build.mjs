/**
 * Vercel Build Helper — Switches Prisma schema to PostgreSQL only during Vercel builds,
 * generates the Prisma Client, and runs `next build`.
 * Leaves local SQLite development schema untouched outside Vercel.
 */
import { copyFileSync } from "fs";
import { execSync } from "child_process";
import path from "path";

const root = process.cwd();
const pgSchema = path.join(root, "prisma", "schema.postgresql.prisma");
const activeSchema = path.join(root, "prisma", "schema.prisma");

if (process.env.VERCEL === "1" || process.env.DB_PROVIDER === "postgresql") {
  console.log("[vercel-build] Selecting PostgreSQL Prisma schema...");
  copyFileSync(pgSchema, activeSchema);
}

console.log("[vercel-build] Running prisma generate...");
execSync("npx prisma generate", { stdio: "inherit" });

console.log("[vercel-build] Running next build...");
execSync("npx next build", { stdio: "inherit" });
