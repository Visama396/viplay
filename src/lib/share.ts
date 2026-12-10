/** Shareable deep links to a song or a playlist. */
export type ShareTarget =
  | { kind: "song"; id: string }
  | { kind: "playlist"; id: string };

export type ShareResult = "shared" | "copied" | "cancelled" | "failed";

/**
 * Reads the target encoded in the current URL (`?song=<id>` or
 * `?playlist=<id>`). Songs win when both are present.
 */
export function readShareTarget(): ShareTarget | null {
  if (typeof window === "undefined") return null;
  const params = new URLSearchParams(window.location.search);
  const songId = params.get("song");
  if (songId) return { kind: "song", id: songId };
  const playlistId = params.get("playlist");
  if (playlistId) return { kind: "playlist", id: playlistId };
  return null;
}

/** Builds an absolute link that replaces any other query/hash params. */
export function shareTargetUrl(target: ShareTarget): string {
  const url = new URL(window.location.href);
  url.search = "";
  url.hash = "";
  url.searchParams.set(target.kind, target.id);
  return url.toString();
}

/** Uses the native share sheet when available, otherwise copies the link. */
export async function shareOrCopy(
  url: string,
  title: string,
): Promise<ShareResult> {
  if (typeof navigator !== "undefined" && typeof navigator.share === "function") {
    try {
      await navigator.share({ title, url });
      return "shared";
    } catch (error) {
      // Closing the native sheet is not an error worth reporting.
      if ((error as { name?: string } | null)?.name === "AbortError") {
        return "cancelled";
      }
      // Any other failure falls through to the clipboard.
    }
  }

  try {
    if (navigator.clipboard?.writeText) {
      await navigator.clipboard.writeText(url);
      return "copied";
    }
  } catch {
    // Clipboard API blocked (permissions/insecure context): try the fallback.
  }

  try {
    const textarea = document.createElement("textarea");
    textarea.value = url;
    textarea.setAttribute("readonly", "");
    textarea.style.position = "fixed";
    textarea.style.opacity = "0";
    document.body.appendChild(textarea);
    textarea.select();
    const copied = document.execCommand("copy");
    textarea.remove();
    return copied ? "copied" : "failed";
  } catch {
    return "failed";
  }
}
