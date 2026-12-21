import { useCallback, useEffect, useRef } from "react";
import type { RefObject } from "react";
import type { Account } from "../lib/auth";
import type { Song } from "../lib/types";
import { localDateKey, recordListeningSession } from "../lib/listening";

/** How often pending listening time is sent to the server while playing. */
const FLUSH_INTERVAL_MS = 15_000;

/** A play is counted once at least this fraction of the song has been heard. */
const PLAY_THRESHOLD = 0.1;

interface ListeningTrackerOptions {
  audioRef: RefObject<HTMLAudioElement | null>;
  song: Song | undefined;
  account: Account | null;
  /** 0 = off, 1 = repeat one, 2 = repeat playlist (only 1 wraps the song). */
  loop: 0 | 1 | 2;
  /** Called whenever a play qualifies (song start + each repeat-one loop). */
  onPlayCounted: (songId: string) => void;
}

export interface ListeningTrackerControls {
  /**
   * Call right before programmatically moving the playhead so a backward seek
   * is not mistaken for a repeat-one loop wrap.
   */
  markManualSeek: (targetSeconds: number) => void;
}

interface TrackerState {
  songId: string | null;
  /** Unflushed listened seconds (fractional remainder is kept between flushes). */
  seconds: number;
  /** Unflushed qualified plays. */
  plays: number;
  /** Seconds heard during the current playback iteration (reset on loop wrap). */
  iterationSeconds: number;
  /** Whether the current iteration already counted its play. */
  iterationPlayed: boolean;
  /** performance.now() of the last accumulation tick; null while not playing. */
  lastTick: number | null;
  /** Last observed audio.currentTime, for loop-wrap detection. */
  lastPosition: number;
  /** performance.now() of the last successful flush attempt. */
  lastFlushAt: number;
  /** Local calendar day the pending seconds/plays belong to. */
  localDate: string;
}

/**
 * Tracks actual listening time and qualified plays for the current song.
 *
 * - Time is measured with a wall clock while the audio element is playing
 *   (paused/buffering time is excluded), so background playback and looped
 *   repeats are counted.
 * - A play is counted once >= 10% of the song has been heard in an iteration.
 *   In repeat-one mode every loop wrap starts a new iteration, so each repeat
 *   counts as another play (as if the user pressed play again).
 * - For signed-in accounts, pending time/plays are flushed to
 *   `listening_sessions` periodically and on pause / song change / tab hide.
 */
export function useListeningTracker({
  audioRef,
  song,
  account,
  loop,
  onPlayCounted,
}: ListeningTrackerOptions): ListeningTrackerControls {
  const stateRef = useRef<TrackerState>({
    songId: null,
    seconds: 0,
    plays: 0,
    iterationSeconds: 0,
    iterationPlayed: false,
    lastTick: null,
    lastPosition: 0,
    lastFlushAt: 0,
    localDate: localDateKey(),
  });
  const latestRef = useRef({
    account,
    loop,
    onPlayCounted,
    fallbackDuration: song?.duration ?? 0,
  });
  latestRef.current = {
    account,
    loop,
    onPlayCounted,
    fallbackDuration: song?.duration ?? 0,
  };
  /** Playhead position of an in-flight manual seek, if any. */
  const manualSeekRef = useRef<number | null>(null);

  const getDuration = useCallback((): number => {
    const audio = audioRef.current;
    if (audio && Number.isFinite(audio.duration) && audio.duration > 0) {
      return audio.duration;
    }
    return latestRef.current.fallbackDuration > 0
      ? latestRef.current.fallbackDuration
      : 0;
  }, [audioRef]);

  const countPlayIfDue = useCallback(() => {
    const state = stateRef.current;
    if (!state.songId || state.iterationPlayed) return;
    const duration = getDuration();
    if (duration <= 0) return;
    if (state.iterationSeconds >= duration * PLAY_THRESHOLD) {
      state.iterationPlayed = true;
      state.plays += 1;
      latestRef.current.onPlayCounted(state.songId);
    }
  }, [getDuration]);

  /** Sends pending time/plays for the current local day without accumulating. */
  const sendPending = useCallback(() => {
    const state = stateRef.current;
    if (!state.songId) return;
    const wholeSeconds = Math.floor(state.seconds);
    const plays = state.plays;
    state.lastFlushAt = performance.now();
    if (wholeSeconds <= 0 && plays <= 0) return;

    state.seconds -= wholeSeconds;
    state.plays = 0;
    const account = latestRef.current.account;
    if (account) {
      void recordListeningSession(
        account.id,
        state.songId,
        wholeSeconds,
        plays,
        state.localDate,
      );
    }
  }, []);

  /** Adds wall-clock time since the last tick while playback is running. */
  const accumulate = useCallback(
    (now = performance.now()) => {
      const state = stateRef.current;
      if (state.lastTick == null) return;
      const delta = (now - state.lastTick) / 1000;
      state.lastTick = now;
      if (!state.songId || delta <= 0) return;
      const today = localDateKey();
      if (today !== state.localDate) {
        // Keep the previous day's stats in their own year before adding more.
        sendPending();
        state.localDate = today;
      }
      state.seconds += delta;
      state.iterationSeconds += delta;
      countPlayIfDue();
    },
    [countPlayIfDue, sendPending],
  );

  const flush = useCallback(() => {
    accumulate();
    sendPending();
  }, [accumulate, sendPending]);

  const markManualSeek = useCallback((targetSeconds: number) => {
    manualSeekRef.current = targetSeconds;
  }, []);

  useEffect(() => {
    const audio = audioRef.current;
    if (!audio || !song) return;
    const songId = song.id;

    // Start a fresh tracking window for this song.
    const state = stateRef.current;
    state.songId = songId;
    state.seconds = 0;
    state.plays = 0;
    state.iterationSeconds = 0;
    state.iterationPlayed = false;
    state.lastTick = null;
    state.lastPosition = 0;
    state.lastFlushAt = performance.now();
    state.localDate = localDateKey();
    manualSeekRef.current = null;

    /** Detects a repeat-one loop wrap from the playhead jumping back to start. */
    const handlePosition = (position: number, now: number) => {
      const prev = state.lastPosition;
      state.lastPosition = position;

      const manualTarget = manualSeekRef.current;
      if (manualTarget != null) {
        if (Math.abs(position - manualTarget) <= 1.5) {
          manualSeekRef.current = null;
          return;
        }
        // Forward movement means an earlier seek already landed.
        if (position > prev) manualSeekRef.current = null;
      }

      if (!(position < prev)) return;
      const duration = getDuration();
      if (duration <= 0) return;
      const isLoopWrap =
        latestRef.current.loop === 1 &&
        prev >= duration * 0.8 &&
        position <= duration * 0.2;
      if (!isLoopWrap) return;

      // A new iteration began: previous time is already accumulated, and the
      // next play can be earned once 10% of the new iteration is heard.
      accumulate(now);
      state.iterationSeconds = 0;
      state.iterationPlayed = false;
    };

    const onPlay = () => {
      if (state.lastTick == null) state.lastTick = performance.now();
    };
    const onPlaying = () => {
      if (state.lastTick == null) state.lastTick = performance.now();
    };
    const onPause = () => {
      flush();
      state.lastTick = null;
    };
    const onWaiting = () => {
      accumulate();
      state.lastTick = null;
    };
    const onEnded = () => {
      accumulate();
      state.lastTick = null;
      flush();
    };
    const onTimeUpdate = () => {
      const now = performance.now();
      accumulate(now);
      handlePosition(audio.currentTime, now);
    };
    const onSeeked = () => {
      const target = manualSeekRef.current;
      if (target != null && Math.abs(audio.currentTime - target) <= 1.5) {
        // Manual seek: update the reference position, never treat it as a loop.
        manualSeekRef.current = null;
        state.lastPosition = audio.currentTime;
        return;
      }
      handlePosition(audio.currentTime, performance.now());
    };
    const onVisibilityChange = () => {
      if (document.visibilityState === "hidden") flush();
    };
    const onPageHide = () => flush();

    audio.addEventListener("play", onPlay);
    audio.addEventListener("playing", onPlaying);
    audio.addEventListener("pause", onPause);
    audio.addEventListener("waiting", onWaiting);
    audio.addEventListener("ended", onEnded);
    audio.addEventListener("timeupdate", onTimeUpdate);
    audio.addEventListener("seeked", onSeeked);
    document.addEventListener("visibilitychange", onVisibilityChange);
    window.addEventListener("pagehide", onPageHide);

    // Wall-clock interval: keeps accumulating even when audio timeupdate is
    // coarse, and flushes pending stats periodically.
    const interval = window.setInterval(() => {
      accumulate();
      if (
        state.lastTick != null &&
        performance.now() - state.lastFlushAt >= FLUSH_INTERVAL_MS
      ) {
        flush();
      }
    }, 1000);

    return () => {
      window.clearInterval(interval);
      audio.removeEventListener("play", onPlay);
      audio.removeEventListener("playing", onPlaying);
      audio.removeEventListener("pause", onPause);
      audio.removeEventListener("waiting", onWaiting);
      audio.removeEventListener("ended", onEnded);
      audio.removeEventListener("timeupdate", onTimeUpdate);
      audio.removeEventListener("seeked", onSeeked);
      document.removeEventListener("visibilitychange", onVisibilityChange);
      window.removeEventListener("pagehide", onPageHide);
      // Persist whatever is left for the song being left/unmounted.
      flush();
      state.songId = null;
      state.seconds = 0;
      state.plays = 0;
      state.iterationSeconds = 0;
      state.iterationPlayed = false;
      state.lastTick = null;
      state.lastPosition = 0;
      state.localDate = localDateKey();
      manualSeekRef.current = null;
    };
  }, [audioRef, song?.id, accumulate, flush, getDuration]);

  return { markManualSeek };
}
