import { supabase } from "./supabase";

/** Local calendar day as YYYY-MM-DD (used for year boundaries in recaps). */
export function localDateKey(date = new Date()): string {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

/**
 * Appends a chunk of listened time / qualified plays for a signed-in account.
 * Best-effort: a missing migration or network error never interrupts playback.
 */
export async function recordListeningSession(
  accountId: string,
  songId: string,
  seconds: number,
  plays: number,
  localDate = localDateKey(),
): Promise<void> {
  const wholeSeconds = Math.max(0, Math.floor(seconds));
  const wholePlays = Math.max(0, Math.floor(plays));
  if (wholeSeconds === 0 && wholePlays === 0) return;
  try {
    await supabase.from("listening_sessions").insert({
      account_id: accountId,
      song_id: songId,
      local_date: localDate,
      seconds: wholeSeconds,
      plays: wholePlays,
    });
  } catch {
    // Listening stats are best-effort; never block playback.
  }
}
