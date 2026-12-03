/**
 * Helpers for putting text into Raycast's markdown. File names, messages and errors come from the
 * other computer, so they are escaped: otherwise a sender could add links or remote images (which
 * Raycast would fetch) to the page.
 */

/** Escapes text for use inline in markdown. Line breaks become spaces. */
export function escapeMarkdown(text: string): string {
  return text.replace(/\s+/g, " ").replace(/[\\`*_{}[\]()<>#+\-.!|~]/g, "\\$&");
}

/** Wraps text in a fenced code block whose fence can't appear in the text. */
export function codeBlock(text: string): string {
  const longestRun = Math.max(0, ...Array.from(text.matchAll(/`+/g), (match) => match[0].length));
  const fence = "`".repeat(Math.max(3, longestRun + 1));
  return `${fence}\n${text}\n${fence}`;
}

/** Inline code. Used only for text that can't contain a backtick, such as a wormhole code. */
export function inlineCode(text: string): string {
  return text.includes("`") ? escapeMarkdown(text) : `\`${text}\``;
}
