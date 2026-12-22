"use client";

import { useCallback, useEffect, useRef, type RefObject } from "react";

export function useRestartOnInterruption(
  gameRef: RefObject<HTMLElement | null>,
  restart: () => void,
): () => void {
  const interruptedRef = useRef(false);
  const restartedRef = useRef(false);

  const restartWhenLeaving = useCallback(() => {
    if (restartedRef.current) {
      return;
    }

    interruptedRef.current = true;
    restartedRef.current = true;
    restart();
  }, [restart]);

  const resumeAfterInterruption = useCallback(() => {
    if (!interruptedRef.current) {
      return;
    }

    if (!restartedRef.current) {
      restart();
    }

    interruptedRef.current = false;
    restartedRef.current = false;
  }, [restart]);

  useEffect(() => {
    const markExternalInteraction = (event: Event) => {
      if (!(event.target instanceof Element)) {
        return;
      }

      const game = gameRef.current;
      if (!game || game.contains(event.target)) {
        return;
      }

      if (
        event.target.closest(
          "button, a, input, select, textarea, [contenteditable='true'], [role='button']",
        )
      ) {
        interruptedRef.current = true;
        restartedRef.current = false;
      }
    };

    const handleVisibilityChange = () => {
      if (document.visibilityState === "hidden") {
        restartWhenLeaving();
      }
    };

    document.addEventListener(
      "pointerdown",
      markExternalInteraction,
      true,
    );
    document.addEventListener("focusin", markExternalInteraction, true);
    document.addEventListener("visibilitychange", handleVisibilityChange);
    window.addEventListener("blur", restartWhenLeaving);

    return () => {
      document.removeEventListener(
        "pointerdown",
        markExternalInteraction,
        true,
      );
      document.removeEventListener(
        "focusin",
        markExternalInteraction,
        true,
      );
      document.removeEventListener(
        "visibilitychange",
        handleVisibilityChange,
      );
      window.removeEventListener("blur", restartWhenLeaving);
    };
  }, [gameRef, restartWhenLeaving]);

  return resumeAfterInterruption;
}
