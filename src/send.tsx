import { Action, ActionPanel, Form, getSelectedFinderItems, Icon, useNavigation } from "@raycast/api";
import { useEffect, useState } from "react";
import { MissingWormhole } from "./components/MissingWormhole.tsx";
import { TransferDetail } from "./components/TransferDetail.tsx";
import { TransferList } from "./components/TransferList.tsx";
import { startSend, wormholeInstalled } from "./lib/raycast.ts";
import { showStartFailure } from "./lib/errors.ts";

function SendForm({ initialItems }: { initialItems: string[] }) {
  const { push } = useNavigation();
  const [items, setItems] = useState(initialItems);
  const [itemsError, setItemsError] = useState<string>();

  function send() {
    if (items.length === 0) {
      setItemsError("Choose at least one file or folder");
      return;
    }
    // wormhole sends one item at a time, so each gets its own transfer and code.
    const ids: string[] = [];
    for (const item of items) {
      try {
        ids.push(startSend(item).id);
      } catch (error) {
        void showStartFailure("Couldn't start sending", error);
      }
    }
    const [first] = ids;
    if (ids.length === 1 && first) push(<TransferDetail id={first} />);
    else if (ids.length > 1) push(<TransferList ids={ids} />);
  }

  return (
    <Form
      actions={
        <ActionPanel>
          <Action.SubmitForm title="Send" icon={Icon.Upload} onSubmit={send} />
        </ActionPanel>
      }
    >
      <Form.FilePicker
        id="items"
        title="Files or Folders"
        value={items}
        onChange={(value) => {
          setItems(value);
          setItemsError(undefined);
        }}
        error={itemsError}
        allowMultipleSelection
        canChooseDirectories
        canChooseFiles
      />
      <Form.Description text="Each file or folder gets its own code. Give the code to the receiver: they run `wormhole receive` with it, or use Receive Files in Raycast." />
    </Form>
  );
}

export default function Command() {
  const [installed] = useState(wormholeInstalled);
  const [finderItems, setFinderItems] = useState<string[]>();

  useEffect(() => {
    getSelectedFinderItems()
      .then((selected) => {
        setFinderItems(selected.map((item) => item.path));
      })
      .catch(() => {
        // Finder isn't the frontmost app, or nothing is selected.
        setFinderItems([]);
      });
  }, []);

  if (!installed) return <MissingWormhole />;
  if (!finderItems) return <Form isLoading />;
  return <SendForm initialItems={finderItems} />;
}
