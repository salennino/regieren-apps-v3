"use client";

import { useMemo, useState } from "react";
import { AnimatePresence, motion } from "framer-motion";
import { Aperture, Check, ChevronRight, Code2, MessageCircle, MoreHorizontal, Pin, Plus, Search, Settings2, Trash2, X } from "lucide-react";
import { MODE_META } from "@/lib/prompts";
import type { AssistantMode, SessionSummary, WorkerHealth, WorkspaceSettings } from "@/lib/types";
import { Wordmark } from "./brand";

const modeIcons = { chat: MessageCircle, code: Code2, imagine: Aperture };

interface SidebarProps {
  open: boolean;
  settings: WorkspaceSettings;
  sessions: SessionSummary[];
  activeSessionId: string | null;
  health: WorkerHealth | null;
  onClose: () => void;
  onMode: (mode: AssistantMode) => void;
  onNew: () => void;
  onOpenSession: (id: string) => void;
  onDeleteSession: (id: string) => void;
  onPinSession: (id: string, pinned: boolean) => void;
  onOpenSettings: () => void;
  onOpenDiagnostics: () => void;
}

function timeLabel(date: string) {
  const value = new Date(date);
  const now = new Date();
  const days = Math.floor((now.getTime() - value.getTime()) / 86_400_000);
  if (days === 0) return value.toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" });
  if (days === 1) return "Yesterday";
  if (days < 7) return `${days}d ago`;
  return value.toLocaleDateString([], { month: "short", day: "numeric" });
}

export function Sidebar(props: SidebarProps) {
  const { open, settings, sessions, activeSessionId, health, onClose, onMode, onNew, onOpenSession, onDeleteSession, onPinSession, onOpenSettings, onOpenDiagnostics } = props;
  const [query, setQuery] = useState("");
  const [menuId, setMenuId] = useState<string | null>(null);
  const filtered = useMemo(() => sessions.filter((session) => `${session.title} ${session.previewSnippet}`.toLowerCase().includes(query.toLowerCase())), [sessions, query]);
  const pinned = filtered.filter((session) => session.pinned);
  const recent = filtered.filter((session) => !session.pinned);

  const renderSession = (session: SessionSummary) => {
    const Icon = modeIcons[session.mode];
    return (
      <div className={`session-row ${activeSessionId === session.id ? "active" : ""}`} key={session.id}>
        <button className="session-main" type="button" onClick={() => { onOpenSession(session.id); onClose(); }}>
          <span className="session-icon"><Icon size={14} /></span>
          <span className="session-copy"><strong>{session.title}</strong><small>{session.previewSnippet || MODE_META[session.mode].label}</small></span>
          <time>{timeLabel(session.updatedAt)}</time>
        </button>
        <button className="session-more icon-button" type="button" aria-label={`Actions for ${session.title}`} onClick={() => setMenuId(menuId === session.id ? null : session.id)}><MoreHorizontal size={15} /></button>
        <AnimatePresence>
          {menuId === session.id && (
            <motion.div className="session-menu" initial={{ opacity: 0, y: -5, scale: .97 }} animate={{ opacity: 1, y: 0, scale: 1 }} exit={{ opacity: 0, y: -4, scale: .98 }}>
              <button type="button" onClick={() => { onPinSession(session.id, !session.pinned); setMenuId(null); }}><Pin size={13} />{session.pinned ? "Unpin session" : "Pin to top"}{session.pinned && <Check size={12} />}</button>
              <button type="button" className="danger" onClick={() => { onDeleteSession(session.id); setMenuId(null); }}><Trash2 size={13} />Delete session</button>
            </motion.div>
          )}
        </AnimatePresence>
      </div>
    );
  };

  return (
    <>
      <AnimatePresence>{open && <motion.button aria-label="Close navigation" className="sidebar-scrim" onClick={onClose} initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} />}</AnimatePresence>
      <aside className={`sidebar ${open ? "mobile-open" : ""}`}>
        <div className="sidebar-head">
          <Wordmark />
          <button className="mobile-close icon-button" type="button" onClick={onClose} aria-label="Close sidebar"><X size={18} /></button>
        </div>
        <button className="new-session" type="button" onClick={() => { onNew(); onClose(); }}>
          <span><Plus size={17} />New session</span><kbd>⌘ ⇧ O</kbd>
        </button>
        <nav className="mode-nav" aria-label="Assistant modes">
          <p className="nav-label">Workspace</p>
          {(Object.keys(MODE_META) as AssistantMode[]).map((mode, index) => {
            const Icon = modeIcons[mode];
            const active = settings.activeMode === mode;
            return (
              <button type="button" key={mode} className={active ? "active" : ""} onClick={() => onMode(mode)}>
                <span className="mode-nav-icon"><Icon size={17} /></span>
                <span><strong>{MODE_META[mode].label}</strong><small>{mode === "chat" ? "Ask & analyze" : mode === "code" ? "Build & preview" : "Create images"}</small></span>
                <span className="mode-index">0{index + 1}</span>
                {active && <motion.span className="active-rail" layoutId="active-mode-rail" />}
              </button>
            );
          })}
        </nav>
        <div className="history-section">
          <div className="history-heading"><p className="nav-label">Library <span>{sessions.length}</span></p></div>
          <label className="history-search"><Search size={14} /><input value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Find a session…" aria-label="Search sessions" />{query && <button type="button" onClick={() => setQuery("")} aria-label="Clear search"><X size={12} /></button>}</label>
          <div className="session-list">
            {pinned.length > 0 && <div className="session-group"><p>Pinned</p>{pinned.map(renderSession)}</div>}
            {recent.length > 0 && <div className="session-group"><p>{pinned.length ? "Recent" : "Sessions"}</p>{recent.map(renderSession)}</div>}
            {filtered.length === 0 && <div className="history-empty"><span>No matching sessions</span><small>{query ? "Try another title or keyword." : "Your conversations will appear here."}</small></div>}
          </div>
        </div>
        <div className="sidebar-footer">
          <button type="button" className="worker-pill" onClick={onOpenDiagnostics}>
            <span className={`status-dot ${health?.isOnline ? "online" : "offline"}`} />
            <span><strong>LLM Key {health?.isOnline ? "connected" : "gateway"}</strong><small>{health ? `${health.latencyMs} ms · ${health.statusText}` : "Checking local gateway…"}</small></span>
            <ChevronRight size={14} />
          </button>
          <button type="button" className="profile-button" onClick={onOpenSettings}>
            <span className="avatar">{settings.userName ? settings.userName.slice(0, 1).toUpperCase() : "R"}</span>
            <span><strong>{settings.userName || "Your workspace"}</strong><small>Preferences & parameters</small></span>
            <Settings2 size={16} />
          </button>
        </div>
      </aside>
    </>
  );
}
