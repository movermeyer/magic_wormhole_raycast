import type { Keyboard } from "@raycast/api";

/**
 * Keyboard shortcuts for actions that pages mention, with how the page writes them.
 * Raycast doesn't open links to commands from a page, so the page points to these actions instead.
 */
export const SHORTCUTS = {
  again: { shortcut: { modifiers: ["cmd", "shift"], key: "r" }, label: "⇧⌘R" },
  allTransfers: { shortcut: { modifiers: ["cmd", "shift"], key: "t" }, label: "⇧⌘T" },
  cancel: { shortcut: { modifiers: ["ctrl"], key: "x" }, label: "⌃X" },
  preferences: { shortcut: { modifiers: ["cmd", "shift"], key: "," }, label: "⇧⌘," },
  send: { shortcut: { modifiers: ["cmd"], key: "n" }, label: "⌘N" },
  receive: { shortcut: { modifiers: ["cmd", "shift"], key: "n" }, label: "⇧⌘N" },
} satisfies Record<string, { shortcut: Keyboard.Shortcut; label: string }>;
