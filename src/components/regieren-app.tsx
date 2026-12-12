"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { AnimatePresence, MotionConfig, motion } from "framer-motion";
import { CheckCircle2, CircleAlert, X } from "lucide-react";
import type { BootstrapData, ChatMessage, ModelCatalog, SessionSummary, WorkerHealth, WorkspaceSettings } from "@/lib/types";
import { copyToClipboard } from "@/lib/clipboard";
import { AUTO_ROUTE_LABEL, CODE_ROUTE_LABEL, IMAGE_ROUTE_LABEL } from "@/lib/routing";
import { Sidebar } from "./sidebar";
import { Workspace, type Attachment } from "./workspace";
import { AboutDialog, DiagnosticsDialog, HtmlPreviewDialog, ModelDialog, SettingsDialog } from "./dialogs";

interface StreamEvent {
  type: "meta" | "delta" | "done" | "error";
  content?: string;
  reasoning?: string;
  model?: string;
  error?: string;
  message?: ChatMessage | null;
  stopped?: boolean;
}

type DialogName = "models" | "settings" | "diagnostics" | "about" | null;

export function RegierenApp({ bootstrap }: { bootstrap: BootstrapData }) {
  const [settings, setSettings] = useState<WorkspaceSettings>(bootstrap.settings);
  const [sessions, setSessions] = useState<SessionSummary[]>(bootstrap.sessions);
  const [activeSessionId, setActiveSessionId] = useState<string | null>(null);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [composer, setComposer] = useState("");
  const [attachment, setAttachment] = useState<Attachment | null>(null);
  const [catalog, setCatalog] = useState<ModelCatalog | null>(null);
  const [modelsLoading, setModelsLoading] = useState(true);
  const [modelsError, setModelsError] = useState<string | null>(null);
  const [health, setHealth] = useState<WorkerHealth | null>(null);
  const [healthLoading, setHealthLoading] = useState(false);
  const [isStreaming, setIsStreaming] = useState(false);
  const [isGenerating, setIsGenerating] = useState(false);
  const [sidebarOpen, setSidebarOpen] = useState(false);
  const [dialog, setDialog] = useState<DialogName>(null);
  const [previewCode, setPreviewCode] = useState<string | null>(null);
  const [toast, setToast] = useState<{ id: number; message: string; error?: boolean } | null>(null);
  const abortRef = useRef<AbortController | null>(null);
  const firstSettingsSave = useRef(true);
  const toastTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const restoredRef = useRef(false);
  const activeSession = useMemo(() => sessions.find((session) => session.id === activeSessionId) ?? null, [sessions, activeSessionId]);

  const showToast = useCallback((message: string, error = false) => {
    if (toastTimer.current) clearTimeout(toastTimer.current);
    setToast({ id: Date.now(), message, error });
    toastTimer.current = setTimeout(() => setToast(null), 3400);
  }, []);

  const loadHealth = useCallback(async () => {
    setHealthLoading(true);
    try {
      const response = await fetch("/api/diagnostics", { cache: "no-store" });
      if (!response.ok) throw new Error("Diagnostics request failed");
      setHealth(await response.json() as WorkerHealth);
    } catch (error) {
      setHealth({ isOnline: false, keyConfigured: false, providerName: "FreeLLMAPI", baseUrl: "http://127.0.0.1:31415", codeModel: "claude-sonnet-4-5", chatModel: "auto", imageModels: [], statusText: "Unavailable", latencyMs: 0, checkedAt: Date.now(), errorDetail: error instanceof Error ? error.message : "Unable to check the local LLM gateway" });
    } finally {
      setHealthLoading(false);
    }
  }, []);

  const loadCatalog = useCallback(async (force = false) => {
    setModelsLoading(true);
    setModelsError(null);
    try {
      const response = await fetch(`/api/models${force ? "?refresh=1" : ""}`, { cache: "no-store" });
      const data = await response.json() as ModelCatalog & { error?: string };
      if (!response.ok) throw new Error(data.error || "Unable to load models");
      setCatalog(data);
    } catch (error) {
      setModelsError(error instanceof Error ? error.message : "The live catalog is unavailable");
    } finally {
      setModelsLoading(false);
    }
  }, []);

  useEffect(() => {
    void loadCatalog();
    void loadHealth();
  }, [loadCatalog, loadHealth]);

  useEffect(() => {
    document.documentElement.dataset.theme = settings.theme;
    document.documentElement.style.colorScheme = settings.theme === "paper" ? "light" : "dark";
    if (firstSettingsSave.current) {
      firstSettingsSave.current = false;
      return;
    }
    const timer = setTimeout(async () => {
      try {
        const response = await fetch("/api/settings", { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify(settings) });
        if (!response.ok) throw new Error("Settings could not be saved");
      } catch (error) {
        showToast(error instanceof Error ? error.message : "Settings could not be saved", true);
      }
    }, 450);
    return () => clearTimeout(timer);
  }, [settings, showToast]);

  const refreshSessions = useCallback(async () => {
    try {
      const response = await fetch("/api/sessions", { cache: "no-store" });
      if (!response.ok) return;
      const data = await response.json() as BootstrapData;
      setSessions(data.sessions);
    } catch { /* the optimistic session remains usable offline */ }
  }, []);

  const newSession = useCallback(() => {
    abortRef.current?.abort();
    setActiveSessionId(null);
    setMessages([]);
    setComposer("");
    setAttachment(null);
    setIsStreaming(false);
    setIsGenerating(false);
    localStorage.removeItem("regieren-active-session");
    window.history.replaceState({}, "", window.location.pathname);
  }, []);

  const openSession = useCallback(async (id: string) => {
    abortRef.current?.abort();
    setIsStreaming(false);
    setIsGenerating(false);
    setActiveSessionId(id);
    setMessages([]);
    setComposer("");
    setAttachment(null);
    localStorage.setItem("regieren-active-session", id);
    window.history.replaceState({}, "", `${window.location.pathname}?session=${encodeURIComponent(id)}`);
    try {
      const response = await fetch(`/api/sessions/${encodeURIComponent(id)}`, { cache: "no-store" });
      const data = await response.json() as { messages?: ChatMessage[]; session?: SessionSummary; error?: string };
      if (!response.ok) throw new Error(data.error || "Session could not be opened");
      setMessages(data.messages ?? []);
      if (data.session) {
        const openedSession = data.session;
        setSessions((current) => current.some((item) => item.id === id) ? current.map((item) => item.id === id ? openedSession : item) : [openedSession, ...current]);
        setSettings((current) => ({ ...current, activeMode: openedSession.mode }));
      }
    } catch (error) {
      showToast(error instanceof Error ? error.message : "Session could not be opened", true);
      setActiveSessionId(null);
      localStorage.removeItem("regieren-active-session");
    }
  }, [showToast]);

  useEffect(() => {
    if (restoredRef.current) return;
    restoredRef.current = true;
    const requested = new URLSearchParams(window.location.search).get("session");
    const remembered = localStorage.getItem("regieren-active-session");
    const target = requested || remembered;
    if (target && (requested || bootstrap.sessions.some((session) => session.id === target))) void openSession(target);
  }, [bootstrap.sessions, openSession]);

  useEffect(() => {
    const keyboard = (event: KeyboardEvent) => {
      if ((event.metaKey || event.ctrlKey) && event.shiftKey && event.key.toLowerCase() === "o") {
        event.preventDefault();
        newSession();
      }
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === "k") {
        event.preventDefault();
        setDialog("models");
      }
    };
    window.addEventListener("keydown", keyboard);
    return () => window.removeEventListener("keydown", keyboard);
  }, [newSession]);

  const updateSettings = useCallback((updates: Partial<WorkspaceSettings>) => {
    setSettings((current) => {
      const next = { ...current, ...updates };
      if (updates.activeMode === "code" && next.temperature > 1) next.temperature = 1;
      return next;
    });
  }, []);

  const attachFile = useCallback((file: File) => {
    if (!file.type.startsWith("image/")) {
      showToast("Choose a PNG, JPEG, WebP, or GIF image.", true);
      return;
    }
    if (file.size > 6_000_000) {
      showToast("That image is over 6 MB. Choose a smaller file.", true);
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result !== "string") return;
      setAttachment({ name: file.name, data: reader.result });
      setSettings((current) => ({ ...current, activeMode: current.activeMode === "imagine" ? "chat" : current.activeMode }));
      showToast("Image attached and ready to analyze");
    };
    reader.onerror = () => showToast("The selected image could not be read.", true);
    reader.readAsDataURL(file);
  }, [showToast]);

  const replaceMessage = useCallback((id: string, updater: (message: ChatMessage) => ChatMessage) => {
    setMessages((current) => current.map((message) => message.id === id ? updater(message) : message));
  }, []);

  const sendPrompt = useCallback(async (overridePrompt?: string) => {
    if (isStreaming || isGenerating) return;
    const prompt = (overridePrompt ?? composer).trim() || (attachment && !overridePrompt ? "Analyze this attached image." : "");
    if (!prompt) return;
    const currentAttachment = overridePrompt ? null : attachment;
    const mode = settings.activeMode;
    const sessionId = activeSessionId ?? crypto.randomUUID();
    const userMessageId = crypto.randomUUID();
    const assistantMessageId = crypto.randomUUID();
    const now = new Date().toISOString();
    const optimisticUser: ChatMessage = {
      id: userMessageId, sessionId, role: "user", mode, content: prompt, reasoning: "", modelId: mode === "imagine" ? `${settings.aspectRatio} · ${settings.refineImagePrompt ? "Refined" : "Direct"}` : mode === "code" ? CODE_ROUTE_LABEL : AUTO_ROUTE_LABEL,
      attachmentName: currentAttachment?.name || null, attachmentData: currentAttachment?.data || null, isError: false, createdAt: now,
    };
    const optimisticAssistant: ChatMessage = {
      id: assistantMessageId, sessionId, role: "assistant", mode, content: "", reasoning: "", modelId: mode === "imagine" ? IMAGE_ROUTE_LABEL : mode === "code" ? CODE_ROUTE_LABEL : AUTO_ROUTE_LABEL,
      isError: false, createdAt: new Date(Date.now() + 1).toISOString(), isStreaming: true,
    };
    if (!activeSessionId) {
      const session: SessionSummary = { id: sessionId, title: prompt.replace(/\s+/g, " ").slice(0, 64), mode, modelId: mode === "code" ? CODE_ROUTE_LABEL : mode === "imagine" ? IMAGE_ROUTE_LABEL : AUTO_ROUTE_LABEL, previewSnippet: prompt.slice(0, 180), pinned: false, createdAt: now, updatedAt: now };
      setSessions((current) => [session, ...current]);
      setActiveSessionId(sessionId);
      localStorage.setItem("regieren-active-session", sessionId);
      window.history.replaceState({}, "", `${window.location.pathname}?session=${encodeURIComponent(sessionId)}`);
    }
    setMessages((current) => [...current, optimisticUser, optimisticAssistant]);
    setComposer("");
    setAttachment(null);
    const controller = new AbortController();
    abortRef.current = controller;

    const handleFailure = (detail: string, serverMessage?: ChatMessage | null) => {
      if (serverMessage) replaceMessage(assistantMessageId, () => ({ ...serverMessage, isStreaming: false }));
      else replaceMessage(assistantMessageId, (message) => ({ ...message, content: message.content || detail, isError: true, isStreaming: false }));
      showToast(detail, true);
    };

    if (mode === "imagine") {
      setIsGenerating(true);
      try {
        const response = await fetch("/api/image", {
          method: "POST", headers: { "Content-Type": "application/json" }, signal: controller.signal,
          body: JSON.stringify({ prompt, sessionId, userMessageId, assistantMessageId, aspectRatio: settings.aspectRatio, refine: settings.refineImagePrompt }),
        });
        const data = await response.json() as { message?: ChatMessage; error?: string };
        if (!response.ok || !data.message) handleFailure(data.error || "Image generation failed.", data.message);
        else replaceMessage(assistantMessageId, () => ({ ...data.message!, isStreaming: false }));
        await refreshSessions();
      } catch (error) {
        if (controller.signal.aborted) {
          replaceMessage(assistantMessageId, (message) => ({ ...message, content: message.content || "Image generation stopped.", isStreaming: false }));
          showToast("Image generation stopped");
        } else handleFailure(error instanceof Error ? error.message : "Image generation failed.");
      } finally {
        setIsGenerating(false);
        abortRef.current = null;
      }
      return;
    }

    setIsStreaming(true);
    try {
      const response = await fetch("/api/chat", {
        method: "POST", headers: { "Content-Type": "application/json" }, signal: controller.signal,
        body: JSON.stringify({
          prompt, sessionId, userMessageId, assistantMessageId, mode,
          temperature: settings.temperature, maxTokens: settings.maxTokens, codeMaxTokens: settings.codeMaxTokens, responseStyle: settings.responseStyle,
          userName: settings.userName, attachmentName: currentAttachment?.name, attachmentData: currentAttachment?.data,
        }),
      });
      if (!response.ok) {
        const data = await response.json() as { error?: string; message?: ChatMessage };
        handleFailure(data.error || `Request failed with HTTP ${response.status}.`, data.message);
        return;
      }
      if (!response.body) throw new Error("Streaming is not supported by this browser.");
      const reader = response.body.getReader();
      const decoder = new TextDecoder();
      let buffer = "";
      const processEvent = (event: StreamEvent) => {
        if (event.type === "meta" && event.model) replaceMessage(assistantMessageId, (message) => ({ ...message, modelId: event.model! }));
        if (event.type === "delta") replaceMessage(assistantMessageId, (message) => ({ ...message, content: message.content + (event.content || ""), reasoning: message.reasoning + (event.reasoning || "") }));
        if (event.type === "done" && event.message) replaceMessage(assistantMessageId, () => ({ ...event.message!, isStreaming: false }));
        if (event.type === "error") {
          if (event.message) replaceMessage(assistantMessageId, () => ({ ...event.message!, isStreaming: false, content: event.message!.content || event.error || "Generation stopped." }));
          else replaceMessage(assistantMessageId, (message) => ({ ...message, content: message.content || event.error || "The connection was interrupted.", isError: !message.content, isStreaming: false }));
          if (!event.stopped) showToast(event.error || "The response was interrupted.", true);
        }
      };
      while (true) {
        const { done, value } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });
        const lines = buffer.split("\n");
        buffer = lines.pop() || "";
        for (const line of lines) {
          if (!line.trim()) continue;
          try { processEvent(JSON.parse(line) as StreamEvent); } catch { /* ignore an incomplete event; the next chunk will complete it */ }
        }
      }
      if (buffer.trim()) {
        try { processEvent(JSON.parse(buffer) as StreamEvent); } catch { /* no complete event remained */ }
      }
      replaceMessage(assistantMessageId, (message) => ({ ...message, isStreaming: false }));
      await refreshSessions();
    } catch (error) {
      if (controller.signal.aborted) {
        replaceMessage(assistantMessageId, (message) => ({ ...message, isStreaming: false, content: message.content || "Generation stopped." }));
        showToast("Generation stopped. Partial output is kept in this thread.");
      } else handleFailure(error instanceof Error ? error.message : "The streaming connection failed.");
    } finally {
      setIsStreaming(false);
      abortRef.current = null;
    }
  }, [activeSessionId, attachment, composer, isGenerating, isStreaming, refreshSessions, replaceMessage, settings, showToast]);

  const deleteSession = useCallback(async (id: string) => {
    if (id === activeSessionId) newSession();
    setSessions((current) => current.filter((session) => session.id !== id));
    try {
      const response = await fetch(`/api/sessions/${encodeURIComponent(id)}`, { method: "DELETE" });
      if (!response.ok) throw new Error("Session could not be deleted");
      showToast("Session deleted");
    } catch (error) {
      showToast(error instanceof Error ? error.message : "Session could not be deleted", true);
      await refreshSessions();
    }
  }, [activeSessionId, newSession, refreshSessions, showToast]);

  const pinSession = useCallback(async (id: string, pinned: boolean) => {
    setSessions((current) => current.map((session) => session.id === id ? { ...session, pinned } : session).sort((a, b) => Number(b.pinned) - Number(a.pinned) || b.updatedAt.localeCompare(a.updatedAt)));
    try {
      const response = await fetch(`/api/sessions/${encodeURIComponent(id)}`, { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ pinned }) });
      if (!response.ok) throw new Error("Could not update this session");
      showToast(pinned ? "Session pinned to the top" : "Session unpinned");
    } catch (error) {
      showToast(error instanceof Error ? error.message : "Could not update this session", true);
      await refreshSessions();
    }
  }, [refreshSessions, showToast]);

  const clearHistory = useCallback(async () => {
    try {
      const response = await fetch("/api/sessions", { method: "DELETE" });
      if (!response.ok) throw new Error("History could not be cleared");
      setSessions([]);
      newSession();
      showToast("All sessions and messages deleted");
    } catch (error) {
      showToast(error instanceof Error ? error.message : "History could not be cleared", true);
    }
  }, [newSession, showToast]);

  const shareSession = useCallback(async () => {
    if (!activeSessionId) return;
    const url = `${window.location.origin}${window.location.pathname}?session=${encodeURIComponent(activeSessionId)}`;
    try {
      await copyToClipboard(url);
      showToast("Share link copied to clipboard");
    } catch (error) {
      showToast(error instanceof Error ? error.message : "Could not copy the share link", true);
    }
  }, [activeSessionId, showToast]);

  const exportSession = useCallback(() => {
    if (!activeSession) return;
    const body = messages.map((message) => {
      const label = message.role === "user" ? "You" : message.mode === "code" ? "Regieren Code" : message.mode === "imagine" ? "Image Studio" : "Regieren";
      const image = message.generatedImage ? "\n\n*[A generated image is saved in the original workspace.]*" : "";
      const attachmentNote = message.attachmentName ? `\n\n*[Attachment: ${message.attachmentName}]*` : "";
      return `## ${label}\n\n${message.content}${attachmentNote}${image}`;
    }).join("\n\n---\n\n");
    const markdown = `# ${activeSession.title}\n\nExported from Regieren on ${new Date().toLocaleString()}.\n\nMode: ${activeSession.mode}\nModel: ${activeSession.modelId || (activeSession.mode === "code" ? CODE_ROUTE_LABEL : activeSession.mode === "imagine" ? IMAGE_ROUTE_LABEL : AUTO_ROUTE_LABEL)}\n\n---\n\n${body}\n`;
    const url = URL.createObjectURL(new Blob([markdown], { type: "text/markdown;charset=utf-8" }));
    const anchor = document.createElement("a");
    anchor.href = url;
    anchor.download = `${activeSession.title.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-|-$/g, "") || "regieren-session"}.md`;
    anchor.click();
    URL.revokeObjectURL(url);
    showToast("Session exported as Markdown");
  }, [activeSession, messages, showToast]);

  return (
    <MotionConfig reducedMotion="user">
      <div className="app-shell">
      <Sidebar
        open={sidebarOpen} settings={settings} sessions={sessions} activeSessionId={activeSessionId} health={health}
        onClose={() => setSidebarOpen(false)} onMode={(mode) => updateSettings({ activeMode: mode })} onNew={newSession}
        onOpenSession={(id) => void openSession(id)} onDeleteSession={(id) => void deleteSession(id)} onPinSession={(id, pinned) => void pinSession(id, pinned)}
        onOpenSettings={() => setDialog("settings")} onOpenDiagnostics={() => { setDialog("diagnostics"); void loadHealth(); }}
      />
      <Workspace
        settings={settings} models={catalog?.models ?? []} modelsLoading={modelsLoading} health={health} activeSession={activeSession}
        messages={messages} composer={composer} attachment={attachment} isStreaming={isStreaming} isGenerating={isGenerating}
        onComposer={setComposer} onAttachment={attachFile} onClearAttachment={() => setAttachment(null)} onSend={() => void sendPrompt()} onStop={() => abortRef.current?.abort()}
        onRetry={(prompt) => void sendPrompt(prompt)} onMode={(mode) => updateSettings({ activeMode: mode })} onUpdateSettings={updateSettings}
        onOpenModels={() => setDialog("models")} onOpenSettings={() => setDialog("settings")} onOpenSidebar={() => setSidebarOpen(true)}
        onPreview={setPreviewCode} onShare={() => void shareSession()} onExport={exportSession} onToast={showToast}
      />
      <ModelDialog open={dialog === "models"} onClose={() => setDialog(null)} catalog={catalog} loading={modelsLoading} error={modelsError} mode={settings.activeMode} onRefresh={() => void loadCatalog(true)} />
      <SettingsDialog open={dialog === "settings"} onClose={() => setDialog(null)} settings={settings} onUpdate={updateSettings} onClearHistory={() => void clearHistory()} onOpenDiagnostics={() => { setDialog("diagnostics"); void loadHealth(); }} onOpenAbout={() => setDialog("about")} />
      <DiagnosticsDialog open={dialog === "diagnostics"} onClose={() => setDialog(null)} health={health} catalog={catalog} loading={healthLoading || modelsLoading} onRefresh={() => { void loadHealth(); void loadCatalog(true); }} />
      <AboutDialog open={dialog === "about"} onClose={() => setDialog(null)} />
      <HtmlPreviewDialog code={previewCode} onClose={() => setPreviewCode(null)} />
      <AnimatePresence>
        {toast && <motion.div className={`toast ${toast.error ? "error" : ""}`} key={toast.id} initial={{ opacity: 0, y: 18, scale: .96, x: "-50%" }} animate={{ opacity: 1, y: 0, scale: 1, x: "-50%" }} exit={{ opacity: 0, y: 10, scale: .98, x: "-50%" }} role="status">
          {toast.error ? <CircleAlert size={17} /> : <CheckCircle2 size={17} />}<span>{toast.message}</span><button type="button" onClick={() => setToast(null)} aria-label="Dismiss notification"><X size={14} /></button>
        </motion.div>}
      </AnimatePresence>
      </div>
    </MotionConfig>
  );
}
