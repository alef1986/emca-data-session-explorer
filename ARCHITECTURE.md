# System Architecture

EMCA Data Session Explorer is built on a **local-first, buildless native ES-module architecture**, prioritising data sovereignty, real-time P2P collaboration, and zero-build deployment.

## Core Technologies
* **UI Framework:** Vue 3 (Composition API) loaded via ESM.
* **Media Rendering:** WaveSurfer.js (v7) with Regions and Spectrogram plugins (Web Audio API), supporting native `<video>` binding and pitch-preserved playback rate control (`0.5x` – `2x`).
* **Rich Text Engine:** Tiptap & ProseMirror (via ESM) with custom marks (`TimecodeMark`, `CommentMark`, `TextColorMark`) and native `DecorationSet` plugins (`ActiveSegmentHighlight`, `CommentHighlightDecorator`) plus `ReadOnlyTextLock`.
* **Collaboration Engine:** Yjs (CRDT) and `y-webrtc` with IndexedDB persistence (`y-indexeddb`).
* **Document Generation:** `docx` ESM library for client-side MS Word (`.docx`) export with marginal comments and EMCA line numbering.
* **Styling:** Tailwind CSS (via CDN) and custom `style.css`.

## Module Structure
The codebase is organised into a thin Vue 3 coordinator (`app.js`) delegating domain logic to native ES modules under `js/`:
* `js/utils.js` — `APP_VERSION`, deterministic collision-free author colour allocator (`buildAuthorColorMap`), comment CRUD helpers, and encoding utilities.
* `js/parsers.js` — VTT/SRT/Whisper JSON parsers, HTML entity decoding, sentence-boundary paragraph formatting, and speaker anonymisation.
* `js/editor.js` — Tiptap marks, `ReadOnlyTextLock`, `ActiveSegmentHighlight` (`DecorationSet`), `CommentHighlightDecorator` (`DecorationSet` for per-author colours, persistent active highlight, and author/discussion filtering), and editor factory.
* `js/player.js` — WaveSurfer initialisation, Spectrogram/Regions wiring, pointer/wheel pan-and-zoom interaction, and Picture-in-Picture controls.
* `js/network.js` — WebRTC provider setup, signaling health checks, STUN/TURN ICE server builder with automatic `/ice-config` discovery, and IndexedDB session persistence.
* `js/merger.js` — Offline Multi-JSON Merger, live P2P proposal workflow, 4-tier anchor resolution (`findAnchorInDoc`: exact timecoded -> exact context -> timecode-overlap + bigram Dice fuzzy match -> global fuzzy match), and additive mark transplantation.
* `js/exporter.js` — Session JSON v2.0 and MS Word (`.docx`) exporters.

## Network Topology & P2P Synchronisation
The application uses a **Full Mesh WebRTC Topology**.
* **Data Flow:** Shared state (`emca-transcript` XmlFragment, `emca-comments`, `emca-meta`, `emca-proposals`) is managed in a `Y.Doc` and synchronised directly between peers over DTLS/SCTP data channels (with optional AES-GCM room password encryption).
* **Media Isolation:** Audio and video files are never transmitted over the network; each participant loads the media file locally.
* **Signaling & STUN/TURN:** The signaling server acts strictly as a WebRTC handshake broker and never touches transcript or media data. For production deployments behind strict NATs or VPNs, custom signaling servers protected by reverse-proxy `Origin` validation (e.g., Caddy) can expose an `/ice-config` endpoint issuing short-lived HMAC TURN credentials (Coturn) automatically consumed by `js/network.js`.

## Offline Merging & Cross-Baseline Transplant
1. **Autosave:** All session state is continuously persisted to IndexedDB (`y-indexeddb`).
2. **Same-Baseline & Cross-Baseline Merging:** When combining multiple v2.0 `.json` files (or reviewing a guest's P2P proposal), files sharing a `transcriptId` support paragraph-level text diffs alongside additive formatting/comment transplants; files with mismatched `transcriptId`s avoid destructive CRDT duplication by projecting comments and formatting marks onto the target document via timecode and fuzzy text-context anchors.
