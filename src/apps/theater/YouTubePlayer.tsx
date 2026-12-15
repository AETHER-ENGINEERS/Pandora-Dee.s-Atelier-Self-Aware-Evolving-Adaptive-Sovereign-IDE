// A YouTube link playing in the Theatre. Used by src/apps/Theater.tsx.

import { useEffect, useRef, useState } from "react";
import { useDesk } from "../../lib/store.ts";
import { leftOff, rememberPosition, type Video } from "../../lib/theater.ts";
import { allowed, blockedBecause } from "../../lib/privacy.ts";

/** A YouTube link playing: YouTube's no-cookie player, starting where it was left on this device (or where the link
 *  said), remembering as it plays, and on to the next video when it ends. Its messages are only taken from its own
 *  frame. With the web switched off in Privacy it says so instead. */
export function YouTubePlayer({ v, onEnded }: { v: Video; onEnded: () => void }) {
  const frame = useRef<HTMLIFrameElement>(null);
  const ended = useRef(onEnded);
  ended.current = onEnded;
  const privacy = useDesk((s) => s.privacy);
  const web = allowed(privacy, "web");
  const [from] = useState(() => Math.floor(leftOff(v.id) || v.start || 0));
  useEffect(() => {
    if (!web) return;
    let at = 0;
    let length = v.seconds;
    const msg = (e: MessageEvent) => {
      if (!frame.current || e.source !== frame.current.contentWindow) return;
      let d: { info?: { currentTime?: number; duration?: number; playerState?: number } } | null = null;
      try {
        d = typeof e.data === "string" ? JSON.parse(e.data) : e.data;
      } catch {
        return;
      }
      const info = d?.info;
      if (!info) return;
      if (typeof info.currentTime === "number") at = info.currentTime;
      if (typeof info.duration === "number" && info.duration > 0) length = info.duration;
      if (info.playerState === 0) ended.current();
    };
    window.addEventListener("message", msg);
    // the player only reports its time once it's asked to (YouTube's own iframe API does the same)
    const hello = () => frame.current?.contentWindow?.postMessage(JSON.stringify({ event: "listening", id: 1, channel: "widget" }), "*");
    const f = frame.current;
    const again = () => (hello(), window.setTimeout(hello, 1000));
    f?.addEventListener("load", again);
    const save = window.setInterval(() => at && rememberPosition(v.id, at, length), 4000);
    return () => {
      window.removeEventListener("message", msg);
      f?.removeEventListener("load", again);
      window.clearInterval(save);
      if (at) rememberPosition(v.id, at, length);
    };
  }, [v.id, v.seconds, web]);
  if (!web)
    return (
      <div className="theater-video theater-yt-off">
        <p>{blockedBecause(privacy, "web")}</p>
        <p className="faint small">YouTube links play from YouTube, so they need the web switched on in Privacy.</p>
      </div>
    );
  const src = `https://www.youtube-nocookie.com/embed/${v.yt}?autoplay=1&enablejsapi=1&rel=0&playsinline=1&start=${from}&origin=${encodeURIComponent(location.origin)}`;
  return <iframe key={v.id} ref={frame} className="theater-video" src={src} title={v.name} allow="autoplay; encrypted-media; picture-in-picture; fullscreen" allowFullScreen referrerPolicy="strict-origin-when-cross-origin" />;
}
