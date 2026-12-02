"use client";

// Web Push subscription flow: permission → service worker → pushManager
// subscription → stored server-side for the notifier cron worker.

import { useCallback, useEffect, useState } from "react";
import { VAPID_PUBLIC_KEY } from "@/lib/push/public-key";

export type PushState = "checking" | "unsupported" | "denied" | "unsubscribed" | "subscribed" | "error";

function urlBase64ToUint8Array(base64: string): Uint8Array {
  const padding = "=".repeat((4 - (base64.length % 4)) % 4);
  const b64 = (base64 + padding).replace(/-/g, "+").replace(/_/g, "/");
  const raw = atob(b64);
  const out = new Uint8Array(raw.length);
  for (let i = 0; i < raw.length; i++) out[i] = raw.charCodeAt(i);
  return out;
}

export interface TestResult {
  sent: number;
  total: number;
  failed: number;
}

export function usePush() {
  const [state, setState] = useState<PushState>("checking");
  const [message, setMessage] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const syncExisting = useCallback(async (): Promise<void> => {
    const reg = await navigator.serviceWorker.register("/sw.js");
    await navigator.serviceWorker.ready;
    const existing = await reg.pushManager.getSubscription();
    if (existing) {
      await fetch("/api/push/subscribe", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ subscription: existing.toJSON() }),
      });
      setState("subscribed");
    } else {
      setState(Notification.permission === "denied" ? "denied" : "unsubscribed");
    }
  }, []);

  useEffect(() => {
    (async () => {
      try {
        if (
          typeof window === "undefined" ||
          !("serviceWorker" in navigator) ||
          !("PushManager" in window) ||
          !("Notification" in window)
        ) {
          setState("unsupported");
          return;
        }
        await syncExisting();
      } catch (e) {
        setState("error");
        setMessage(e instanceof Error ? e.message : "initialization failed");
      }
    })();
  }, [syncExisting]);

  const enable = useCallback(async () => {
    setBusy(true);
    setMessage(null);
    try {
      const perm = await Notification.requestPermission();
      if (perm === "denied") {
        setState("denied");
        setMessage("Notifications are blocked for this site. Allow them in your browser settings, then try again.");
        return;
      }
      const reg = await navigator.serviceWorker.register("/sw.js");
      await navigator.serviceWorker.ready;
      const sub = await reg.pushManager.subscribe({
        userVisibleOnly: true,
        applicationServerKey: urlBase64ToUint8Array(VAPID_PUBLIC_KEY) as unknown as BufferSource,
      });
      const res = await fetch("/api/push/subscribe", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ subscription: sub.toJSON() }),
      });
      if (!res.ok) throw new Error(`server rejected subscription (HTTP ${res.status})`);
      setState("subscribed");
      setMessage("You're set. Alerts will appear on this device.");
    } catch (e) {
      setState("error");
      setMessage(e instanceof Error ? e.message : "subscription failed");
    } finally {
      setBusy(false);
    }
  }, []);

  const disable = useCallback(async () => {
    setBusy(true);
    try {
      const reg = await navigator.serviceWorker.ready;
      const sub = await reg.pushManager.getSubscription();
      if (sub) {
        await fetch("/api/push/unsubscribe", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ endpoint: sub.endpoint }),
        });
        await sub.unsubscribe();
      }
      setState("unsubscribed");
      setMessage("Alerts turned off on this device.");
    } catch (e) {
      setMessage(e instanceof Error ? e.message : "unsubscribe failed");
    } finally {
      setBusy(false);
    }
  }, []);

  const sendTest = useCallback(async (): Promise<TestResult | null> => {
    setBusy(true);
    try {
      const res = await fetch("/api/push/test", { method: "POST" });
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const data = (await res.json()) as TestResult;
      setMessage(
        data.sent > 0
          ? `Test alert sent to ${data.sent} device${data.sent === 1 ? "" : "s"}.`
          : "No devices subscribed yet — enable notifications first.",
      );
      return data;
    } catch (e) {
      setMessage(e instanceof Error ? e.message : "test send failed");
      return null;
    } finally {
      setBusy(false);
    }
  }, []);

  return { state, message, busy, enable, disable, sendTest };
}
