import { Action, ActionPanel, Detail, Icon, openExtensionPreferences } from "@raycast/api";

const MARKDOWN = `
# Magic Wormhole isn't installed

This extension runs the \`wormhole\` program, which isn't installed on this Mac (or isn't where the extension looks for it).

Install it with [Homebrew](https://brew.sh):

\`\`\`sh
brew install magic-wormhole
\`\`\`

The extension looks in \`/opt/homebrew/bin\`, \`/usr/local/bin\` and \`~/.local/bin\`. If \`wormhole\` is somewhere else, set **wormhole Path** in the extension's preferences.
`;

export function MissingWormhole() {
  return (
    <Detail
      markdown={MARKDOWN}
      actions={
        <ActionPanel>
          <Action.CopyToClipboard title="Copy Install Command" content="brew install magic-wormhole" />
          <Action
            title="Open Extension Preferences"
            icon={Icon.Gear}
            onAction={() => void openExtensionPreferences()}
          />
          <Action.OpenInBrowser
            title="Open Magic Wormhole Documentation"
            url="https://magic-wormhole.readthedocs.io/"
          />
        </ActionPanel>
      }
    />
  );
}
