import { KeepAwake } from "@capacitor-community/keep-awake";
import { App as CapApp } from "@capacitor/app";
import { Capacitor } from "@capacitor/core";
import { LocalNotifications } from "@capacitor/local-notifications";

const KITCHEN_TIMER_NOTIFICATION_ID = 4201;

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

  if (enabled && "wakeLock" in navigator) {
    try {
      await navigator.wakeLock.request("screen");
    } catch {
      // Browser may reject if tab unfocused
    }
  }
}

export async function scheduleKitchenTimerNotification(
  seconds: number,
  recipeTitle: string,
): Promise<boolean> {
  if (!isNativeAndroid() || seconds <= 0) return false;
  try {
    const perm = await LocalNotifications.checkPermissions();
    if (perm.display !== "granted") {
      const req = await LocalNotifications.requestPermissions();
      if (req.display !== "granted") return false;
    }
    await LocalNotifications.cancel({
      notifications: [{ id: KITCHEN_TIMER_NOTIFICATION_ID }],
    });
    await LocalNotifications.schedule({
      notifications: [
        {
          id: KITCHEN_TIMER_NOTIFICATION_ID,
          title: "⏰ Salt & Sage Kitchen Timer",
          body: `Timer finished for ${recipeTitle}!`,
          schedule: { at: new Date(Date.now() + seconds * 1000) },
        },
      ],
    });
    return true;
  } catch {
    return false;
  }
}

export async function cancelKitchenTimerNotification(): Promise<void> {
  if (!isNativeAndroid()) return;
  try {
    await LocalNotifications.cancel({
      notifications: [{ id: KITCHEN_TIMER_NOTIFICATION_ID }],
    });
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
