"use client";

import { useState, type ReactNode } from "react";
import ReactMarkdown, { type Components } from "react-markdown";
import remarkGfm from "remark-gfm";
import { copyToClipboard } from "@/lib/clipboard";
import { Check, Copy, Download, Play } from "lucide-react";

function saveText(content: string, filename: string) {
  const url = URL.createObjectURL(new Blob([content], { type: "text/plain;charset=utf-8" }));
  const anchor = document.createElement("a");
  anchor.href = url;
  anchor.download = filename;
  anchor.click();
  URL.revokeObjectURL(url);
}

function CodeBlock({ className, children, onPreview }: { className?: string; children: ReactNode; onPreview: (code: string) => void }) {
  const [copied, setCopied] = useState(false);
  const code = String(children).replace(/\n$/, "");
  const language = /language-(\w+)/.exec(className || "")?.[1]?.toLowerCase() || "text";
  const isHtml = language === "html" || language === "xml";
  const copy = async () => {
    await copyToClipboard(code);
    setCopied(true);
    window.setTimeout(() => setCopied(false), 1600);
  };
  return (
    <div className="code-block">
      <div className="code-toolbar">
        <div className="code-language"><span className="code-dot" />{language}</div>
        <div className="code-actions">
          {isHtml && <button type="button" onClick={() => onPreview(code)}><Play size={13} /> Preview</button>}
          <button type="button" onClick={() => saveText(code, `regieren.${language === "text" ? "txt" : language}`)}><Download size={13} /> Save</button>
          <button type="button" onClick={copy}>{copied ? <Check size={13} /> : <Copy size={13} />}{copied ? "Copied" : "Copy"}</button>
        </div>
      </div>
      <pre><code>{code}</code></pre>
    </div>
  );
}

export function MarkdownMessage({ content, onPreview }: { content: string; onPreview: (code: string) => void }) {
  const components: Components = {
    pre: ({ children }) => <>{children}</>,
    code: ({ className, children }) => {
      const isBlock = Boolean(className) || String(children).includes("\n");
      return isBlock
        ? <CodeBlock className={className} onPreview={onPreview}>{children}</CodeBlock>
        : <code className="inline-code">{children}</code>;
    },
    a: ({ href, children }) => <a href={href} target="_blank" rel="noreferrer">{children}</a>,
    table: ({ children }) => <div className="table-scroll"><table>{children}</table></div>,
  };
  return <div className="markdown-body"><ReactMarkdown remarkPlugins={[remarkGfm]} components={components}>{content}</ReactMarkdown></div>;
}
