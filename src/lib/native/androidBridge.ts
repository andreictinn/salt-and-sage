import { KeepAwake } from "@capacitor-community/keep-awake";
import { App as CapApp } from "@capacitor/app";
import { Capacitor } from "@capacitor/core";
import { LocalNotifications } from "@capacitor/local-notifications";

const TIMER_CHANNEL_ID = "kitchen-timers";

export interface SharedRecipePayload {
  text: string;
  title?: string | undefined;
  url: string | null;
}

declare global {
  interface Window {
    __SALT_SAGE_SHARED__?: { text?: string | undefined; title?: string | undefined } | undefined;
    SaltSageNative?: {
      consumePendingShare?: () => string | null;
      setStatusBarDarkTheme?: (isDarkBackground: boolean) => void;
      saveTextFile?: (fileName: string, content: string) => void;
    };
  }
}

export function syncNativeStatusBarTheme(isDarkBackground: boolean): void {
  if (typeof window !== "undefined") {
    try {
      window.SaltSageNative?.setStatusBarDarkTheme?.(isDarkBackground);
    } catch {
      // Ignore outside native WebView
    }
  }
}

export function subscribeAppResume(onResume: () => void): () => void {
  if (isNativeAndroid()) {
    let removed = false;
    const handlePromise = CapApp.addListener("appStateChange", ({ isActive }) => {
      if (isActive) onResume();
    });
    return () => {
      if (removed) return;
      removed = true;
      void handlePromise.then((h) => h.remove());
    };
  }
  if (typeof document !== "undefined") {
    const onVis = () => {
      if (document.visibilityState === "visible") onResume();
    };
    document.addEventListener("visibilitychange", onVis);
    return () => document.removeEventListener("visibilitychange", onVis);
  }
  return () => {};
}

export function isNativeAndroid(): boolean {
  return Capacitor.isNativePlatform() && Capacitor.getPlatform() === "android";
}

/**
 * Extracts and allowlists the first https:// URL from an Android Share-Sheet text payload.
 * Rejects http://, javascript:, file://, or malformed URLs (OWASP LLM05 / AGENTS.md).
 */
export function extractSharedHttpsUrl(rawText: string): string | null {
  const match = rawText.match(/https:\/\/[^\s<>"'`]+/i);
  if (!match) return null;
  const candidate = match[0].replace(/[),.;!?]+$/, "");
  try {
    const parsed = new URL(candidate);
    return parsed.protocol === "https:" ? parsed.toString() : null;
  } catch {
    return null;
  }
}

/**
 * Saves a text file where the user chooses. Android's WebView ignores download links, so the app
 * uses the system "Save to" screen there and a normal download in browsers.
 */
export function saveTextFile(fileName: string, content: string): Promise<"saved" | "cancelled" | "failed"> {
  const nativeSave = window.SaltSageNative?.saveTextFile;
  if (isNativeAndroid()) {
    if (!nativeSave) return Promise.resolve("failed");
    return new Promise((resolve) => {
      window.addEventListener(
        "saltandsage:filesaved",
        (ev) => {
          const result = (ev as CustomEvent<string>).detail;
          resolve(result === "saved" || result === "cancelled" ? result : "failed");
        },
        { once: true },
      );
      window.SaltSageNative?.saveTextFile?.(fileName, content);
    });
  }
  const url = URL.createObjectURL(new Blob([content], { type: "application/json" }));
  const link = document.createElement("a");
  link.href = url;
  link.download = fileName;
  link.click();
  window.setTimeout(() => URL.revokeObjectURL(url), 10_000);
  return Promise.resolve("saved");
}

let webWakeLock: WakeLockSentinel | null = null;

export async function setNativeKeepAwake(enabled: boolean): Promise<void> {
  if (isNativeAndroid()) {
    try {
      if (enabled) {
        await KeepAwake.keepAwake();
      } else {
        await KeepAwake.allowSleep();
      }
      return;
    } catch {
      // Fall through to web WakeLock fallback
    }
  }

  try {
    if (enabled && "wakeLock" in navigator) {
      const lock = await navigator.wakeLock.request("screen");
      await webWakeLock?.release();
      webWakeLock = lock;
    } else {
      await webWakeLock?.release();
      webWakeLock = null;
    }
  } catch {
    // Browser may reject if tab unfocused
  }
}

/** "blocked": no alert outside the app. "late": Android may delay it. */
export type TimerAlertStatus = "ok" | "blocked" | "late";

export async function getTimerAlertStatus(): Promise<TimerAlertStatus> {
  if (!isNativeAndroid()) return "ok";
  try {
    if ((await LocalNotifications.checkPermissions()).display !== "granted") return "blocked";
    const exact = await LocalNotifications.checkExactNotificationSetting();
    return exact.exact_alarm === "granted" ? "ok" : "late";
  } catch {
    return "late";
  }
}

export async function scheduleTimerAlert(timer: {
  id: number;
  label: string;
  endAt: number | null;
}): Promise<void> {
  if (!isNativeAndroid() || timer.endAt === null) return;
  try {
    if ((await LocalNotifications.checkPermissions()).display !== "granted") {
      const req = await LocalNotifications.requestPermissions();
      if (req.display !== "granted") return;
    }
    await LocalNotifications.createChannel({
      id: TIMER_CHANNEL_ID,
      name: "Kitchen timers",
      description: "Alerts when a cooking timer finishes",
      importance: 5,
      vibration: true,
    });
    // Asking for an exact alarm that isn't allowed would open Android settings in the middle of cooking
    const exact = (await LocalNotifications.checkExactNotificationSetting()).exact_alarm === "granted";
    await LocalNotifications.cancel({ notifications: [{ id: timer.id }] });
    if (timer.endAt <= Date.now()) return;
    await LocalNotifications.schedule({
      notifications: [
        {
          id: timer.id,
          title: `⏰ ${timer.label} is done`,
          body: "Tap to open Salt & Sage",
          channelId: TIMER_CHANNEL_ID,
          foreground: true,
          isExactNotification: exact,
          schedule: { at: new Date(timer.endAt), allowWhileIdle: true },
        },
      ],
    });
  } catch {
    // getTimerAlertStatus tells the cook when alerts can't be relied on
  }
}

export async function cancelTimerAlert(id: number): Promise<void> {
  if (!isNativeAndroid()) return;
  try {
    await LocalNotifications.cancel({ notifications: [{ id }] });
  } catch {
    // Ignore cancellation failure
  }
}

export function subscribeNativeBackButton(onBack: () => boolean): () => void {
  if (!isNativeAndroid()) return () => {};
  let removed = false;
  const handlePromise = CapApp.addListener("backButton", ({ canGoBack }) => {
    const handled = onBack();
    if (!handled && !canGoBack) {
      void CapApp.exitApp();
    }
  });
  return () => {
    if (removed) return;
    removed = true;
    void handlePromise.then((h) => h.remove());
  };
}

export function subscribeShareIntent(onShare: (payload: SharedRecipePayload) => void): () => void {
  const processRaw = (raw: { text?: string | undefined; title?: string | undefined } | undefined) => {
    if (!raw?.text) return;
    onShare({
      text: raw.text,
      title: raw.title,
      url: extractSharedHttpsUrl(raw.text),
    });
  };

  if (typeof window !== "undefined") {
    try {
      const pendingJson = window.SaltSageNative?.consumePendingShare?.();
      if (pendingJson) {
        processRaw(JSON.parse(pendingJson) as { text?: string; title?: string });
      }
    } catch {
      // Ignore malformed native share payload
    }

    if (window.__SALT_SAGE_SHARED__) {
      processRaw(window.__SALT_SAGE_SHARED__);
      window.__SALT_SAGE_SHARED__ = undefined;
    }

    const params = new URLSearchParams(window.location.search);
    if (params.get("share") === "1") {
      const rawUrl = params.get("url") ?? params.get("text") ?? "";
      const rawTitle = params.get("title") ?? undefined;
      if (rawUrl) {
        processRaw({ text: rawUrl, title: rawTitle });
      }
    }

    const listener = (ev: Event) => {
      const detail = (ev as CustomEvent<{ text?: string; title?: string }>).detail;
      processRaw(detail);
    };
    window.addEventListener("saltandsage:share", listener);
    return () => window.removeEventListener("saltandsage:share", listener);
  }
  return () => {};
}
