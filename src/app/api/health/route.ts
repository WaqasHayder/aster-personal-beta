import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { checkStorageHealth } from "@/lib/storage";

export const dynamic = "force-dynamic";

export async function GET() {
  const startedAt = Date.now();
  let dbStatus: "ok" | "error" = "ok";

  try {
    await prisma.$queryRaw`SELECT 1`;
  } catch {
    dbStatus = "error";
  }

  const storageCheck = await checkStorageHealth();
  const storageStatus = storageCheck.ok ? "ok" : "error";
  const healthy = dbStatus === "ok" && storageStatus === "ok";

  return NextResponse.json(
    {
      status: healthy ? "ok" : "degraded",
      checks: {
        database: dbStatus,
        storage: storageStatus,
        storageBackend: storageCheck.backend,
      },
      uptimeSeconds: Math.floor(process.uptime()),
      latencyMs: Date.now() - startedAt,
      timestamp: new Date().toISOString(),
    },
    {
      status: healthy ? 200 : 503,
      headers: {
        "Cache-Control": "no-store",
      },
    }
  );
}
