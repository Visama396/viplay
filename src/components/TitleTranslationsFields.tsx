import { useId, useState } from "react";
import { LANGUAGES } from "../lib/language";
import { useI18n } from "../lib/i18n";

interface TitleTranslationsFieldsProps {
  /** Default title, shown as the placeholder so empty inputs make the fallback clear. */
  defaultTitle: string;
  value: Record<string, string>;
  onChange: (value: Record<string, string>) => void;
  inputClass: string;
  /** Render the inputs directly, without the collapsible wrapper. */
  embedded?: boolean;
}

/**
 * Optional per-language song title inputs shared by the upload and edit
 * dialogs. Any empty language falls back to the default title.
 */
export default function TitleTranslationsFields({
  defaultTitle,
  value,
  onChange,
  inputClass,
  embedded = false,
}: TitleTranslationsFieldsProps) {
  const { t } = useI18n();
  const idPrefix = useId();
  const [open, setOpen] = useState(() =>
    Object.values(value).some((title) => title.trim() !== ""),
  );

  const fields = (
    <div className="grid gap-3 sm:grid-cols-2">
      {LANGUAGES.map((language) => {
        const inputId = `${idPrefix}-${language.code}`;
        return (
          <div key={language.code}>
            <label
              htmlFor={inputId}
              className="mb-1 block text-xs text-zinc-400"
            >
              {language.label}
            </label>
            <input
              id={inputId}
              type="text"
              value={value[language.code] ?? ""}
              onChange={(e) =>
                onChange({ ...value, [language.code]: e.target.value })
              }
              className={inputClass}
              maxLength={120}
              placeholder={defaultTitle || t("upload.songTitlePlaceholder")}
            />
          </div>
        );
      })}
    </div>
  );

  if (embedded) {
    return (
      <div>
        <div className="mb-2 text-xs text-zinc-400">
          {t("titles.localized")}{" "}
          <span className="text-zinc-600">{t("titles.localizedHint")}</span>
        </div>
        {fields}
      </div>
    );
  }

  return (
    <div className="rounded-xl border border-zinc-800">
      <button
        type="button"
        onClick={() => setOpen((o) => !o)}
        className="flex w-full items-center justify-between px-4 py-2.5 text-left text-xs text-zinc-400 transition hover:text-white"
        aria-expanded={open}
      >
        <span>
          {t("titles.localized")}{" "}
          <span className="text-zinc-600">{t("titles.localizedHint")}</span>
        </span>
        <span className="text-lg leading-none">{open ? "−" : "+"}</span>
      </button>
      {open && (
        <div className="border-t border-zinc-800 p-4">{fields}</div>
      )}
    </div>
  );
}
