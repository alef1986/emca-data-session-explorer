# EMCA Data Session Explorer

**Idea and Architecture by:** Alexander Efremov (alexander@efremov-systems.com)

A buildless, client-side web application designed specifically for Ethnomethodology and Conversation Analysis (EMCA) data sessions. Researchers can analyse audio/video recordings and transcripts locally or collaboratively via P2P WebRTC without uploading sensitive research data to any external servers, ensuring strict privacy compliance (GDPR/DSGVO).

## Live Demo
Run the application directly in your browser without installation:
**[https://alef1986.github.io/emca-data-session-explorer/](https://alef1986.github.io/emca-data-session-explorer/)**

## Acknowledgements
This tool was conceptualised and developed as part of the human interface architecture research project at **[Efremov Systems](https://efremov-systems.com/societal/)**.

## Features
* **Multi-modal Analysis:** Synchronised playback of audio or video files alongside interactive audio spectrograms, loop regions, playback speed control (`0.5x` – `2x` with pitch preservation), native Picture-in-Picture (PiP), and video pan/zoom.
* **P2P Collaboration:** Real-time synchronisation of the continuous transcript, text formatting, and nested analytical comment threads via WebRTC (`Yjs` CRDTs) with optional AES-GCM room password encryption and automated TURN `/ice-config` discovery.
* **Per-Author Colours, Multi-Column Minimap & Discussions Filter:** Collision-free deterministic colours for each researcher (with manual customisation persisted in the session), a multi-lane minimap alongside the transcript scrollbar so overlapping comments from different authors remain visible, persistent active-comment highlighting, and filtering by author or active discussions (threads with replies).
* **Read-Only Text Lock:** Protects transcript wording and timecode alignment from accidental edits during annotation, with an explicit lock toggle when text editing is required.
* **Privacy-First & Autosave:** Media files and transcript data never leave your local machine or your P2P mesh network. All edits are automatically persisted to IndexedDB.
* **Universal Format Support:** Natively imports and flattens `.vtt` (including MS Teams formats with `<v Speaker>` tags and overlaps), `.srt`, and Whisper `.json` (including word-level timestamps).
* **Offline Multi-JSON Merger & Cross-Baseline Transplant:** Combine multiple offline v2.0 `.json` files into a consolidated baseline with granular filtering (category, text vs. formatting, author, status), sorting, scoped bulk actions, click-to-preview scrolling, and additive formatting merges. Even when researchers started from different baselines (`transcriptId` mismatch) or edited transcript words, timecode- and context-anchored fuzzy matching projects comments and formatting onto the target transcript.
* **Professional Export:** Export annotated sessions to v2.0 `.json` (preserving full CRDT state and custom author colours) or native MS Word (`.docx`) documents with EMCA line numbers and marginal comments.
* **Speaker Anonymisation:** Optional automatic masking of speaker names (e.g., "Speaker 1") during import to protect informant confidentiality.

## Getting Started

The application is buildless and runs directly in the browser using native ES modules.

1. **Solo Work (Local)**
   * Load the Media File (Audio or Video) and Transcript File (`.json`, `.vtt`, or `.srt`). No internet connection or signaling server is required; work is continuously autosaved locally.
2. **Host a Session (Host)**
   * Enter your Name, Room ID, and optional Encryption Password.
   * Select a Signaling Server (custom self-hosted server recommended for production; TURN credentials are automatically fetched from `/ice-config` if available).
   * Load the Media File and Transcript File, then share the Room ID and Password with peers.
3. **Join a Session (Guest)**
   * Enter your Name, shared Room ID, Password, and Signaling Server URL.
   * Load the **Media File only** (the transcript and annotations sync automatically from the Host).
   * Optionally propose offline `.json` edits to the Host for live preview and merging (including cross-baseline proposals).
4. **Offline JSON Merger (Create Baseline)**
   * Drop 2 or more v2.0 `.json` session files, set File #1 as the baseline, review changes by category/type/author, preview edits in place, and export a consolidated `_merged_baseline.json`.

## Transcript Formats
* **MS Teams VTT:** Extracts `<v Speaker>` tags and normalises cues into sentence-bounded paragraphs with timecode marks.
* **SRT:** Standard subtitle files with `[Speaker]:` or `Speaker:` prefix detection.
* **Whisper JSON:** Supports OpenAI Whisper and HuggingFace JSON outputs, preserving word-level timestamps for click-to-seek and active segment highlighting.
* **Session JSON (v2.0):** Native export format containing the encoded Yjs CRDT state (`_yjs_state`), comment threads, `transcriptId`, and session metadata.

## Releases & Changelog
See [CHANGELOG.md](./CHANGELOG.md) and [GitHub Releases](https://github.com/alef1986/emca-data-session-explorer/releases) for version history.
