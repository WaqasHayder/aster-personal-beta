import { randomUUID } from "crypto";
import { promises as fs } from "fs";
import path from "path";

export const DEFAULT_MAX_FILE_SIZE =
  Number(process.env.MAX_UPLOAD_SIZE_MB || 20) * 1024 * 1024;

export const STORAGE_ROOT = process.env.STORAGE_ROOT
  ? path.resolve(process.env.STORAGE_ROOT)
  : path.resolve(process.cwd(), "storage", "uploads");

export type StorageBackend = "local" | "supabase";

export function getStorageBackend(): StorageBackend {
  const explicit = process.env.STORAGE_BACKEND?.trim().toLowerCase();
  if (explicit === "supabase") return "supabase";
  if (explicit === "local") return "local";
  if (process.env.SUPABASE_URL?.trim() && process.env.SUPABASE_SERVICE_ROLE_KEY?.trim()) {
    return "supabase";
  }
  return "local";
}

function getSupabaseStorageConfig() {
  const url = process.env.SUPABASE_URL?.trim().replace(/\/+$/, "");
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY?.trim();
  const bucket = process.env.SUPABASE_STORAGE_BUCKET?.trim() || "aster-private";
  if (!url || !serviceKey) {
    throw new Error(
      "Supabase Storage is enabled but SUPABASE_URL or SUPABASE_SERVICE_ROLE_KEY is missing."
    );
  }
  return { url, serviceKey, bucket };
}

function normalizeObjectKey(storagePath: string): string {
  const normalized = storagePath.replace(/\\/g, "/").replace(/^\/+/, "");
  if (!normalized || normalized.includes("..") || normalized.includes("\0")) {
    throw new Error("Invalid storage object path");
  }
  return normalized;
}

function encodeObjectPath(objectKey: string): string {
  return objectKey
    .split("/")
    .map((segment) => encodeURIComponent(segment))
    .join("/");
}

export function assertUserOwnsStoragePath(userId: string, storagePath: string): string {
  const safeUserId = sanitizeUserId(userId);
  const key = normalizeObjectKey(storagePath);
  if (!key.startsWith(`${safeUserId}/`)) {
    throw new Error("Storage path does not belong to authenticated user");
  }
  return key;
}

const ALLOWED_EXTENSIONS = new Set([
  // Images
  ".png",
  ".jpg",
  ".jpeg",
  ".webp",
  ".gif",
  ".svg",
  // Audio (Voice Studio private storage)
  ".wav",
  ".mp3",
  ".m4a",
  ".ogg",
  ".webm",
  ".flac",
  // Documents & data
  ".pdf",
  ".txt",
  ".md",
  ".markdown",
  ".csv",
  ".tsv",
  ".json",
  ".xml",
  ".yaml",
  ".yml",
  ".toml",
  ".ini",
  ".env",
  ".log",
  // Code
  ".js",
  ".jsx",
  ".ts",
  ".tsx",
  ".mjs",
  ".cjs",
  ".py",
  ".rb",
  ".go",
  ".rs",
  ".java",
  ".kt",
  ".c",
  ".cpp",
  ".h",
  ".hpp",
  ".cs",
  ".php",
  ".swift",
  ".sql",
  ".sh",
  ".bash",
  ".zsh",
  ".ps1",
  ".html",
  ".htm",
  ".css",
  ".scss",
  ".sass",
  ".less",
  ".vue",
  ".svelte",
  ".prisma",
  ".graphql",
  ".gql",
  ".dockerfile",
]);

const ALLOWED_MIME_PREFIXES = [
  "image/",
  "text/",
  "audio/",
];

const ALLOWED_EXACT_MIMES = new Set([
  "application/pdf",
  "application/json",
  "application/xml",
  "application/javascript",
  "application/typescript",
  "application/x-javascript",
  "application/x-typescript",
  "application/x-yaml",
  "application/yaml",
  "application/sql",
  "application/x-sh",
  "application/octet-stream", // fallback when browser sends unknown MIME for allowed code extensions
]);

const TEXT_EXTRACTABLE_EXTENSIONS = new Set([
  ".txt",
  ".md",
  ".markdown",
  ".csv",
  ".tsv",
  ".json",
  ".xml",
  ".yaml",
  ".yml",
  ".toml",
  ".ini",
  ".log",
  ".js",
  ".jsx",
  ".ts",
  ".tsx",
  ".mjs",
  ".cjs",
  ".py",
  ".rb",
  ".go",
  ".rs",
  ".java",
  ".kt",
  ".c",
  ".cpp",
  ".h",
  ".hpp",
  ".cs",
  ".php",
  ".swift",
  ".sql",
  ".sh",
  ".bash",
  ".zsh",
  ".ps1",
  ".html",
  ".htm",
  ".css",
  ".scss",
  ".sass",
  ".less",
  ".vue",
  ".svelte",
  ".prisma",
  ".graphql",
  ".gql",
]);

const CODE_EXTENSIONS = new Set([
  ".js",
  ".jsx",
  ".ts",
  ".tsx",
  ".mjs",
  ".cjs",
  ".py",
  ".rb",
  ".go",
  ".rs",
  ".java",
  ".kt",
  ".c",
  ".cpp",
  ".h",
  ".hpp",
  ".cs",
  ".php",
  ".swift",
  ".sql",
  ".sh",
  ".bash",
  ".zsh",
  ".ps1",
  ".html",
  ".htm",
  ".css",
  ".scss",
  ".sass",
  ".less",
  ".vue",
  ".svelte",
  ".prisma",
  ".graphql",
  ".gql",
  ".json",
  ".yaml",
  ".yml",
  ".xml",
  ".toml",
]);

const IMAGE_EXTENSIONS = new Set([".png", ".jpg", ".jpeg", ".webp", ".gif", ".svg"]);

export function sanitizeFileName(rawName: string): string {
  const base = path.basename(rawName).trim();
  const cleaned = base
    .replace(/[^a-zA-Z0-9._-]/g, "_")
    .replace(/_{2,}/g, "_")
    .replace(/^\.+/, "");
  return cleaned.slice(0, 120) || "file";
}

export function sanitizeUserId(userId: string): string {
  const safe = userId.replace(/[^a-zA-Z0-9_-]/g, "");
  if (!safe || safe !== userId) {
    throw new Error("Invalid user identifier");
  }
  return safe;
}

export function classifyFileKind(
  fileName: string,
  mimeType: string,
  isGenerated = false
): "image" | "generated_image" | "document" | "code" | "other" {
  if (isGenerated) return "generated_image";
  const ext = path.extname(fileName).toLowerCase();
  if (mimeType.startsWith("image/") || IMAGE_EXTENSIONS.has(ext)) {
    return "image";
  }
  if (CODE_EXTENSIONS.has(ext)) {
    return "code";
  }
  if (
    ext === ".pdf" ||
    ext === ".txt" ||
    ext === ".md" ||
    ext === ".markdown" ||
    ext === ".csv" ||
    ext === ".tsv" ||
    mimeType === "application/pdf" ||
    mimeType.startsWith("text/")
  ) {
    return "document";
  }
  return "other";
}

export function validateFileUpload(
  fileName: string,
  mimeType: string,
  size: number,
  maxBytes = DEFAULT_MAX_FILE_SIZE
): { valid: true } | { valid: false; error: string } {
  if (size <= 0) {
    return { valid: false, error: "File is empty." };
  }
  if (size > maxBytes) {
    const maxMb = Math.round(maxBytes / (1024 * 1024));
    return { valid: false, error: `File exceeds the maximum allowed size of ${maxMb}MB.` };
  }

  const ext = path.extname(fileName).toLowerCase();
  const extAllowed = ALLOWED_EXTENSIONS.has(ext);
  const mimeAllowed =
    ALLOWED_MIME_PREFIXES.some((p) => mimeType.startsWith(p)) ||
    ALLOWED_EXACT_MIMES.has(mimeType);

  if (!extAllowed) {
    return {
      valid: false,
      error: `File type "${ext || "unknown"}" is not supported. Allowed: images, PDF, Markdown, text, CSV, JSON, and code files.`,
    };
  }
  if (mimeType && !mimeAllowed) {
    return {
      valid: false,
      error: `MIME type "${mimeType}" is not allowed.`,
    };
  }

  return { valid: true };
}

export function extractTextFromBuffer(
  buffer: Buffer,
  fileName: string,
  mimeType: string,
  maxChars = 100_000
): string | null {
  const ext = path.extname(fileName).toLowerCase();
  if (!TEXT_EXTRACTABLE_EXTENSIONS.has(ext) && !mimeType.startsWith("text/")) {
    return null;
  }
  try {
    const text = buffer.toString("utf8");
    // Reject binary content containing null bytes
    if (text.includes("\u0000")) return null;
    return text.length > maxChars ? `${text.slice(0, maxChars)}\n... [truncated]` : text;
  } catch {
    return null;
  }
}

export function resolveSafeStoragePath(relativeStoragePath: string): string {
  const normalized = path.normalize(relativeStoragePath);
  const resolved = path.resolve(STORAGE_ROOT, normalized);
  if (!resolved.startsWith(STORAGE_ROOT + path.sep) && resolved !== STORAGE_ROOT) {
    throw new Error("Path traversal detected");
  }
  return resolved;
}

export async function saveUploadedFile(params: {
  userId: string;
  originalName: string;
  mimeType: string;
  buffer: Buffer;
  maxBytes?: number;
  isGenerated?: boolean;
}): Promise<{
  storagePath: string;
  safeName: string;
  kind: "image" | "generated_image" | "document" | "code" | "other";
  extractedText: string | null;
}> {
  const safeUserId = sanitizeUserId(params.userId);
  const safeName = sanitizeFileName(params.originalName);
  const validation = validateFileUpload(
    safeName,
    params.mimeType,
    params.buffer.length,
    params.maxBytes ?? DEFAULT_MAX_FILE_SIZE
  );
  if (!validation.valid) {
    throw new Error(validation.error);
  }

  const uniqueName = `${randomUUID()}-${safeName}`;
  const relativePath = `${safeUserId}/${uniqueName}`;
  const kind = classifyFileKind(safeName, params.mimeType, params.isGenerated);
  const extractedText =
    kind === "image" || kind === "generated_image"
      ? null
      : extractTextFromBuffer(params.buffer, safeName, params.mimeType);

  if (getStorageBackend() === "supabase") {
    const { url, serviceKey, bucket } = getSupabaseStorageConfig();
    const res = await fetch(
      `${url}/storage/v1/object/${encodeURIComponent(bucket)}/${encodeObjectPath(relativePath)}`,
      {
        method: "POST",
        headers: {
          Authorization: `Bearer ${serviceKey}`,
          apikey: serviceKey,
          "Content-Type": params.mimeType || "application/octet-stream",
          "x-upsert": "false",
        },
        body: new Uint8Array(params.buffer),
      }
    );
    if (!res.ok) {
      throw new Error(`Private Supabase upload failed (HTTP ${res.status}).`);
    }
    return { storagePath: relativePath, safeName, kind, extractedText };
  }

  const userDir = path.resolve(STORAGE_ROOT, safeUserId);
  if (!userDir.startsWith(STORAGE_ROOT + path.sep)) {
    throw new Error("Invalid storage directory");
  }
  await fs.mkdir(userDir, { recursive: true });
  const absolutePath = resolveSafeStoragePath(relativePath);
  await fs.writeFile(absolutePath, params.buffer);

  return {
    storagePath: relativePath,
    safeName,
    kind,
    extractedText,
  };
}

export async function createSignedDirectUpload(params: {
  userId: string;
  originalName: string;
  mimeType: string;
  size: number;
  maxBytes?: number;
}): Promise<{
  storagePath: string;
  safeName: string;
  kind: "image" | "generated_image" | "document" | "code" | "other";
  uploadUrl: string;
  token: string;
}> {
  if (getStorageBackend() !== "supabase") {
    throw new Error("Signed direct upload requires Supabase Storage backend.");
  }

  const safeUserId = sanitizeUserId(params.userId);
  const safeName = sanitizeFileName(params.originalName);
  const validation = validateFileUpload(
    safeName,
    params.mimeType,
    params.size,
    params.maxBytes ?? DEFAULT_MAX_FILE_SIZE
  );
  if (!validation.valid) {
    throw new Error(validation.error);
  }

  const uniqueName = `${randomUUID()}-${safeName}`;
  const storagePath = `${safeUserId}/${uniqueName}`;
  const kind = classifyFileKind(safeName, params.mimeType, false);
  const { url, serviceKey, bucket } = getSupabaseStorageConfig();

  const res = await fetch(
    `${url}/storage/v1/object/upload/sign/${encodeURIComponent(bucket)}/${encodeObjectPath(
      storagePath
    )}`,
    {
      method: "POST",
      headers: {
        Authorization: `Bearer ${serviceKey}`,
        apikey: serviceKey,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({}),
    }
  );

  if (!res.ok) {
    throw new Error(`Could not create signed upload URL (HTTP ${res.status}).`);
  }

  const data = (await res.json()) as { url?: string; token?: string };
  if (!data.url) {
    throw new Error("Supabase did not return a signed upload URL.");
  }

  const uploadUrl = data.url.startsWith("http")
    ? data.url
    : `${url}/storage/v1${data.url.startsWith("/") ? "" : "/"}${data.url}`;

  return {
    storagePath,
    safeName,
    kind,
    uploadUrl,
    token: data.token || "",
  };
}

export async function verifyStoredObjectMetadata(
  userId: string,
  storagePath: string
): Promise<{ exists: boolean; size: number; contentType: string | null }> {
  const key = assertUserOwnsStoragePath(userId, storagePath);

  if (getStorageBackend() === "supabase") {
    const { url, serviceKey, bucket } = getSupabaseStorageConfig();
    const res = await fetch(
      `${url}/storage/v1/object/info/authenticated/${encodeURIComponent(
        bucket
      )}/${encodeObjectPath(key)}`,
      {
        method: "GET",
        headers: {
          Authorization: `Bearer ${serviceKey}`,
          apikey: serviceKey,
        },
      }
    );
    if (res.status === 404) {
      return { exists: false, size: 0, contentType: null };
    }
    if (!res.ok) {
      throw new Error(`Failed to verify uploaded object metadata (HTTP ${res.status}).`);
    }
    const info = (await res.json()) as {
      size?: number;
      contentType?: string;
      metadata?: { size?: number; mimetype?: string };
    };
    return {
      exists: true,
      size: Number(info.size ?? info.metadata?.size ?? 0),
      contentType: info.contentType ?? info.metadata?.mimetype ?? null,
    };
  }

  try {
    const absolutePath = resolveSafeStoragePath(key);
    const stat = await fs.stat(absolutePath);
    return { exists: true, size: stat.size, contentType: null };
  } catch {
    return { exists: false, size: 0, contentType: null };
  }
}

export async function createSignedDownloadUrl(
  storagePath: string,
  expiresInSeconds = 60
): Promise<string | null> {
  if (getStorageBackend() !== "supabase") return null;
  const key = normalizeObjectKey(storagePath);
  const { url, serviceKey, bucket } = getSupabaseStorageConfig();
  const res = await fetch(
    `${url}/storage/v1/object/sign/${encodeURIComponent(bucket)}/${encodeObjectPath(key)}`,
    {
      method: "POST",
      headers: {
        Authorization: `Bearer ${serviceKey}`,
        apikey: serviceKey,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ expiresIn: expiresInSeconds }),
    }
  );
  if (!res.ok) return null;
  const data = (await res.json()) as { signedURL?: string };
  if (!data.signedURL) return null;
  return data.signedURL.startsWith("http")
    ? data.signedURL
    : `${url}/storage/v1${data.signedURL.startsWith("/") ? "" : "/"}${data.signedURL}`;
}

export async function checkStorageHealth(): Promise<{
  ok: boolean;
  backend: StorageBackend;
}> {
  const backend = getStorageBackend();
  if (backend === "supabase") {
    try {
      const { url, serviceKey, bucket } = getSupabaseStorageConfig();
      const res = await fetch(
        `${url}/storage/v1/bucket/${encodeURIComponent(bucket)}`,
        {
          method: "GET",
          headers: {
            Authorization: `Bearer ${serviceKey}`,
            apikey: serviceKey,
          },
        }
      );
      return { ok: res.ok, backend };
    } catch {
      return { ok: false, backend };
    }
  }

  try {
    await fs.mkdir(STORAGE_ROOT, { recursive: true });
    await fs.access(STORAGE_ROOT);
    return { ok: true, backend };
  } catch {
    return { ok: false, backend };
  }
}

export async function readStoredFile(relativeStoragePath: string): Promise<Buffer> {
  if (getStorageBackend() === "supabase") {
    const key = normalizeObjectKey(relativeStoragePath);
    const { url, serviceKey, bucket } = getSupabaseStorageConfig();
    const res = await fetch(
      `${url}/storage/v1/object/authenticated/${encodeURIComponent(
        bucket
      )}/${encodeObjectPath(key)}`,
      {
        method: "GET",
        headers: {
          Authorization: `Bearer ${serviceKey}`,
          apikey: serviceKey,
        },
      }
    );
    if (!res.ok) {
      throw new Error(`Failed to read private stored object (HTTP ${res.status}).`);
    }
    const arrayBuffer = await res.arrayBuffer();
    return Buffer.from(arrayBuffer);
  }

  const absolutePath = resolveSafeStoragePath(relativeStoragePath);
  return fs.readFile(absolutePath);
}

export async function deleteStoredFile(relativeStoragePath: string): Promise<void> {
  if (getStorageBackend() === "supabase") {
    const key = normalizeObjectKey(relativeStoragePath);
    const { url, serviceKey, bucket } = getSupabaseStorageConfig();
    const res = await fetch(
      `${url}/storage/v1/object/${encodeURIComponent(bucket)}/${encodeObjectPath(key)}`,
      {
        method: "DELETE",
        headers: {
          Authorization: `Bearer ${serviceKey}`,
          apikey: serviceKey,
        },
      }
    );
    if (!res.ok && res.status !== 404) {
      throw new Error(`Failed to delete private stored object (HTTP ${res.status}).`);
    }
    return;
  }

  try {
    const absolutePath = resolveSafeStoragePath(relativeStoragePath);
    await fs.unlink(absolutePath);
  } catch (err: unknown) {
    if ((err as NodeJS.ErrnoException)?.code !== "ENOENT") {
      throw err;
    }
  }
}
