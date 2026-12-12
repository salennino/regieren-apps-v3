"use client";

import { useEffect, useMemo, useRef, useState, type ChangeEvent, type DragEvent, type KeyboardEvent } from "react";
import { AnimatePresence, LayoutGroup, motion, useReducedMotion, useScroll, useTransform } from "framer-motion";
import { ArrowDown, ArrowRight, ArrowUp, Aperture, Check, ChevronDown, Clipboard, Code2, Copy, Download, ImagePlus, Menu, MessageCircle, Paperclip, RefreshCw, Share2, SlidersHorizontal, Sparkles, Square, X } from "lucide-react";
import { ASPECT_RATIOS, MODE_META, STARTER_PROMPTS } from "@/lib/prompts";
import type { AiModel, AssistantMode, ChatMessage, SessionSummary, WorkerHealth, WorkspaceSettings } from "@/lib/types";
import { copyToClipboard } from "@/lib/clipboard";
import { AUTO_ROUTE_LABEL, CODE_ROUTE_LABEL, IMAGE_ROUTE_LABEL } from "@/lib/routing";
import { BrandMark } from "./brand";
import { MarkdownMessage } from "./markdown-message";

export interface Attachment {
  name: string;
  data: string;
}

interface WorkspaceProps {
  settings: WorkspaceSettings;
  models: AiModel[];
  modelsLoading: boolean;
  health: WorkerHealth | null;
  activeSession: SessionSummary | null;
  messages: ChatMessage[];
  composer: string;
  attachment: Attachment | null;
  isStreaming: boolean;
  isGenerating: boolean;
  onComposer: (value: string) => void;
  onAttachment: (file: File) => void;
  onClearAttachment: () => void;
  onSend: () => void;
  onStop: () => void;
  onRetry: (prompt: string) => void;
  onMode: (mode: AssistantMode) => void;
  onUpdateSettings: (updates: Partial<WorkspaceSettings>) => void;
  onOpenModels: () => void;
  onOpenSettings: () => void;
  onOpenSidebar: () => void;
  onPreview: (code: string) => void;
  onShare: () => void;
  onExport: () => void;
  onToast: (message: string) => void;
}

const modeIcons = { chat: MessageCircle, code: Code2, imagine: Aperture };

function copyText(text: string) {
  return copyToClipboard(text);
}

function downloadData(data: string, filename: string) {
  const anchor = document.createElement("a");
  anchor.href = data;
  anchor.download = filename;
  anchor.click();
}

function MessageItem({ message, previousUser, onPreview, onRetry, onToast }: {
  message: ChatMessage;
  previousUser?: string;
  onPreview: (code: string) => void;
  onRetry: (prompt: string) => void;
  onToast: (message: string) => void;
}) {
  const [copied, setCopied] = useState(false);
  const isUser = message.role === "user";
  const copy = async () => {
    await copyText(message.content);
    setCopied(true);
    onToast("Message copied to clipboard");
    window.setTimeout(() => setCopied(false), 1500);
  };
  return (
    <motion.article
      className={`message ${isUser ? "user-message" : "assistant-message"} ${message.isError ? "message-error" : ""}`}
      initial={{ opacity: 0, y: 18, scale: .985 }}
      animate={{ opacity: 1, y: 0, scale: 1 }}
      transition={{ duration: .35, ease: [.22, 1, .36, 1] }}
    >
      {!isUser && <div className="assistant-avatar"><BrandMark size={28} /></div>}
      <div className="message-content">
        <div className="message-meta">
          <span>{isUser ? "You" : message.mode === "code" ? "Regieren Code" : message.mode === "imagine" ? "Image Studio" : "Regieren"}</span>
          {message.modelId && <small>{message.modelId}</small>}
        </div>
        {message.attachmentData && (
          <div className="message-attachment">
            <img src={message.attachmentData} alt={message.attachmentName || "Attached upload"} />
            <span><Paperclip size={12} />{message.attachmentName || "Image attachment"}</span>
          </div>
        )}
        {message.generatedImage ? (
          <div className="generated-image-wrap">
            <img src={message.generatedImage} alt={message.content || "Generated in Regieren Image Studio"} className="generated-image" />
            <div className="image-actions">
              <button type="button" onClick={() => downloadData(message.generatedImage!, `regieren-${message.id.slice(0, 8)}.${message.generatedImage?.startsWith("data:image/jpeg") ? "jpg" : message.generatedImage?.startsWith("data:image/webp") ? "webp" : "png"}`)}><Download size={14} />Download image</button>
              <button type="button" onClick={async () => { await copyText(message.content); onToast("Image details copied"); }}><Copy size={14} />Copy details</button>
            </div>
          </div>
        ) : isUser ? (
          <div className="user-bubble">{message.content}</div>
        ) : (
          <>
            {message.reasoning && (
              <details className="reasoning-disclosure">
                <summary><span className="reasoning-pulse" />Thinking trace<ChevronDown size={13} /></summary>
                <div>{message.reasoning}</div>
              </details>
            )}
            {message.content ? <MarkdownMessage content={message.content} onPreview={onPreview} /> : message.isStreaming && <div className="thinking-line"><span /><span /><span /><em>Composing response</em></div>}
            {message.isStreaming && message.content && <span className="stream-caret" />}
          </>
        )}
        {!message.isStreaming && message.content && (
          <div className="message-actions">
            <button type="button" onClick={copy} aria-label="Copy message">{copied ? <Check size={13} /> : <Copy size={13} />}{copied ? "Copied" : "Copy"}</button>
            {message.isError && previousUser && <button type="button" onClick={() => onRetry(previousUser)}><RefreshCw size={13} />Retry</button>}
            {!isUser && !message.isError && <button type="button" onClick={async () => { await copyText(message.content); onToast("Response ready to paste anywhere"); }}><Clipboard size={13} />Use response</button>}
          </div>
        )}
      </div>
    </motion.article>
  );
}

export function Workspace(props: WorkspaceProps) {
  const {
    settings, models, modelsLoading, health, activeSession, messages, composer, attachment, isStreaming, isGenerating,
    onComposer, onAttachment, onClearAttachment, onSend, onStop, onRetry, onMode, onOpenModels, onOpenSettings,
    onOpenSidebar, onPreview, onShare, onExport, onToast,
  } = props;
  const scrollRef = useRef<HTMLDivElement>(null);
  const heroRef = useRef<HTMLElement>(null);
  const libraryRef = useRef<HTMLElement>(null);
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const [dragging, setDragging] = useState(false);
  const reduceMotion = useReducedMotion();
  const { scrollYProgress } = useScroll({ container: scrollRef, target: heroRef, offset: ["start start", "end start"] });
  const heroY = useTransform(scrollYProgress, [0, 1], [0, 150]);
  const heroScale = useTransform(scrollYProgress, [0, 1], [1, .7]);
  const heroRotate = useTransform(scrollYProgress, [0, 1], [0, 100]);
  const heroOpacity = useTransform(scrollYProgress, [0, .8], [1, 0]);
  const routeLabel = settings.activeMode === "code" ? CODE_ROUTE_LABEL : settings.activeMode === "imagine" ? IMAGE_ROUTE_LABEL : AUTO_ROUTE_LABEL;
  const mode = settings.activeMode;
  const starters = useMemo(() => STARTER_PROMPTS.filter((prompt) => prompt.mode === mode), [mode]);
  const busy = isStreaming || isGenerating;
  const greeting = new Date().getHours() < 12 ? "Good morning" : new Date().getHours() < 18 ? "Good afternoon" : "Good evening";

  useEffect(() => {
    if (messages.length && scrollRef.current) {
      scrollRef.current.scrollTo({ top: scrollRef.current.scrollHeight, behavior: busy ? "auto" : "smooth" });
    }
  }, [messages, busy]);

  useEffect(() => {
    const textarea = textareaRef.current;
    if (textarea) {
      textarea.style.height = "0px";
      textarea.style.height = `${Math.min(180, Math.max(30, textarea.scrollHeight))}px`;
    }
  }, [composer]);

  const chooseFile = (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (file) onAttachment(file);
    event.target.value = "";
  };
  const dropFile = (event: DragEvent<HTMLFormElement>) => {
    event.preventDefault();
    setDragging(false);
    const file = event.dataTransfer.files?.[0];
    if (file) onAttachment(file);
  };
  const handleKeyDown = (event: KeyboardEvent<HTMLTextAreaElement>) => {
    if (event.key === "Enter" && !event.shiftKey && !event.nativeEvent.isComposing) {
      event.preventDefault();
      if (!busy && (composer.trim() || attachment)) onSend();
    }
  };
  const focusComposer = () => {
    textareaRef.current?.focus();
    scrollRef.current?.scrollTo({ top: 0, behavior: reduceMotion ? "auto" : "smooth" });
  };
  const applyStarter = (prompt: string) => {
    onComposer(prompt);
    window.setTimeout(focusComposer, 80);
  };

  return (
    <main className="workspace">
      <header className="workspace-topbar">
        <div className="topbar-title">
          <button className="mobile-menu icon-button" type="button" onClick={onOpenSidebar} aria-label="Open navigation"><Menu size={19} /></button>
          <div><span>{activeSession ? MODE_META[activeSession.mode].label : MODE_META[mode].eyebrow}</span><strong>{activeSession?.title || "Untitled session"}</strong></div>
        </div>
        <div className="topbar-actions">
          <button className="model-button" type="button" onClick={onOpenModels}>
            <span className={`status-dot ${health?.isOnline ? "online" : ""}`} />
            <span><small>{modelsLoading ? "Scanning local gateway" : mode === "code" ? `${settings.codeMaxTokens.toLocaleString()} token ceiling` : "FreeLLMAPI routing"}</small><strong>{routeLabel}</strong></span>
            <ChevronDown size={14} />
          </button>
          <button className="icon-button topbar-settings" type="button" onClick={onOpenSettings} aria-label="Response parameters"><SlidersHorizontal size={17} /></button>
          {activeSession && <><button className="icon-button optional-action" type="button" onClick={onShare} aria-label="Copy share link"><Share2 size={16} /></button><button className="icon-button optional-action" type="button" onClick={onExport} aria-label="Export session"><Download size={16} /></button></>}
        </div>
      </header>

      <div className="conversation-scroll" ref={scrollRef}>
        {messages.length === 0 ? (
          <div className="welcome-flow">
            <motion.section className="welcome-hero" ref={heroRef}>
              <motion.div className="hero-art" style={reduceMotion ? undefined : { y: heroY, scale: heroScale, rotate: heroRotate, opacity: heroOpacity }}>
                <div className="orbit orbit-one" /><div className="orbit orbit-two" /><div className="orbit orbit-three" />
                <BrandMark size={180} className="hero-brand-mark" />
                <span className="orbit-label label-one">Reason</span><span className="orbit-label label-two">Create</span><span className="orbit-label label-three">Build</span>
              </motion.div>
              <div className="hero-content">
                <motion.div className="hero-eyebrow" initial={{ opacity: 0, y: 12 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: .1, duration: .6 }}>
                  <span className="eyebrow-line" />{greeting}{settings.userName ? `, ${settings.userName}` : ""}.<span>{MODE_META[mode].eyebrow}</span>
                </motion.div>
                <h1 aria-label={`${MODE_META[mode].title} Without the noise.`}>
                  <span className="headline-mask"><motion.span initial={{ y: "110%" }} animate={{ y: 0 }} transition={{ delay: .12, duration: .8, ease: [.16, 1, .3, 1] }}>{MODE_META[mode].title}</motion.span></span>
                  <span className="headline-mask"><motion.em initial={{ y: "110%" }} animate={{ y: 0 }} transition={{ delay: .22, duration: .8, ease: [.16, 1, .3, 1] }}>Without the noise.</motion.em></span>
                </h1>
                <motion.p initial={{ opacity: 0, y: 16 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: .42, duration: .65 }}>{MODE_META[mode].subtitle}</motion.p>
                <motion.div className="hero-ctas" initial={{ opacity: 0, y: 14 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: .52, duration: .55 }}>
                  <button className="primary-cta" type="button" onClick={focusComposer}>Start with a thought<ArrowUp size={16} /></button>
                  <button className="text-cta" type="button" onClick={() => libraryRef.current?.scrollIntoView({ behavior: reduceMotion ? "auto" : "smooth" })}>Explore starters<ArrowDown size={15} /></button>
                </motion.div>
              </div>
              <motion.div className="mode-deck-wrap" initial={{ opacity: 0, y: 24 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: .62, duration: .65 }}>
                <LayoutGroup>
                  <div className="mode-deck">
                    {(Object.keys(MODE_META) as AssistantMode[]).map((item) => {
                      const Icon = modeIcons[item];
                      return <motion.button layout type="button" key={item} onClick={() => onMode(item)} className={mode === item ? "active" : ""}>
                        {mode === item && <motion.span className="deck-active-bg" layoutId="deck-active" transition={{ type: "spring", stiffness: 340, damping: 30 }} />}
                        <Icon size={16} /><span>{MODE_META[item].label}</span>{mode === item && <motion.small initial={{ opacity: 0 }} animate={{ opacity: 1 }}>{item === "chat" ? "Converse" : item === "code" ? "Engineer" : "Visualize"}</motion.small>}
                      </motion.button>;
                    })}
                  </div>
                </LayoutGroup>
              </motion.div>
              <div className="hero-footnote"><span>{modelsLoading ? "Discovering local models" : `${models.length} available routes`}</span><span>{health?.isOnline ? `${health.latencyMs} ms gateway latency` : "LLM key setup available"}</span><span>Saved to your workspace</span></div>
            </motion.section>

            <section className="starter-library" ref={libraryRef}>
              <div className="section-heading"><div><span className="section-index">01 / STARTING POINTS</span><h2>A considered place<br />to begin.</h2></div><p>Specific briefs produce better work. Choose one, make it yours, then send it through the same live workspace.</p></div>
              <div className="starter-grid">
                {starters.map((starter, index) => (
                  <motion.button
                    type="button" className="starter-card" key={starter.id} onClick={() => applyStarter(starter.prompt)}
                    initial={{ opacity: 0, y: 32, rotateX: -8 }} whileInView={{ opacity: 1, y: 0, rotateX: 0 }} viewport={{ once: true, amount: .3 }}
                    transition={{ delay: index * .09, duration: .55, ease: [.22, 1, .36, 1] }}
                  >
                    <span className="starter-number">0{index + 1}</span><span className="starter-tag">{starter.tag}</span>
                    <strong>{starter.title}</strong><p>{starter.description}</p>
                    <span className="starter-action">Use this brief<ArrowRight size={15} /></span>
                  </motion.button>
                ))}
              </div>
              <div className="library-note"><Sparkles size={16} /><p><strong>Not a template lock-in.</strong> Every brief is fully editable. Add context, attach a reference image, change models, or tune the response before sending.</p></div>
            </section>
          </div>
        ) : (
          <div className="message-list">
            <div className="thread-intro"><span>{activeSession ? new Date(activeSession.createdAt).toLocaleDateString([], { month: "long", day: "numeric" }) : "Current session"}</span><span>{messages.length} {messages.length === 1 ? "message" : "messages"}</span></div>
            <AnimatePresence initial={false}>
              {messages.map((message, index) => {
                const previousUser = [...messages.slice(0, index)].reverse().find((item) => item.role === "user")?.content;
                return <MessageItem key={message.id} message={message} previousUser={previousUser} onPreview={onPreview} onRetry={onRetry} onToast={onToast} />;
              })}
            </AnimatePresence>
            <div className="thread-end"><BrandMark size={20} /><span>End of current context</span></div>
          </div>
        )}
      </div>

      <div className="composer-dock">
        <form
          className={`composer ${dragging ? "is-dragging" : ""} ${busy ? "is-busy" : ""}`}
          onSubmit={(event) => { event.preventDefault(); if (!busy && (composer.trim() || attachment)) onSend(); }}
          onDragOver={(event) => { event.preventDefault(); if (mode !== "imagine") setDragging(true); }}
          onDragLeave={() => setDragging(false)}
          onDrop={dropFile}
        >
          {dragging && <div className="drop-overlay"><ImagePlus size={25} /><strong>Drop an image to analyze</strong><span>PNG, JPEG, WebP or GIF up to 6 MB</span></div>}
          <AnimatePresence>
            {attachment && <motion.div className="attachment-chip" initial={{ opacity: 0, height: 0 }} animate={{ opacity: 1, height: "auto" }} exit={{ opacity: 0, height: 0 }}>
              <img src={attachment.data} alt="Attachment preview" /><span><strong>{attachment.name}</strong><small>Ready for visual analysis</small></span><button type="button" onClick={onClearAttachment} aria-label="Remove attachment"><X size={14} /></button>
            </motion.div>}
          </AnimatePresence>
          {mode === "imagine" && (
            <div className="image-composer-controls">
              <div className="ratio-control"><span>Frame</span>{ASPECT_RATIOS.map((ratio) => <button key={ratio} type="button" className={settings.aspectRatio === ratio ? "active" : ""} onClick={() => props.onUpdateSettings({ aspectRatio: ratio })}>{ratio}</button>)}</div>
              <button className={`refine-toggle ${settings.refineImagePrompt ? "active" : ""}`} type="button" onClick={() => props.onUpdateSettings({ refineImagePrompt: !settings.refineImagePrompt })}><span className="toggle-track"><span /></span>Refine prompt</button>
            </div>
          )}
          <div className="composer-input-row">
            <textarea
              ref={textareaRef} value={composer} onChange={(event) => onComposer(event.target.value)} onKeyDown={handleKeyDown}
              placeholder={MODE_META[mode].placeholder} rows={1} aria-label="Message Regieren" disabled={isGenerating}
            />
          </div>
          <div className="composer-toolbar">
            <div className="composer-tools">
              {mode !== "imagine" && <><input ref={fileRef} type="file" accept="image/png,image/jpeg,image/webp,image/gif" onChange={chooseFile} hidden /><button className="composer-tool" type="button" onClick={() => fileRef.current?.click()} disabled={busy}><Paperclip size={16} /><span>Attach</span></button></>}
              <button className="composer-tool" type="button" onClick={onOpenSettings}><SlidersHorizontal size={15} /><span>{settings.responseStyle} · {settings.temperature.toFixed(1)}</span></button>
              {mode === "code" && <span className="composer-capability"><Code2 size={14} />Claude route · {settings.codeMaxTokens.toLocaleString()} max</span>}
              {mode === "imagine" && <span className="composer-capability"><Aperture size={14} />{settings.aspectRatio} · {settings.refineImagePrompt ? "Refined" : "Direct"}</span>}
            </div>
            <div className="send-cluster"><span className="keyboard-hint">Enter to send</span>{busy ? <button className="send-button stop" type="button" onClick={onStop} aria-label="Stop generation"><Square size={14} fill="currentColor" /></button> : <button className="send-button" type="submit" disabled={!composer.trim() && !attachment} aria-label={mode === "imagine" ? "Generate image" : "Send message"}>{mode === "imagine" ? <Sparkles size={17} /> : <ArrowUp size={18} />}</button>}</div>
          </div>
        </form>
        <p className="composer-disclaimer">Regieren can make mistakes. Verify important information. <span>{composer.length.toLocaleString()} characters</span></p>
      </div>
    </main>
  );
}
