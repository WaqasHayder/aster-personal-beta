import { NextResponse } from "next/server";
import { requireAdmin } from "@/lib/auth";
import { prisma } from "@/lib/prisma";

export async function GET() {
  const auth = await requireAdmin();
  if (auth.error) return auth.error;

  try {
    const thirtyDaysAgo = new Date(Date.now() - 30 * 24 * 60 * 60 * 1000);

    const [
      usageRecords,
      totalChats30d,
      configuredModels,
      totalUsers,
      totalProviders,
      verifiedProviders,
    ] = await Promise.all([
      prisma.usageRecord.findMany({
        where: { createdAt: { gte: thirtyDaysAgo } },
        orderBy: { createdAt: "desc" },
      }),
      prisma.conversation.count({
        where: { createdAt: { gte: thirtyDaysAgo } },
      }),
      prisma.aIModel.count({
        where: {
          isEnabled: true,
          provider: { isEnabled: true, isVerified: true },
        },
      }),
      prisma.user.count(),
      prisma.aIProvider.count(),
      prisma.aIProvider.count({ where: { isEnabled: true, isVerified: true } }),
    ]);

    const totalTokens30d = usageRecords.reduce((sum, r) => sum + r.totalTokens, 0);
    const activeUserIds = new Set(usageRecords.map((r) => r.userId));
    const totalRequests = usageRecords.length;
    const successfulRequests = usageRecords.filter((r) => r.success).length;
    const avgLatencyMs =
      totalRequests > 0
        ? Math.round(
            usageRecords.reduce((sum, r) => sum + r.latencyMs, 0) / totalRequests
          )
        : 0;
    const successRate =
      totalRequests > 0
        ? Math.round((successfulRequests / totalRequests) * 1000) / 10
        : 100;

    const recentErrors = usageRecords
      .filter((r) => !r.success)
      .slice(0, 15)
      .map((r) => ({
        id: r.id,
        modelName: r.modelName,
        providerSlug: r.providerSlug,
        requestType: r.requestType,
        errorMessage: r.errorMessage || "Unknown error",
        createdAt: r.createdAt.toISOString(),
      }));

    const modelMap = new Map<
      string,
      {
        modelName: string;
        providerSlug: string;
        requests: number;
        totalTokens: number;
        totalLatency: number;
        errors: number;
      }
    >();

    for (const r of usageRecords) {
      const key = `${r.providerSlug}::${r.modelName}`;
      const entry = modelMap.get(key) ?? {
        modelName: r.modelName,
        providerSlug: r.providerSlug,
        requests: 0,
        totalTokens: 0,
        totalLatency: 0,
        errors: 0,
      };
      entry.requests += 1;
      entry.totalTokens += r.totalTokens;
      entry.totalLatency += r.latencyMs;
      if (!r.success) entry.errors += 1;
      modelMap.set(key, entry);
    }

    const perModelUsage = Array.from(modelMap.values())
      .map((m) => ({
        modelName: m.modelName,
        providerSlug: m.providerSlug,
        requests: m.requests,
        totalTokens: m.totalTokens,
        avgLatencyMs:
          m.requests > 0 ? Math.round(m.totalLatency / m.requests) : 0,
        errors: m.errors,
      }))
      .sort((a, b) => b.totalTokens - a.totalTokens);

    return NextResponse.json({
      stats: {
        totalTokens30d,
        activeUsers30d: activeUserIds.size,
        totalChats30d,
        configuredModels,
        totalUsers,
        totalProviders,
        verifiedProviders,
        totalRequests30d: totalRequests,
        avgLatencyMs,
        successRate,
      },
      recentErrors,
      perModelUsage,
    });
  } catch (err) {
    console.error("[admin/overview] GET error:", err);
    return NextResponse.json(
      { error: "Failed to load admin overview." },
      { status: 500 }
    );
  }
}
