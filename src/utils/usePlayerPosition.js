import { useEffect, useRef } from "react";
import { IS_DESKTOP } from "./api";
import { storage } from "./storage";

// Positions earlier than this aren't worth resuming
const MIN_RESUME_SECONDS = 30;
// Past this share of the runtime the title counts as finished: start over
const MAX_RESUME_PERCENT = 95;

/** Seconds to continue a title from, or 0 to start at the beginning. */
export function resumePositionFor(progressKey, progressPercent) {
  const seconds = storage.get("dlTime_" + progressKey) || 0;
  if (seconds < MIN_RESUME_SECONDS || (progressPercent || 0) >= MAX_RESUME_PERCENT)
    return 0;
  return seconds;
}

/**
 * Continues playback where you left off.
 *
 * Web/TV: the page can't look inside the sandboxed player iframe, but Vidrift
 * and our own HiAnime page post their position ({ type: "vidrift:progress" or
 * "aetherflix:progress", currentTime, duration }), which goes to onPosition.
 * Vidrift also seeks on { type: "vidrift:resume", currentTime }.
 * Desktop: the page's own tracker reads the position; this only seeks the
 * <webview>'s video to resumeAt once it has loaded.
 *
 * @param {object}   o
 * @param {object}   o.frameRef    ref to the player <iframe> / <webview>
 * @param {boolean}  o.active      playing in the page (not popped out)
 * @param {number}   o.resumeAt    seconds to continue from, 0 = from the start
 * @param {boolean}  o.canSeek     desktop: the video is in the top frame
 * @param {boolean}  o.postsResume the source accepts "vidrift:resume"
 * @param {function} o.matches     (vidrift message) => is it the title/episode on screen
 * @param {function} o.onPosition  (currentTime, duration) => void
 * @param {string}   o.resetKey    changes with the title, episode or source
 */
export function usePlayerPosition({
  frameRef,
  active,
  resumeAt,
  canSeek,
  postsResume,
  matches,
  onPosition,
  resetKey,
}) {
  const onPositionRef = useRef(onPosition);
  onPositionRef.current = onPosition;
  const matchesRef = useRef(matches);
  matchesRef.current = matches;

  // Web: positions reported by the player
  useEffect(() => {
    if (!active || IS_DESKTOP) return undefined;
    let resumePending = postsResume && resumeAt > 0;
    const onMessage = (e) => {
      const frame = frameRef.current;
      // Only the player currently on screen may report a position
      if (!frame || e.source !== frame.contentWindow) return;
      const d = e.data;
      if (!d || typeof d !== "object") return;
      if (d.type !== "vidrift:progress" && d.type !== "aetherflix:progress") return;
      if (d.type === "vidrift:progress" && !matchesRef.current(d)) return;
      const ct = Number(d.currentTime);
      const duration = Number(d.duration);
      if (!(duration > 0) || !Number.isFinite(duration) || !(ct >= 0) || ct > duration) return;
      // The resume request didn't land (player wasn't listening yet): ask once more
      // instead of saving the restart position over the real one.
      if (resumePending && ct < resumeAt - 10) {
        resumePending = false;
        frame.contentWindow.postMessage({ type: "vidrift:resume", currentTime: resumeAt }, "*");
        return;
      }
      resumePending = false;
      onPositionRef.current(ct, duration);
    };
    window.addEventListener("message", onMessage);
    return () => window.removeEventListener("message", onMessage);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [active, resetKey, resumeAt, postsResume]);

  // Continue from resumeAt
  useEffect(() => {
    const frame = frameRef.current;
    if (!active || !(resumeAt > 0) || !frame) return undefined;

    if (!IS_DESKTOP) {
      if (!postsResume) return undefined;
      const send = () =>
        frame.contentWindow?.postMessage({ type: "vidrift:resume", currentTime: resumeAt }, "*");
      frame.addEventListener("load", send);
      return () => frame.removeEventListener("load", send);
    }

    if (!canSeek || typeof frame.executeJavaScript !== "function") return undefined;
    let tries = 0;
    const timer = setInterval(async () => {
      if (++tries > 60) return clearInterval(timer); // give up after a minute
      try {
        const done = await frame.executeJavaScript(`(() => {
          const v = document.querySelector("video");
          if (!v || !(v.duration > ${resumeAt})) return false;
          if (v.currentTime < ${resumeAt} - 5) v.currentTime = ${resumeAt};
          return true;
        })()`);
        if (done) clearInterval(timer);
      } catch {
        // webview not attached yet
      }
    }, 1000);
    return () => clearInterval(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [active, resumeAt, canSeek, postsResume, resetKey]);
}
