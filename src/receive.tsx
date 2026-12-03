import { Action, ActionPanel, Clipboard, Detail, Form, Icon, useNavigation } from "@raycast/api";
import type { LaunchProps } from "@raycast/api";
import { useEffect, useRef, useState } from "react";
import { MissingWormhole } from "./components/MissingWormhole.tsx";
import { TransferDetail } from "./components/TransferDetail.tsx";
import { extractCode, isValidCode } from "./lib/core/codes.ts";
import { downloadDirectory, startReceive, wormholeInstalled } from "./lib/raycast.ts";
import { showStartFailure } from "./lib/errors.ts";

/** Takes a code as typed or pasted, including `wormhole receive <code>`. */
function normalizeCode(input: string): string {
  return extractCode(input) ?? input.trim();
}

function start(code: string, directory: string): string | undefined {
  try {
    return startReceive(code, directory).id;
  } catch (error) {
    void showStartFailure("Couldn't start receiving", error);
    return undefined;
  }
}

function ReceiveForm({ initialCode }: { initialCode: string }) {
  const { push } = useNavigation();
  const [code, setCode] = useState(initialCode);
  const [codeError, setCodeError] = useState<string>();
  const [directory, setDirectory] = useState([downloadDirectory()]);
  // A code on the clipboard is offered as the placeholder, not filled in: typing replaces it, and
  // receiving with the field left empty uses it.
  const [clipboardCode, setClipboardCode] = useState<string>();

  useEffect(() => {
    if (initialCode) return;
    Clipboard.readText()
      .then((text) => {
        setClipboardCode(text === undefined ? undefined : extractCode(text));
      })
      .catch(() => undefined);
  }, [initialCode]);

  function receive() {
    const typed = normalizeCode(code);
    const normalized = typed === "" ? (clipboardCode ?? "") : typed;
    if (!isValidCode(normalized)) {
      setCodeError("A code looks like 7-crossover-clockwork");
      return;
    }
    const id = start(normalized, directory[0] ?? downloadDirectory());
    if (id) push(<TransferDetail id={id} />);
  }

  return (
    <Form
      actions={
        <ActionPanel>
          <Action.SubmitForm title="Receive" icon={Icon.Download} onSubmit={receive} />
        </ActionPanel>
      }
    >
      <Form.TextField
        id="code"
        title="Code"
        placeholder={clipboardCode ? `${clipboardCode} (from clipboard)` : "7-crossover-clockwork"}
        value={code}
        error={codeError}
        onChange={(value) => {
          setCode(value);
          setCodeError(undefined);
        }}
        autoFocus
      />
      <Form.FilePicker
        id="directory"
        title="Save To"
        value={directory}
        onChange={setDirectory}
        canChooseDirectories
        canChooseFiles={false}
        allowMultipleSelection={false}
      />
      <Form.Description text="Enter the code from the sender, or press ↵ to use the one from the clipboard if it's shown. If something with the same name is already there, the new one gets a number added to its name." />
    </Form>
  );
}

export default function Command(props: LaunchProps<{ arguments: Arguments.Receive }>) {
  const [installed] = useState(wormholeInstalled);
  const argument = normalizeCode(props.arguments.code);
  const startNow = installed && isValidCode(argument);
  const [id, setId] = useState<string>();
  const [startFailed, setStartFailed] = useState(false);
  const started = useRef(false);

  // A valid code given as the command's argument starts receiving straight away.
  useEffect(() => {
    if (!startNow || started.current) return;
    started.current = true;
    const newId = start(argument, downloadDirectory());
    if (newId) setId(newId);
    else setStartFailed(true);
  }, [startNow, argument]);

  if (!installed) return <MissingWormhole />;
  if (id) return <TransferDetail id={id} />;
  if (startNow && !startFailed) return <Detail isLoading markdown="" />;
  return <ReceiveForm initialCode={argument} />;
}
