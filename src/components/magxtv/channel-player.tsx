"use client";

// Fullscreen-ish modal player for an iptv-org channel stream (HLS).
// Uses hls.js on browsers without native HLS; falls back to the native
// player on Safari/iOS. Streams from the open catalog can go offline —
// the player surfaces that honestly with a retry and a direct link.

import { useCallback, useEffect, useRef, useState } from "react";
import { ExternalLink, Loader2, RefreshCw, X } from "lucide-react";
import { Button } from "@/components/ui/button";
import { ChannelEntry, CHANNEL_CAT_LABEL } from "./use-channels";
import type HlsType from "hls.js";

function ChannelLogo({ channel, size = "md" }: { channel: ChannelEntry; size?: "md" | "lg" }) {
  const [broken, setBroken] = useState(false);
  const box = size === "lg" ? "h-14 w-14" : "h-10 w-10";
  if (!channel.logo || broken) {
    return (
      <span
        className={`${box} flex shrink-0 items-center justify-center rounded-lg bg-[var(--theme-c)]/15 font-bold text-[var(--theme-c)]`}
      >
        {channel.name.slice(0, 1).toUpperCase()}
      </span>
    );
  }
  return (
    <img
      src={channel.logo}
      alt=""
      loading="lazy"
      onError={() => setBroken(true)}
      className={`${box} shrink-0 rounded-lg bg-white/[0.04] object-contain p-1.5`}
    />
  );
}

export function ChannelPlayer({ channel, onClose }: { channel: ChannelEntry; onClose: () => void }) {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const [status, setStatus] = useState<"loading" | "playing" | "error">("loading");
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") onClose();
    };
    document.addEventListener("keydown", onKey);
    document.body.style.overflow = "hidden";
    return () => {
      document.removeEventListener("keydown", onKey);
      document.body.style.overflow = "";
    };
  }, [onClose]);

  useEffect(() => {
    const video = videoRef.current;
    if (!video) return;
    let killed = false;
    let hls: HlsType | null = null;
    const watchdog = window.setTimeout(() => {
      if (!killed && video.readyState < 2) setStatus("error");
    }, 15_000);

    (async () => {
      setStatus("loading");
      try {
        if (video.canPlayType("application/vnd.apple.mpegurl") && !("Hls" in window)) {
          // Safari / iOS: native HLS support
          video.src = channel.url;
        } else {
          const { default: HlsCtor } = await import("hls.js");
          if (killed) return;
          if (HlsCtor.isSupported()) {
            const inst = new HlsCtor({ enableWorker: true, maxBufferLength: 20 });
            hls = inst;
            inst.on(HlsCtor.Events.ERROR, (_e, data) => {
              if (data.fatal && !killed) setStatus("error");
            });
            inst.attachMedia(video);
            inst.loadSource(channel.url);
          } else {
            video.src = channel.url;
          }
        }
      } catch {
        if (!killed) setStatus("error");
      }
    })();

    const onPlaying = () => setStatus("playing");
    const onError = () => setStatus("error");
    video.addEventListener("playing", onPlaying);
    video.addEventListener("error", onError);

    return () => {
      killed = true;
      window.clearTimeout(watchdog);
      video.removeEventListener("playing", onPlaying);
      video.removeEventListener("error", onError);
      hls?.destroy();
      video.removeAttribute("src");
      video.load();
    };
  }, [channel.url, attempt]);

  const retry = useCallback(() => setAttempt((a) => a + 1), []);

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4 backdrop-blur-sm"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-label={`Playing ${channel.name}`}
    >
      <div
        className="glass w-full max-w-3xl overflow-hidden rounded-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center gap-3 border-b border-white/5 px-4 py-3">
          <ChannelLogo channel={channel} />
          <div className="min-w-0 flex-1">
            <div className="truncate text-sm font-semibold">{channel.name}</div>
            <div className="truncate text-xs text-ink-3">
              {channel.cats.map((c) => CHANNEL_CAT_LABEL[c] ?? c).join(" · ")}
              {channel.quality ? ` · ${channel.quality}` : ""}
            </div>
          </div>
          <Button variant="ghost" size="icon" onClick={onClose} aria-label="Close player">
            <X className="h-4 w-4" aria-hidden />
          </Button>
        </div>

        <div className="relative aspect-video bg-black">
          <video
            ref={videoRef}
            className="h-full w-full"
            autoPlay
            playsInline
            controls
            poster=""
          />
          {status === "loading" && (
            <div className="absolute inset-0 flex items-center justify-center bg-black/60">
              <div className="flex items-center gap-2 text-sm text-ink-2">
                <Loader2 className="h-4 w-4 animate-spin" aria-hidden /> Connecting to stream…
              </div>
            </div>
          )}
          {status === "error" && (
            <div className="absolute inset-0 flex flex-col items-center justify-center gap-3 bg-black/75 p-6 text-center">
              <p className="max-w-sm text-sm text-ink-2">
                This stream is not reachable right now — free channels from the open catalog go
                offline and come back frequently. Try again, or pick another channel.
              </p>
              <div className="flex gap-2">
                <Button onClick={retry} variant="secondary" size="sm">
                  <RefreshCw className="h-4 w-4" aria-hidden /> Retry
                </Button>
                <a
                  href={channel.url}
                  target="_blank"
                  rel="noopener noreferrer"
                  className="flex h-9 items-center gap-2 rounded-lg border border-white/10 px-3 text-sm text-ink-2 hover:bg-white/5"
                >
                  <ExternalLink className="h-4 w-4" aria-hidden /> Direct stream
                </a>
              </div>
            </div>
          )}
        </div>

        <div className="px-4 py-2.5 text-[11px] text-ink-4">
          Stream from the iptv-org open catalog · playback depends on the broadcaster&apos;s availability
          and your region.
        </div>
      </div>
    </div>
  );
}

export { ChannelLogo };
