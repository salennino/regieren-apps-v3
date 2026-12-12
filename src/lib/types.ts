export type AssistantMode = "chat" | "code" | "imagine";
export type ResponseStyle = "precise" | "balanced" | "creative";
export type ThemeName = "carbon" | "paper";

export interface WorkspaceSettings {
  userName: string;
  responseStyle: ResponseStyle;
  activeMode: AssistantMode;
  selectedModelId: string;
  temperature: number;
  maxTokens: number;
  codeMaxTokens: number;
  aspectRatio: string;
  refineImagePrompt: boolean;
  theme: ThemeName;
}

export interface SessionSummary {
  id: string;
  title: string;
  mode: AssistantMode;
  modelId: string;
  previewSnippet: string;
  pinned: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface ChatMessage {
  id: string;
  sessionId: string;
  role: "user" | "assistant";
  mode: AssistantMode;
  content: string;
  reasoning: string;
  modelId: string;
  attachmentName?: string | null;
  attachmentData?: string | null;
  generatedImage?: string | null;
  isError: boolean;
  createdAt: string;
  isStreaming?: boolean;
}

export interface AiModel {
  id: string;
  name: string;
  provider: string;
  providers: string[];
  contextLength: number | null;
  supportsVision: boolean;
  description: string;
  isFallback?: boolean;
}

export interface WorkerHealth {
  isOnline: boolean;
  keyConfigured: boolean;
  providerName: string;
  baseUrl: string;
  codeModel: string;
  chatModel: string;
  imageModels: string[];
  statusText: string;
  latencyMs: number;
  checkedAt: number;
  errorDetail?: string | null;
}

export interface ModelCatalog {
  models: AiModel[];
  imageModels: string[];
  count: number;
  scannedKeys?: {
    openrouter?: { configured?: number; succeeded?: number };
    groq?: { configured?: number; succeeded?: number };
    pollinations?: { configured?: number; imageModelsFound?: number };
  };
}

export interface BootstrapData {
  settings: WorkspaceSettings;
  sessions: SessionSummary[];
}
