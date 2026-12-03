# Magic Wormhole Changelog

## [Initial Version] - {PR_MERGE_DATE}

- **Send Files**: send files or folders, starting with the Finder selection. Shows and copies the code, then the progress.
- **Quick Send Finder Selection**: send the Finder selection and copy the code without opening a window.
- **Receive Files**: receive a file, folder or text message by code, from the form, the clipboard or the command's argument.
- **Wormhole Transfers**: follow, cancel and revisit transfers.
- Click the code, file name or path in a transfer's details to copy it.
- Transfers keep going after Raycast closes, with a notification when they finish.
- Received items never replace existing files.
- QR codes for phone apps, the same ones `wormhole send --qr` draws.
- Transfers give up if the receiver, or for a receive the sender, doesn't connect within 5 minutes (configurable).
- **Cancel All Transfers**: cancel every running transfer at once, as a command or from Wormhole Transfers.
- Pass your own options to `wormhole`, `wormhole send` and `wormhole receive`.
