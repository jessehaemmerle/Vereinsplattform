"use client";

import { useEffect, useState } from "react";
import { Bell, BellOff, Smartphone } from "lucide-react";
import { Button } from "@/components/ui/button";
import { deletePushSubscription, pushPublicKey, savePushSubscription, sendTestPush } from "@/app/(app)/push-actions";

type State = "loading" | "unsupported" | "ios-install" | "denied" | "off" | "on";

function keyBytes(base64: string) {
  const padded = (base64 + "=".repeat((4 - (base64.length % 4)) % 4)).replace(/-/g, "+").replace(/_/g, "/");
  return Uint8Array.from(atob(padded), (c) => c.charCodeAt(0));
}

const isIos = () => /iphone|ipad|ipod/i.test(navigator.userAgent) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
const standalone = () => matchMedia("(display-mode: standalone)").matches || (navigator as { standalone?: boolean }).standalone === true;

type InstallEvent = Event & { prompt: () => Promise<void> };

/** Push notifications on this device, plus the hint how to install the club app. */
export function PushToggle() {
  const [state, setState] = useState<State>("loading");
  const [message, setMessage] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [install, setInstall] = useState<InstallEvent | null>(null);

  useEffect(() => {
    const onPrompt = (e: Event) => {
      e.preventDefault();
      setInstall(e as InstallEvent);
    };
    window.addEventListener("beforeinstallprompt", onPrompt);
    (async () => {
      if (!("serviceWorker" in navigator) || !("PushManager" in window) || !("Notification" in window)) {
        // iPhones only offer push to apps added to the home screen
        setState(isIos() && !standalone() ? "ios-install" : "unsupported");
        return;
      }
      if (Notification.permission === "denied") return setState("denied");
      // some browsers (and headless ones) never answer: then push is not usable here, rather than "checking" forever
      const timeout = new Promise<never>((_, reject) => setTimeout(() => reject(new Error("timeout")), 5000));
      const check = (async () => {
        const reg = await navigator.serviceWorker.register("/sw.js", { scope: "/", updateViaCache: "none" });
        return reg.pushManager.getSubscription();
      })();
      const sub = await Promise.race([check, timeout]);
      // The browser's subscription may belong to someone who used this device before, or the server may have
      // dropped it: storing it again binds it to the person signed in now, so "on" really means on.
      if (sub) {
        const saved = await savePushSubscription(sub.toJSON(), navigator.userAgent).catch(() => ({ error: "x" }));
        if ("error" in saved) return setState("off");
      }
      setState(sub ? "on" : "off");
    })().catch(() => setState("unsupported"));
    return () => window.removeEventListener("beforeinstallprompt", onPrompt);
  }, []);

  async function enable() {
    setBusy(true);
    setMessage(null);
    try {
      const permission = await Notification.requestPermission();
      if (permission !== "granted") {
        setState(permission === "denied" ? "denied" : "off");
        return;
      }
      const reg = await navigator.serviceWorker.ready;
      const sub = await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: keyBytes(await pushPublicKey()) });
      const result = await savePushSubscription(sub.toJSON(), navigator.userAgent);
      if ("error" in result) {
        await sub.unsubscribe();
        setMessage(result.error ?? null);
        return;
      }
      setState("on");
      setMessage("Benachrichtigungen sind auf diesem Gerät eingeschaltet.");
    } catch {
      setMessage("Das hat nicht geklappt. Erlaube Mitteilungen für diese Seite in den Browser-Einstellungen.");
    } finally {
      setBusy(false);
    }
  }

  async function disable() {
    setBusy(true);
    try {
      const sub = await (await navigator.serviceWorker.ready).pushManager.getSubscription();
      if (sub) {
        await deletePushSubscription(sub.endpoint);
        await sub.unsubscribe();
      }
      setState("off");
      setMessage("Benachrichtigungen sind auf diesem Gerät ausgeschaltet.");
    } finally {
      setBusy(false);
    }
  }

  async function test() {
    setBusy(true);
    const result = await sendTestPush();
    setMessage("error" in result ? (result.error ?? null) : "Test gesendet. Die Mitteilung sollte gleich erscheinen.");
    setBusy(false);
  }

  return (
    <div className="space-y-3 text-sm" data-testid="push-toggle">
      <p className="text-muted">Neue Termine, Rundschreiben und Erinnerungen an deine Dienste direkt aufs Handy. Gilt nur für dieses Gerät.</p>
      {state === "loading" && <p className="text-muted">Wird geprüft …</p>}
      {state === "unsupported" && <p className="text-muted">Dieser Browser unterstützt keine Benachrichtigungen.</p>}
      {state === "ios-install" && (
        <p>
          Auf dem iPhone gibt es Benachrichtigungen nur für Apps am Home-Bildschirm: Tippe in Safari auf <strong>Teilen</strong> und dann auf{" "}
          <strong>Zum Home-Bildschirm</strong>. Öffne danach die App und schalte hier die Benachrichtigungen ein.
        </p>
      )}
      {state === "denied" && <p>Mitteilungen sind für diese Seite blockiert. Du kannst sie in den Einstellungen des Browsers wieder erlauben.</p>}
      {state === "off" && (
        <Button type="button" onClick={enable} disabled={busy}>
          <Bell className="size-4" /> Benachrichtigungen einschalten
        </Button>
      )}
      {state === "on" && (
        <div className="flex flex-wrap gap-2">
          <Button type="button" variant="secondary" onClick={test} disabled={busy}>
            Test senden
          </Button>
          <Button type="button" variant="ghost" onClick={disable} disabled={busy}>
            <BellOff className="size-4" /> Ausschalten
          </Button>
        </div>
      )}
      {install && (
        <Button
          type="button"
          variant="secondary"
          onClick={async () => {
            await install.prompt();
            setInstall(null);
          }}
        >
          <Smartphone className="size-4" /> Als App installieren
        </Button>
      )}
      {message && (
        <p role="status" className="text-loden">
          {message}
        </p>
      )}
    </div>
  );
}
