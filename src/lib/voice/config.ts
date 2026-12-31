import { prisma } from "@/lib/prisma";
import { decryptSecret, encryptSecret } from "@/lib/crypto";
import {
  discoverVoiceCapabilities,
  invalidateVoiceCapabilitiesCache,
  invalidateVoiceConfigCache,
  maskVoiceOrigin,
  redactVoiceSecrets,
  validateVoiceOrigin,
  VoiceEngineError,
  type VoiceCapabilities,
} from "./gradio-client";

const KEY_URL_ENC = "voice_engine_url_encrypted";
const KEY_ENABLED = "voice_engine_enabled";
const KEY_ADMIN_ONLY = "voice_engine_admin_only";
const KEY_LAST_CHECKED_AT = "voice_engine_last_checked_at";
const KEY_LAST_STATUS = "voice_engine_last_status"; // online | offline | expired | unconfigured
const KEY_LAST_ERROR = "voice_engine_last_error";
const KEY_ENDPOINTS = "voice_engine_endpoints";
const KEY_LAST_LATENCY = "voice_engine_last_latency_ms";

async function readSettingMap(): Promise<Map<string, string>> {
  const rows = await prisma.appSetting.findMany({
    where: {
      key: {
        in: [
          KEY_URL_ENC,
          KEY_ENABLED,
          KEY_ADMIN_ONLY,
          KEY_LAST_CHECKED_AT,
          KEY_LAST_STATUS,
          KEY_LAST_ERROR,
          KEY_ENDPOINTS,
          KEY_LAST_LATENCY,
        ],
      },
    },
  });
  return new Map(rows.map((r) => [r.key, r.value]));
}

async function upsertSettings(entries: Array<[string, string]>): Promise<void> {
  await prisma.$transaction(
    entries.map(([key, value]) =>
      prisma.appSetting.upsert({
        where: { key },
        create: { key, value },
        update: { value },
      })
    )
  );
}

export async function getVoiceEngineOrigin(): Promise<string | null> {
  const map = await readSettingMap();
  const enc = map.get(KEY_URL_ENC);
  if (enc) {
    try {
      const decrypted = decryptSecret(enc);
      return validateVoiceOrigin(decrypted);
    } catch {
      return null;
    }
  }
  const envUrl = process.env.VOICE_ENGINE_URL?.trim();
  if (envUrl) {
    try {
      return validateVoiceOrigin(envUrl);
    } catch {
      return null;
    }
  }
  return null;
}

export async function getVoiceEngineSettings() {
  const map = await readSettingMap();
  const enabled = (map.get(KEY_ENABLED) ?? "true") !== "false";
  // Default to admin-only until authenticated/isolated gateway is configured
  const adminOnly = (map.get(KEY_ADMIN_ONLY) ?? "true") !== "false";
  const lastStatus = map.get(KEY_LAST_STATUS) || "unconfigured";
  const lastCheckedAt = map.get(KEY_LAST_CHECKED_AT) || null;
  const lastError = map.get(KEY_LAST_ERROR) || null;
  const lastLatencyMs = Number(map.get(KEY_LAST_LATENCY) || 0) || null;
  let endpoints: string[] = [];
  try {
    const parsed = JSON.parse(map.get(KEY_ENDPOINTS) || "[]");
    if (Array.isArray(parsed)) endpoints = parsed.filter((x): x is string => typeof x === "string");
  } catch {
    endpoints = [];
  }

  let origin: string | null = null;
  let source: "database" | "env" | "none" = "none";
  const enc = map.get(KEY_URL_ENC);
  if (enc) {
    try {
      origin = validateVoiceOrigin(decryptSecret(enc));
      source = "database";
    } catch {
      origin = null;
      source = "database";
    }
  } else if (process.env.VOICE_ENGINE_URL?.trim()) {
    try {
      origin = validateVoiceOrigin(process.env.VOICE_ENGINE_URL.trim());
      source = "env";
    } catch {
      origin = null;
      source = "env";
    }
  }

  return {
    configured: Boolean(origin),
    source,
    maskedOrigin: maskVoiceOrigin(origin),
    enabled,
    adminOnly,
    lastStatus: origin ? lastStatus : "unconfigured",
    lastCheckedAt,
    lastError: lastError ? redactVoiceSecrets(lastError) : null,
    lastLatencyMs,
    endpoints,
  };
}

export async function saveVoiceEngineSettings(input: {
  origin?: string;
  clearOrigin?: boolean;
  enabled?: boolean;
  adminOnly?: boolean;
}) {
  const updates: Array<[string, string]> = [];

  if (input.clearOrigin) {
    await prisma.appSetting.deleteMany({ where: { key: KEY_URL_ENC } });
    invalidateVoiceConfigCache();
    invalidateVoiceCapabilitiesCache();
    updates.push([KEY_LAST_STATUS, "unconfigured"]);
    updates.push([KEY_LAST_ERROR, ""]);
    updates.push([KEY_ENDPOINTS, "[]"]);
  } else if (typeof input.origin === "string" && input.origin.trim()) {
    const validated = validateVoiceOrigin(input.origin);
    invalidateVoiceConfigCache();
    invalidateVoiceCapabilitiesCache();
    updates.push([KEY_URL_ENC, encryptSecret(validated)]);
    updates.push([KEY_LAST_STATUS, "unverified"]);
    updates.push([KEY_LAST_ERROR, ""]);
  }

  if (typeof input.enabled === "boolean") {
    updates.push([KEY_ENABLED, String(input.enabled)]);
  }
  if (typeof input.adminOnly === "boolean") {
    updates.push([KEY_ADMIN_ONLY, String(input.adminOnly)]);
  }

  if (updates.length > 0) {
    await upsertSettings(updates);
  }
  return getVoiceEngineSettings();
}

export async function testVoiceEngineConnection(candidateOrigin?: string): Promise<{
  ok: boolean;
  status: "online" | "offline" | "expired" | "unconfigured";
  latencyMs: number | null;
  error: string | null;
  capabilities: VoiceCapabilities | null;
  settings: Awaited<ReturnType<typeof getVoiceEngineSettings>>;
}> {
  let origin: string | null = null;
  let shouldPersist = true;

  if (typeof candidateOrigin === "string" && candidateOrigin.trim()) {
    origin = validateVoiceOrigin(candidateOrigin);
    shouldPersist = false;
  } else {
    origin = await getVoiceEngineOrigin();
  }

  if (!origin) {
    return {
      ok: false,
      status: "unconfigured",
      latencyMs: null,
      error: "No Voice Engine URL is configured.",
      capabilities: null,
      settings: await getVoiceEngineSettings(),
    };
  }

  const now = new Date().toISOString();
  try {
    const { capabilities, latencyMs } = await discoverVoiceCapabilities(origin, fetch, {
      forceRefresh: true,
    });
    if (shouldPersist) {
      await upsertSettings([
        [KEY_LAST_STATUS, "online"],
        [KEY_LAST_CHECKED_AT, now],
        [KEY_LAST_ERROR, ""],
        [KEY_LAST_LATENCY, String(latencyMs)],
        [KEY_ENDPOINTS, JSON.stringify(capabilities.endpoints)],
      ]);
    }
    return {
      ok: true,
      status: "online",
      latencyMs,
      error: null,
      capabilities,
      settings: await getVoiceEngineSettings(),
    };
  } catch (err) {
    const voiceErr =
      err instanceof VoiceEngineError
        ? err
        : new VoiceEngineError(
            err instanceof Error ? err.message : "Connection failed",
            "OFFLINE",
            503
          );
    const status = voiceErr.code === "EXPIRED" ? "expired" : "offline";
    if (shouldPersist) {
      await upsertSettings([
        [KEY_LAST_STATUS, status],
        [KEY_LAST_CHECKED_AT, now],
        [KEY_LAST_ERROR, redactVoiceSecrets(voiceErr.message)],
        [KEY_LAST_LATENCY, "0"],
      ]);
    }
    return {
      ok: false,
      status,
      latencyMs: null,
      error: redactVoiceSecrets(voiceErr.message),
      capabilities: null,
      settings: await getVoiceEngineSettings(),
    };
  }
}

export async function getVoicePublicStatus(userRole: string) {
  const s = await getVoiceEngineSettings();
  const isAdmin = userRole === "ADMIN";
  const canGenerate = s.enabled && s.configured && (!s.adminOnly || isAdmin);

  return {
    configured: s.configured,
    enabled: s.enabled,
    adminOnly: s.adminOnly,
    canGenerate,
    status: s.lastStatus,
    lastCheckedAt: s.lastCheckedAt,
    lastError: s.lastError,
    lastLatencyMs: s.lastLatencyMs,
    supportedSections: {
      clone: s.endpoints.length === 0 || (s.endpoints.includes("/prepare_reference") && s.endpoints.includes("/synthesise")),
      transcribe: s.endpoints.length === 0 || s.endpoints.includes("/transcribe"),
      design: s.endpoints.length === 0 || s.endpoints.includes("/design_voice"),
      mix: s.endpoints.length === 0 || s.endpoints.includes("/mix_voice"),
      dialogue: s.endpoints.length === 0 || s.endpoints.includes("/make_scene"),
      narrate: s.endpoints.length === 0 || s.endpoints.includes("/narr_step"),
      library: true, // Strictly per-user private Aster storage (StoredFile kind=voice_audio)
    },
    models: [
      {
        id: "qwen",
        label: "Qwen3-TTS 1.7B",
        description: "High-clarity voice cloning and design.",
      },
      {
        id: "zonos3-mini",
        label: "Zonos3-mini",
        description: "Fast expressive synthesis.",
      },
    ],
  };
}
