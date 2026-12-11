"use client";

import { useEffect } from "react";

type KeyboardShortcutsProps = {
  onSearch?: () => void;
  onAdd?: () => void;
};

export function useKeyboardShortcuts({ onSearch, onAdd }: KeyboardShortcutsProps) {
  useEffect(() => {
    function handleKeyDown(event: KeyboardEvent) {
      // Ctrl+K fonctionne partout, même depuis un champ de saisie
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "k") {
        event.preventDefault();
        onSearch?.();
        return;
      }

      const target = event.target as HTMLElement | null;
      const isInput =
        target?.tagName === "INPUT" ||
        target?.tagName === "TEXTAREA" ||
        target?.tagName === "SELECT" ||
        Boolean(target?.isContentEditable);
      if (isInput) return;

      // « N » seul (pas Ctrl+N, Alt+N…), et pas pendant une fenêtre ouverte
      const dialogOpen = Boolean(document.querySelector('[role="dialog"]'));
      if (
        event.key.toLowerCase() === "n" &&
        !event.ctrlKey &&
        !event.metaKey &&
        !event.altKey &&
        !dialogOpen
      ) {
        event.preventDefault();
        onAdd?.();
      }
    }

    window.addEventListener("keydown", handleKeyDown);
    return () => window.removeEventListener("keydown", handleKeyDown);
  }, [onSearch, onAdd]);
}
