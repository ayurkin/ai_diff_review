import { useEffect, useState } from "react";
import type { ToastState } from "@/lib/appState";

export function useToastState() {
  const [error, setError] = useState("");
  const [toast, setToast] = useState<ToastState>(null);

  useEffect(() => {
    if (!toast) {
      return;
    }
    const timeout = window.setTimeout(() => setToast(null), toast.kind === "error" ? 6000 : 3200);
    return () => window.clearTimeout(timeout);
  }, [toast]);

  useEffect(() => {
    if (error) {
      setToast({ message: error, kind: "error" });
    }
  }, [error]);

  function showToast(message: string, kind: "info" | "error" = "info") {
    if (message) {
      setToast({ message, kind });
    }
  }

  return {
    error,
    setError,
    setToast,
    showToast,
    toast,
  };
}
