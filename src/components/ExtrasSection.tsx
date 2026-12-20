import { useState, type ReactNode } from "react";
import { useI18n } from "../lib/i18n";

interface ExtrasSectionProps {
  children: ReactNode;
  /** Shows a dot when the collapsed section contains values. */
  hasContent?: boolean;
}

/**
 * Collapsible wrapper for optional song fields (localized titles, secondary
 * lyrics). Keeps the required part of the create/edit form short.
 */
export default function ExtrasSection({
  children,
  hasContent = false,
}: ExtrasSectionProps) {
  const { t } = useI18n();
  const [open, setOpen] = useState(false);

  return (
    <div className="rounded-xl border border-zinc-800">
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        className="flex w-full items-center justify-between px-4 py-2.5 text-left text-xs text-zinc-400 transition hover:text-white"
        aria-expanded={open}
      >
        <span className="flex items-center gap-1.5">
          {t("extras.title")}{" "}
          <span className="text-zinc-600">{t("common.optional")}</span>
          {hasContent && !open && (
            <span
              className="h-1.5 w-1.5 rounded-full bg-rose-500"
              aria-hidden="true"
            />
          )}
        </span>
        <span className="text-lg leading-none">{open ? "−" : "+"}</span>
      </button>
      {open && (
        <div className="space-y-4 border-t border-zinc-800 p-4">{children}</div>
      )}
    </div>
  );
}
