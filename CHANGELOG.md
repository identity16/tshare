# Changelog

## Unreleased

- `/` is a workspace home that groups the library by collection, publisher and file type, with previews of recent work. The grid moves to `/library`, and each artifact opens on its own page at `/library/<name>` instead of a dialog. Older `/?type=…` and `/#item=…` links forward to the new addresses.

- Revisions record an unverified `publisher` (`--author`, `TSHARE_AUTHOR`, MCP `publisher`) and artifacts a `collection` (`--collection`, MCP `collection`) that later revisions keep. Listings return both. Libraries migrate to schema version 3 with both empty.

- `serve --allow-media` lets a dedicated instance share camera/microphone prototypes: it serves content without the opaque sandbox and grants `camera`/`microphone` to its own origin. It refuses to run with `--ui` or `--feedback`; servers without the flag are unchanged.

- Published/listed links include `?view=1` for a compact shared reader when UI is enabled, with format-specific tools, copy, original and download actions. Existing raw links and UI-off serving remain compatible; video moment links and displayed HTML assets retain their reviewed revision.

- Artifacts open in read mode, with optional Review beside the document or in a mobile bottom sheet. File tools and versions live in header menus; replies and resolutions expand on demand, and in-memory drafts stay attached to the reviewed revision.

- Publishing HTML warns about scripts, styles, fonts and media loaded from another origin, which the viewer's CSP blocks. The CLI prints the warning to stderr and the MCP `artifact_publish` result includes `warnings`.

## 0.1.0

Initial single-owner self-hosted release: named snapshots, CLI management, HTTP content serving, optional authenticated web library, and private-network deployment documentation. Cloud is planned and not available.
