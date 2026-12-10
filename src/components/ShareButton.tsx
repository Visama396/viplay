import { useEffect, useRef, useState } from "react";
import {
  shareOrCopy,
  shareTargetUrl,
  type ShareTarget,
} from "../lib/share";
import { useI18n } from "../lib/i18n";

interface ShareButtonProps {
  target: ShareTarget;
  /** Used as the title in the native share sheet. */
  title: string;
  className?: string;
  /** Optional visible text; hidden on small screens to save space. */
  label?: string;
}

type Status = "idle" | "shared" | "copied" | "failed";

export default function ShareButton({
  target,
  title,
  className = "",
  label,
}: ShareButtonProps) {
  const { t } = useI18n();
  const [status, setStatus] = useState<Status>("idle");
  const resetTimer = useRef<number | null>(null);

  useEffect(
    () => () => {
      if (resetTimer.current != null) window.clearTimeout(resetTimer.current);
    },
    [],
  );

  const showStatus = (next: Status) => {
    setStatus(next);
    if (resetTimer.current != null) window.clearTimeout(resetTimer.current);
    resetTimer.current = window.setTimeout(() => setStatus("idle"), 2200);
  };

  const handleClick = async (event: React.MouseEvent<HTMLButtonElement>) => {
    event.stopPropagation();
    const result = await shareOrCopy(shareTargetUrl(target), title);
    if (result === "cancelled") return;
    showStatus(result);
  };

  const message =
    status === "shared"
      ? t("share.shared")
      : status === "copied"
        ? t("share.copied")
        : status === "failed"
          ? t("share.failed")
          : t("share.share");

  const icon =
    status === "shared" || status === "copied" ? (
      <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <path d="M20 6L9 17l-5-5" />
      </svg>
    ) : status === "failed" ? (
      <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" aria-hidden="true">
        <path d="M18 6L6 18M6 6l12 12" />
      </svg>
    ) : (
      <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
        <circle cx="18" cy="5" r="3" />
        <circle cx="6" cy="12" r="3" />
        <circle cx="18" cy="19" r="3" />
        <path d="m8.6 13.5 6.8 4M15.4 6.5l-6.8 4" />
      </svg>
    );

  return (
    <button
      type="button"
      onClick={handleClick}
      className={`inline-flex items-center justify-center gap-1.5 transition ${className}`}
      aria-label={message}
      title={message}
    >
      {icon}
      {label && <span className="hidden sm:inline">{status === "idle" ? label : message}</span>}
      <span className="sr-only" role="status" aria-live="polite">
        {status === "idle" ? "" : message}
      </span>
    </button>
  );
}
