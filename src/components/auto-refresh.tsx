"use client";

import { useEffect } from "react";
import { useRouter } from "next/navigation";

/** Reloads the server data of the page every few seconds, for as long as it is rendered (e.g. while a mailing goes out). */
export function AutoRefresh({ seconds = 3 }: { seconds?: number }) {
  const router = useRouter();
  useEffect(() => {
    const timer = setInterval(() => router.refresh(), seconds * 1000);
    return () => clearInterval(timer);
  }, [router, seconds]);
  return null;
}
