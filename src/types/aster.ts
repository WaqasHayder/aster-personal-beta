export interface UserDTO {
  id: string;
  email: string;
  name: string;
  firstName: string | null;
  avatarUrl: string | null;
  role: "USER" | "ADMIN" | string;
  emailVerified: string | null;
  createdAt?: string;
}

export interface UserPreferenceDTO {
  theme: "dark" | "light" | "system";
  fontSize: "compact" | "default" | "comfortable";
  reducedMotion: boolean;
  sidebarCollapsed: boolean;
  memoryEnabled: boolean;
  customInstructions: string;
  responseStyle: "concise" | "balanced" | "detailed" | "technical";
  preferredLanguage: string;
  preferredModelId: string | null;
  notificationsEmail: boolean;
  shareAnalytics: boolean;
}

export interface AIModelDTO {
  id: string;
  providerId: string;
  providerName: string;
  providerSlug: string;
  providerType: string;
  modelKey: string;
  displayName: string;
  description: string;
  contextWindow: number;
  supportsStreaming: boolean;
  supportsReasoning: boolean;
  supportsVision: boolean;
  supportsImageGen: boolean;
  supportsTools: boolean;
  isDefault: boolean;
  isAvailable: boolean;
}

export interface AttachmentItem {
  fileId: string;
  name: string;
  mimeType: string;
  size: number;
  url: string;
  kind: string;
}

export interface GeneratedImageItem {
  fileId: string;
  url: string;
  prompt: string;
  aspectRatio?: string;
}

export interface ToolCallItem {
  id: string;
  tool: string;
  status: "running" | "completed" | "error";
  summary?: string;
  sources?: Array<{ title: string; url: string; snippet?: string }>;
}

export interface MessageDTO {
  id: string;
  conversationId: string;
  role: "user" | "assistant" | "system" | "tool";
  content: string;
  reasoning?: string | null;
  modelId?: string | null;
  modelName?: string | null;
  attachments: AttachmentItem[];
  toolCalls: ToolCallItem[];
  generatedImages: GeneratedImageItem[];
  feedback?: "up" | "down" | null;
  createdAt: string;
}

export interface ConversationDTO {
  id: string;
  title: string;
  projectId: string | null;
  modelId: string | null;
  isPinned: boolean;
  isArchived: boolean;
  isTemporary: boolean;
  createdAt: string;
  updatedAt: string;
  _count?: { messages: number };
}

export interface ArtifactVersionDTO {
  id: string;
  version: number;
  content: string;
  summary: string;
  createdAt: string;
}

export interface ArtifactDTO {
  id: string;
  conversationId: string | null;
  projectId: string | null;
  title: string;
  kind: "html" | "react" | "code" | "markdown" | "svg" | "document" | string;
  language: string;
  currentVersion: number;
  versions: ArtifactVersionDTO[];
  createdAt: string;
  updatedAt: string;
}

export interface ProjectDTO {
  id: string;
  name: string;
  description: string;
  instructions: string;
  coverStyle: string;
  isArchived: boolean;
  createdAt: string;
  updatedAt: string;
  _count?: { conversations: number; files: number; artifacts: number };
}

export interface MemoryDTO {
  id: string;
  content: string;
  category: string;
  source: string;
  isActive: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface StoredFileDTO {
  id: string;
  name: string;
  originalName: string;
  mimeType: string;
  size: number;
  kind: string;
  projectId: string | null;
  projectName?: string | null;
  url: string;
  metadata?: Record<string, unknown>;
  createdAt: string;
  updatedAt: string;
}
