export function BrandMark({ size = 30, className = "" }: { size?: number; className?: string }) {
  return (
    <svg width={size} height={size} viewBox="0 0 32 32" fill="none" className={className} aria-hidden="true">
      <rect x="1" y="1" width="30" height="30" rx="9" stroke="currentColor" strokeOpacity=".22" />
      <path d="M16 7V25M7 16H25" stroke="currentColor" strokeWidth="1.5" />
      <path d="M10 10L22 22M22 10L10 22" stroke="currentColor" strokeOpacity=".42" />
      <circle cx="16" cy="16" r="4.25" fill="currentColor" />
      <circle cx="16" cy="16" r="1.5" fill="var(--surface-inverse)" />
    </svg>
  );
}

export function Wordmark({ compact = false }: { compact?: boolean }) {
  return (
    <div className="wordmark">
      <BrandMark size={compact ? 27 : 31} />
      {!compact && <><span>REGIEREN</span><small>AI / 02</small></>}
    </div>
  );
}
