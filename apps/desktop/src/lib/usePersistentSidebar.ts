import {
  useEffect,
  useRef,
  useState,
  type PointerEvent as ReactPointerEvent,
} from "react";
import { clampSidebarWidth, defaultSidebarWidth } from "@/lib/appState";

type SplitDragState = {
  startX: number;
  startWidth: number;
  width: number;
  pointerId: number;
  handle: HTMLButtonElement;
};

export function usePersistentSidebar(onPersistWidth: (width: number) => void) {
  const workspaceRef = useRef<HTMLElement | null>(null);
  const splitDragRef = useRef<SplitDragState | null>(null);
  const sidebarWidthRef = useRef<number | null>(null);
  const persistWidthRef = useRef(onPersistWidth);
  const frameRef = useRef<number | null>(null);
  const pendingWidthRef = useRef<number | null>(null);
  const [sidebarWidthPx, setSidebarWidthPx] = useState<number | null>(null);

  useEffect(() => {
    persistWidthRef.current = onPersistWidth;
  }, [onPersistWidth]);

  useEffect(() => {
    sidebarWidthRef.current = sidebarWidthPx;
  }, [sidebarWidthPx]);

  useEffect(() => {
    function handleResize() {
      setSidebarWidthPx((current) => {
        const next = clampSidebarWidth(current ?? defaultSidebarWidth(), workspaceRef.current);
        sidebarWidthRef.current = next;
        applySidebarWidth(workspaceRef.current, next);
        return next;
      });
    }
    window.addEventListener("resize", handleResize);
    return () => window.removeEventListener("resize", handleResize);
  }, []);

  function setSidebarWidth(width: number) {
    const nextWidth = clampSidebarWidth(width, workspaceRef.current);
    sidebarWidthRef.current = nextWidth;
    applySidebarWidth(workspaceRef.current, nextWidth);
    setSidebarWidthPx(nextWidth);
  }

  function handleSplitPointerDown(event: ReactPointerEvent<HTMLButtonElement>) {
    if (event.button !== 0) {
      return;
    }
    event.preventDefault();
    event.currentTarget.setPointerCapture(event.pointerId);
    const startWidth = clampSidebarWidth(
      sidebarWidthRef.current ?? sidebarWidthPx ?? defaultSidebarWidth(),
      workspaceRef.current,
    );
    splitDragRef.current = {
      startX: event.clientX,
      startWidth,
      width: startWidth,
      pointerId: event.pointerId,
      handle: event.currentTarget,
    };
    applySplitPreview(workspaceRef.current, startWidth);
    document.body.classList.add("is-resizing-split");
    window.addEventListener("pointermove", handleSplitPointerMove, { passive: false });
    window.addEventListener("pointerup", handleSplitPointerUp, { once: true });
    window.addEventListener("pointercancel", handleSplitPointerUp, { once: true });
  }

  function handleSplitPointerMove(event: PointerEvent) {
    const drag = splitDragRef.current;
    if (!drag) {
      return;
    }
    event.preventDefault();
    const nextWidth = clampSidebarWidth(
      drag.startWidth + event.clientX - drag.startX,
      workspaceRef.current,
    );
    drag.width = nextWidth;
    sidebarWidthRef.current = nextWidth;
    scheduleSplitPreview(nextWidth);
  }

  function scheduleSplitPreview(width: number) {
    pendingWidthRef.current = width;
    if (frameRef.current !== null) {
      return;
    }
    frameRef.current = requestAnimationFrame(() => {
      frameRef.current = null;
      const nextWidth = pendingWidthRef.current;
      pendingWidthRef.current = null;
      if (typeof nextWidth === "number") {
        applySplitPreview(workspaceRef.current, nextWidth);
      }
    });
  }

  function clearSplitPreview() {
    cancelFrame(frameRef.current);
    frameRef.current = null;
    pendingWidthRef.current = null;
    workspaceRef.current?.style.removeProperty("--split-preview-left");
  }

  function handleSplitPointerUp() {
    window.removeEventListener("pointermove", handleSplitPointerMove);
    window.removeEventListener("pointerup", handleSplitPointerUp);
    window.removeEventListener("pointercancel", handleSplitPointerUp);
    document.body.classList.remove("is-resizing-split");
    const drag = splitDragRef.current;
    const width = pendingWidthRef.current ?? drag?.width ?? sidebarWidthRef.current;
    if (drag?.handle.hasPointerCapture(drag.pointerId)) {
      drag.handle.releasePointerCapture(drag.pointerId);
    }
    clearSplitPreview();
    splitDragRef.current = null;
    if (typeof width === "number") {
      applySidebarWidth(workspaceRef.current, width);
      setSidebarWidthPx(width);
      persistWidthRef.current(width);
    }
  }

  function handleSplitDoubleClick() {
    const width = clampSidebarWidth(defaultSidebarWidth(), workspaceRef.current);
    sidebarWidthRef.current = width;
    applySidebarWidth(workspaceRef.current, width);
    setSidebarWidthPx(width);
    persistWidthRef.current(width);
  }

  return {
    workspaceRef,
    setSidebarWidth,
    handleSplitPointerDown,
    handleSplitDoubleClick,
  };
}

function applySidebarWidth(container: HTMLElement | null, width: number) {
  container?.style.setProperty("--sidebar-width", `${width}px`);
}

function applySplitPreview(container: HTMLElement | null, width: number) {
  container?.style.setProperty("--split-preview-left", `${width}px`);
}

function cancelFrame(frame: number | null) {
  if (frame !== null) {
    cancelAnimationFrame(frame);
  }
}
