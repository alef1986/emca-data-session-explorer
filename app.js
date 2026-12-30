import { createApp, ref, computed, watch, nextTick, onUnmounted } from 'https://unpkg.com/vue@3/dist/vue.esm-browser.prod.js';
import { dictionary, colorSwatches } from './i18n.js';
import {
    APP_VERSION, AUTHOR_COLOR_PALETTE, normalizeAuthorKey, buildAuthorColorMap, resolveAuthorColor, debounce,
    copyToClipboard, formatTime, formatCommentTime,
    createCommentAtSelection, deleteCommentMarkAndData, saveCommentText,
    addCommentReply, deleteCommentReply, mergeCommentsData, mergeCommentsIntoThread
} from './js/utils.js';
import {
    parseTranscriptContent, loadTranscriptIntoEditor
} from './js/parsers.js';
import { createEditor, setEditorActiveSegmentTime, updateEditorCommentDecorations, getCommentPositionsMap } from './js/editor.js';
import { exportJson as exportJsonFile, exportWord as exportWordFile } from './js/exporter.js';
import {
    PUBLIC_SIGNALING_SERVERS, getPeersList, startSessionWorkflow, setupSessionMaps
} from './js/network.js';
import {
    createSpectrogramPlugin,
    computeFrequencyLabels, getWaveScrollContainer, togglePiP as playerTogglePiP,
    createPlayer, createWaveInteraction
} from './js/player.js';
import {
    parseMergeFileInput, initMergeEditorWorkflow, rebuildMergePreview,
    filterMergeChanges, summarizeMergeChanges, getMergeAuthorsSummary, getAnchoredCommentIds, createMergePreviewEditor,
    saveMergedBaseline as runSaveMergedBaseline, parseProposalFile,
    sendProposalChunked, getProposalTransferStatus, clearActiveProposal,
    previewProposalWorkflow, rejectProposalWorkflow
} from './js/merger.js';

createApp({
    setup() {
        const locale = ref('ru');
        const t = computed(() => (key, params) => {
            let text = dictionary[locale.value]?.[key] || dictionary.ru?.[key] || key;
            if (params && typeof params === 'object') {
                Object.entries(params).forEach(([k, v]) => { text = text.replace(new RegExp(`{${k}}`, 'g'), v); });
            }
            return text;
        });
        const toggleLocale = () => { locale.value = locale.value === 'ru' ? 'en' : 'ru'; };

        const sessionMode = ref(null);
        const isSessionStarted = ref(false);
        const isConnectingP2P = ref(false);
        const connectionState = ref('disconnected');
        const syncError = ref(false);
        const connectionErrorMsg = ref('');
        const highlightErrors = ref(false);

        const audioUrl = ref('');
        const audioFileName = ref('');
        const jsonFileName = ref('');

        const defaultName = 'User ' + Math.floor(Math.random() * 1000);
        const userName = ref(localStorage.getItem('emca_username') || defaultName);
        watch(userName, (val) => localStorage.setItem('emca_username', val));

        const roomName = ref('');
        const roomPassword = ref('');
        const showRoomPassword = ref(false);
        const isRoomCopied = ref(false);

        const copyRoomDetails = async () => {
            try {
                const pass = roomPassword.value ? roomPassword.value.trim() : '';
                const text = pass 
                    ? `${t.value('room_label')}: ${roomName.value}\n${t.value('password_label')}: ${pass}`
                    : `${t.value('room_label')}: ${roomName.value}`;
                await copyToClipboard(text);
                isRoomCopied.value = true;
                setTimeout(() => { isRoomCopied.value = false; }, 2000);
            } catch (err) {
                console.error('Failed to copy room details:', err);
            }
        };

        const serverPreset = ref('public');
        const customServerUrl = ref('wss://');

        const isTextEditingEnabled = ref(false);
        const isBoldActive = ref(false);
        const isUnderlineActive = ref(false);
        let isInternalFormatting = false;

        const showAdvancedNetwork = ref(false);
        const useTurnServer = ref(false);
        const turnPreset = ref('openrelay');
        const customTurnUrl = ref('');
        const customTurnUsername = ref('');
        const customTurnCredential = ref('');

        const activeSignalingServers = computed(() => {
            if (serverPreset.value === 'public') return PUBLIC_SIGNALING_SERVERS;
            const custom = customServerUrl.value.split(',').map(s => s.trim()).filter(Boolean);
            return custom.length > 0 ? custom : ['wss://signaling.yjs.dev'];
        });

        const mergeFiles = ref([]);
        const isMergeDragging = ref(false);
        const isMergeModeActive = ref(false);
        const mergeChanges = ref([]);
        const mergeFilter = ref('all');
        const mergeSubTypeFilter = ref('all');
        const mergeAuthorFilter = ref('all');
        const mergeStatusFilter = ref('all');
        const mergeSortBy = ref('document');
        const mergeSearchQuery = ref('');

        watch(mergeFilter, (newTab) => {
            if (newTab !== 'all' && newTab !== 'transcript') {
                mergeSubTypeFilter.value = 'all';
            }
        });
        const mergePreviewRef = ref(null);
        const activeMergeChangeId = ref(null);
        const mergeAnchoredStats = ref({ anchored: 0, expected: 0, baselineAnchored: 0, lostBaseline: 0, unanchored: 0 });
        let mergeBaselineAnchoredIds = new Set();
        let mergeEditorInstance = null;
        let mergeBaselineYDoc = null;
        let mergeBaseParagraphs = null;

        const isDraggingAudio = ref(false);
        const isDraggingJson = ref(false);
        const localJsonBuffer = ref(null);
        const isTextSelected = ref(false);
        const showHighlightPicker = ref(false);
        const highlightColors = [
            { name: 'red', hex: '#dc2626' }, { name: 'green', hex: '#16a34a' },
            { name: 'blue', hex: '#2563eb' }, { name: 'purple', hex: '#9333ea' },
            { name: 'pink', hex: '#db2777' }, { name: 'orange', hex: '#ea580c' },
            { name: 'teal', hex: '#0d9488' }
        ];

        const appVersion = APP_VERSION;
        const activeCommentId = ref(null);
        const commentAuthorFilter = ref('all');
        const commentSortMode = ref(localStorage.getItem('emca_comment_sort') || 'document');
        watch(commentSortMode, (val) => localStorage.setItem('emca_comment_sort', val));
        const toggleCommentSortMode = () => {
            commentSortMode.value = commentSortMode.value === 'document' ? 'time' : 'document';
        };
        const commentPositions = ref({});
        const isEditorDocReady = ref(false);
        let lastCommentPositionsKey = '';

        const getCommentLineLabel = (commentId) => {
            const pos = commentPositions.value?.[commentId];
            if (!pos || pos.startLine == null) return '';
            if (pos.endLine != null && pos.endLine !== pos.startLine) {
                return `¶ ${pos.startLine}–${pos.endLine}`;
            }
            return `¶ ${pos.startLine}`;
        };

        const isCommentUnanchored = (commentId) => {
            if (!isEditorDocReady.value) return false;
            return !commentPositions.value?.[commentId];
        };
        const mergingSourceCommentId = ref(null);
        const editingCommentId = ref(null);
        const editingCommentText = ref('');
        const replyInputText = ref({});
        const commentsList = ref([]);
        const transcriptScrollRef = ref(null);
        const minimapMarkers = ref([]);
        let editorResizeObserver = null;

        const authorColorPalette = AUTHOR_COLOR_PALETTE;
        const customAuthorColors = ref({});
        const colorPickerAuthor = ref(null);

        const authorColorMap = computed(() => {
            const names = [];
            if (userName.value && userName.value.trim()) names.push(userName.value.trim());
            for (const p of peersList.value) {
                if (p?.name) names.push(p.name);
            }
            for (const c of commentsList.value) {
                const author = (c?.author || 'Anonymous').trim() || 'Anonymous';
                names.push(author);
            }
            return buildAuthorColorMap(names, customAuthorColors.value);
        });

        const getResolvedAuthorColor = (authorName) => {
            return resolveAuthorColor(authorName, authorColorMap.value);
        };

        const hasCustomAuthorColor = (authorName) => {
            const key = normalizeAuthorKey(authorName);
            return Boolean(customAuthorColors.value && customAuthorColors.value[key]);
        };

        const toggleAuthorColorPicker = (authorName) => {
            colorPickerAuthor.value = (colorPickerAuthor.value === authorName) ? null : authorName;
        };

        const setAuthorColorOverride = (authorName, hex) => {
            const key = normalizeAuthorKey(authorName);
            const next = { ...(customAuthorColors.value || {}), [key]: hex };
            customAuthorColors.value = next;
            if (yMeta) {
                yMeta.set('authorColors', next);
            }
            colorPickerAuthor.value = null;
        };

        const resetAuthorColorOverride = (authorName) => {
            const key = normalizeAuthorKey(authorName);
            const next = { ...(customAuthorColors.value || {}) };
            delete next[key];
            customAuthorColors.value = next;
            if (yMeta) {
                yMeta.set('authorColors', next);
            }
            colorPickerAuthor.value = null;
        };

        const commentAuthorsList = computed(() => {
            const counts = new Map();
            for (const c of commentsList.value) {
                const author = (c?.author || 'Anonymous').trim() || 'Anonymous';
                counts.set(author, (counts.get(author) || 0) + 1);
            }
            return Array.from(counts.entries())
                .map(([name, count]) => ({
                    name,
                    count,
                    color: getResolvedAuthorColor(name)
                }))
                .sort((a, b) => b.count - a.count || a.name.localeCompare(b.name));
        });

        const discussionCommentsCount = computed(() => {
            return commentsList.value.filter(c => Array.isArray(c?.replies) && c.replies.length > 0).length;
        });

        const mergingSourceComment = computed(() => {
            if (!mergingSourceCommentId.value) return null;
            return commentsList.value.find(c => c.id === mergingSourceCommentId.value) || null;
        });

        const filteredCommentsList = computed(() => {
            let list = commentsList.value;
            if (commentAuthorFilter.value === '__discussions__') {
                list = list.filter(c => Array.isArray(c?.replies) && c.replies.length > 0);
            } else if (commentAuthorFilter.value !== 'all') {
                list = list.filter(c => ((c?.author || 'Anonymous').trim() || 'Anonymous') === commentAuthorFilter.value);
            }

            const sorted = [...list];
            if (commentSortMode.value === 'document') {
                const posMap = commentPositions.value || {};
                sorted.sort((a, b) => {
                    const pA = posMap[a.id];
                    const pB = posMap[b.id];
                    if (pA && !pB) return -1;
                    if (!pA && pB) return 1;
                    if (pA && pB) {
                        if (pA.from !== pB.from) return pA.from - pB.from;
                        if (pA.to !== pB.to) return pA.to - pB.to;
                    }
                    return new Date(a.createdAt || 0) - new Date(b.createdAt || 0);
                });
            } else {
                sorted.sort((a, b) => new Date(a.createdAt || 0) - new Date(b.createdAt || 0));
            }
            return sorted;
        });

        const minimapLanes = computed(() => {
            if (!minimapMarkers.value || minimapMarkers.value.length === 0) return [];
            const laneMap = new Map();
            for (const authorObj of commentAuthorsList.value) {
                laneMap.set(authorObj.name, {
                    author: authorObj.name,
                    color: authorObj.color.hex,
                    markers: []
                });
            }
            for (const m of minimapMarkers.value) {
                if (!laneMap.has(m.author)) {
                    laneMap.set(m.author, {
                        author: m.author,
                        color: m.color,
                        markers: []
                    });
                }
                laneMap.get(m.author).markers.push(m);
            }
            return Array.from(laneMap.values()).filter(l => l.markers.length > 0);
        });
        let yComments = null;
        let yMeta = null;
        let yProposals = null;
        const activeProposal = ref(null);
        const proposalTransferStatus = ref(null);
        const isSendingProposal = ref(false);
        const proposalSendProgress = ref('');
        const baselineSnapshot = ref(null);
        const proposalAnchoredStats = ref(null);
        const proposalFileInput = ref(null);

        const isCommentNew = (commentId) => {
            if (!baselineSnapshot.value || !baselineSnapshot.value.oldCommentIds) return false;
            return !baselineSnapshot.value.oldCommentIds.has(commentId);
        };
        const isReplyNew = (replyId) => {
            if (!baselineSnapshot.value || !baselineSnapshot.value.oldReplyIds) return false;
            return !baselineSnapshot.value.oldReplyIds.has(replyId);
        };



        let ydoc = null;
        let provider = null;
        let idbProvider = null;
        const connectedPeers = ref(1);
        const peersList = ref([]);
        const showPeersList = ref(false);

        const currentTime = ref(0);
        const isPlaying = ref(false);
        const isAudioReady = ref(false);
        const playbackRateOptions = [0.5, 0.75, 1, 1.25, 1.5, 1.75, 2];
        const playbackRate = ref(1);
        const zoomLevel = ref(10);
        const zoomStep = 25;

        const freqMinInput = ref(0);
        const freqMaxInput = ref(500);
        const freqMin = ref(0);
        const freqMax = ref(500);

        const waveformRef = ref(null);
        const isVideoMode = ref(false);
        const showVideo = ref(true);
        const videoRef = ref(null);
        const videoZoom = ref(1);
        const videoPan = ref({ x: 0, y: 0 });
        const isPanningVideo = ref(false);
        const editorRef = ref(null);
        const autoScroll = ref(true);
        const currentAlignment = ref('left');
        const highlightActiveSegment = ref(localStorage.getItem('emca_highlight_segment') === 'true');
        const seekOnClick = ref(localStorage.getItem('emca_seek_on_click') !== 'false');
        watch(seekOnClick, (val) => localStorage.setItem('emca_seek_on_click', val));
        const anonymizeSpeakers = ref(localStorage.getItem('emca_anonymize_speakers') === 'true');
        watch(anonymizeSpeakers, (val) => localStorage.setItem('emca_anonymize_speakers', val));

        let ws = null;
        let activeSpectrogramPlugin = null;
        let regionsPlugin = null;
        let activeLoopRegion = null;
        let disableDragSelectionFn = null;
        let zoomRedrawTimer = null;
        let editor = null;
        let currentActiveSegmentRange = null;

        const clearHighlightActiveSegment = () => {
            if (editor) setEditorActiveSegmentTime(editor, null, false);
            currentActiveSegmentRange = null;
        };

        const updateSegmentHighlight = (time) => {
            if (!highlightActiveSegment.value) {
                if (currentActiveSegmentRange !== null) clearHighlightActiveSegment();
                return;
            }
            if (!editor) return;
            const prevStart = currentActiveSegmentRange?.start ?? null;
            const nextRange = setEditorActiveSegmentTime(editor, time, true);
            currentActiveSegmentRange = nextRange;

            if (nextRange && nextRange.start !== prevStart) {
                requestAnimationFrame(() => {
                    if (!editorRef.value) return;
                    const firstMatchingEl = editorRef.value.querySelector('.active-segment-highlight');
                    if (!firstMatchingEl) return;
                    const container = editorRef.value.closest('.overflow-y-auto');
                    if (container) {
                        const elRect = firstMatchingEl.getBoundingClientRect();
                        const cRect = container.getBoundingClientRect();
                        if (elRect.top < cRect.top || elRect.bottom > cRect.bottom) {
                            firstMatchingEl.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
                        }
                    }
                });
            }
        };

        watch(highlightActiveSegment, (newVal) => {
            localStorage.setItem('emca_highlight_segment', newVal);
            if (newVal) updateSegmentHighlight(currentTime.value);
            else clearHighlightActiveSegment();
        });

        const isReadyToStart = computed(() => {
            if (!sessionMode.value) return false;
            if (sessionMode.value === 'local') return Boolean(audioUrl.value);
            if (sessionMode.value === 'host' || sessionMode.value === 'join') {
                const hasServer = serverPreset.value === 'public' || (customServerUrl.value && customServerUrl.value.length > 6);
                return Boolean(audioUrl.value && roomName.value.trim() && userName.value.trim() && hasServer);
            }
            return false;
        });

        const setMode = (mode) => {
            sessionMode.value = mode;
            connectionErrorMsg.value = '';
            highlightErrors.value = false;
        };

        const freqLabels = computed(() => computeFrequencyLabels(freqMin.value, freqMax.value));


        const processAudioFile = (file) => {
            if (file) {
                isVideoMode.value = file.type.startsWith('video/');
                audioUrl.value = URL.createObjectURL(file);
                audioFileName.value = file.name;
            }
        };
        const handleStartAudio = (event) => processAudioFile(event.target.files[0]);
        const handleAudioDrop = (event) => {
            isDraggingAudio.value = false;
            const file = event.dataTransfer.files[0];
            if (file) processAudioFile(file);
        };

        const processJsonFile = (file) => {
            if (file) {
                const reader = new FileReader();
                reader.onload = (e) => {
                    try {
                        const rawContent = (e.target.result || '').replace(/^\uFEFF/, '');
                        const result = parseTranscriptContent(rawContent, file.name, {
                            anonymize: anonymizeSpeakers.value,
                            speakerPrefix: t.value('speaker_prefix')
                        });
                        jsonFileName.value = file.name;
                        if (isSessionStarted.value && ydoc) loadInitialTranscript(result);
                        else localJsonBuffer.value = result;
                    } catch (err) {
                        console.error('Error reading transcript file:', err);
                        alert('Error reading transcript file.');
                    }
                };
                reader.readAsText(file);
            }
        };

        const handleStartJson = (event) => processJsonFile(event.target.files[0]);
        const handleJsonDrop = (event) => {
            isDraggingJson.value = false;
            const file = event.dataTransfer.files[0];
            if (file) {
                const nameLower = file.name.toLowerCase();
                if (nameLower.endsWith('.json') || nameLower.endsWith('.vtt') || nameLower.endsWith('.srt')) {
                    processJsonFile(file);
                } else {
                    alert('Please drop a .json, .vtt, or .srt format file.');
                }
            }
        };

        const updatePeersList = () => {
            const { count, list } = getPeersList(provider, ydoc);
            connectedPeers.value = count;
            peersList.value = list;
            connectionState.value = connectedPeers.value > 1 ? 'connected' : 'waiting';
            if (connectedPeers.value > 1) syncError.value = false;
        };

        const refreshCommentPositions = () => {
            if (!editor || editor.isDestroyed) return;
            isEditorDocReady.value = Boolean(editor.state?.doc && editor.state.doc.content.size > 2);
            const nextMap = getCommentPositionsMap(editor);
            const key = JSON.stringify(nextMap);
            if (key !== lastCommentPositionsKey) {
                lastCommentPositionsKey = key;
                commentPositions.value = nextMap;
            }
        };

        const syncCommentDecorations = () => {
            if (!editor) return;
            refreshCommentPositions();
            const commentAuthors = {};
            for (const c of commentsList.value) {
                if (c && c.id) {
                    commentAuthors[c.id] = (c.author || 'Anonymous').trim() || 'Anonymous';
                }
            }
            const discussionCommentIds = new Set(
                commentsList.value
                    .filter(c => c && c.id && Array.isArray(c.replies) && c.replies.length > 0)
                    .map(c => c.id)
            );
            updateEditorCommentDecorations(editor, {
                activeCommentId: activeCommentId.value,
                authorFilter: commentAuthorFilter.value,
                commentAuthors,
                authorColorMap: authorColorMap.value,
                discussionCommentIds
            });
        };

        const recomputeMinimapMarkers = () => {
            requestAnimationFrame(() => {
                const container = transcriptScrollRef.value;
                const edEl = editorRef.value;
                if (!container || !edEl) {
                    minimapMarkers.value = [];
                    return;
                }
                const scrollHeight = container.scrollHeight;
                if (!scrollHeight || scrollHeight <= 0) {
                    minimapMarkers.value = [];
                    return;
                }
                const containerRect = container.getBoundingClientRect();
                const scrollTop = container.scrollTop;
                const markers = [];

                for (const c of filteredCommentsList.value) {
                    if (!c || !c.id) continue;
                    const markEl = edEl.querySelector(`[data-comment-id="${c.id}"]`);
                    if (!markEl) continue;
                    const elRect = markEl.getBoundingClientRect();
                    const elTopInContent = elRect.top - containerRect.top + scrollTop;
                    const percent = Math.max(0.5, Math.min(98.5, (elTopInContent / scrollHeight) * 100));
                    const author = (c.author || 'Anonymous').trim() || 'Anonymous';
                    const palette = getResolvedAuthorColor(author);
                    const snippet = (c.text || '').trim() || (c.quote || '').trim();
                    const lineLabel = getCommentLineLabel(c.id);
                    const authorHeader = lineLabel ? `${author} [${lineLabel}]` : author;
                    const tooltip = snippet ? `${authorHeader}: ${snippet.slice(0, 100)}` : authorHeader;

                    markers.push({
                        id: c.id,
                        author,
                        percent,
                        color: palette.hex,
                        tooltip
                    });
                }
                minimapMarkers.value = markers;
            });
        };

        const debouncedRecomputeMinimap = debounce(recomputeMinimapMarkers, 150);

        watch([commentAuthorsList, discussionCommentsCount], ([authors, discCount]) => {
            if (commentAuthorFilter.value === '__discussions__') {
                if (discCount === 0) commentAuthorFilter.value = 'all';
            } else if (commentAuthorFilter.value !== 'all' && !authors.some(a => a.name === commentAuthorFilter.value)) {
                commentAuthorFilter.value = 'all';
            }
        });

        watch([activeCommentId, commentAuthorFilter, commentsList, authorColorMap], () => {
            syncCommentDecorations();
            nextTick(() => recomputeMinimapMarkers());
            if (provider && provider.awareness) {
                const currentLocal = provider.awareness.getLocalState()?.user;
                const resolvedHex = getResolvedAuthorColor(userName.value).hex;
                if (currentLocal && currentLocal.color !== resolvedHex) {
                    provider.awareness.setLocalStateField('user', { ...currentLocal, color: resolvedHex });
                }
            }
        }, { deep: true });

        const initRichTextEditor = () => {
            if (editor) editor.destroy();
            if (editorResizeObserver) {
                try { editorResizeObserver.disconnect(); } catch (_) {}
                editorResizeObserver = null;
            }
            const deterministicColor = getResolvedAuthorColor(userName.value).hex;

            const checkSelection = () => {
                if (!editor) { isTextSelected.value = false; return; }
                const { from, to, empty } = editor.state.selection;
                isTextSelected.value = !empty && (to - from > 0);
            };

            const updateFormattingState = () => {
                currentAlignment.value = editor.isActive({ textAlign: 'justify' }) ? 'justify' : 'left';
                isBoldActive.value = editor.isActive('bold');
                isUnderlineActive.value = editor.isActive('underline');
                checkSelection();
            };

            editor = createEditor({
                element: editorRef.value,
                ydoc,
                provider,
                sessionMode: sessionMode.value,
                userName,
                userColor: deterministicColor,
                isEditingEnabled: () => isTextEditingEnabled.value,
                isInternalFormatting: () => isInternalFormatting,
                onSelectionUpdate: () => updateFormattingState(),
                onTransaction: () => {
                    updateFormattingState();
                    refreshCommentPositions();
                    debouncedRecomputeMinimap();
                    if (activeProposal.value?.status === 'previewing') {
                        updateProposalAnchoredStats();
                    }
                },
                onTimecodeClick: (startTime) => {
                    if (seekOnClick.value && editor.state.selection.empty) jumpTo(startTime);
                },
                onCommentClick: (commentId, _ed, allCommentIds) => handleEditorCommentClick(commentId, allCommentIds)
            });

            syncCommentDecorations();
            nextTick(() => recomputeMinimapMarkers());

            if (typeof ResizeObserver !== 'undefined' && editorRef.value) {
                editorResizeObserver = new ResizeObserver(() => debouncedRecomputeMinimap());
                editorResizeObserver.observe(editorRef.value);
            }
        };

        const loadInitialTranscript = (jsonBuffer) => {
            return loadTranscriptIntoEditor({
                editor,
                ydoc,
                yMeta,
                yComments,
                jsonBuffer,
                anonymize: anonymizeSpeakers.value,
                speakerPrefix: t.value('speaker_prefix'),
                setInternalFormatting: (val) => { isInternalFormatting = val; }
            });
        };


        const startSession = async () => {
            if (!isReadyToStart.value) { highlightErrors.value = true; return; }
            connectionErrorMsg.value = '';
            isConnectingP2P.value = true;

            try {
                const sessionRes = await startSessionWorkflow({
                    sessionMode: sessionMode.value,
                    roomName: roomName.value,
                    roomPassword: roomPassword.value,
                    serverPreset: serverPreset.value,
                    customServerUrl: customServerUrl.value,
                    activeSignalingServers: activeSignalingServers.value,
                    useTurnServer: useTurnServer.value,
                    turnPreset: turnPreset.value,
                    customTurnUrl: customTurnUrl.value,
                    customTurnUsername: customTurnUsername.value,
                    customTurnCredential: customTurnCredential.value,
                    userName: userName.value,
                    userColor: getResolvedAuthorColor(userName.value).hex,
                    localJsonBuffer: localJsonBuffer.value,
                    onStatus: ({ status }) => {
                        if (status === 'connected') {
                            syncError.value = false;
                            connectionState.value = connectedPeers.value > 1 ? 'connected' : 'waiting';
                        } else if (status === 'disconnected') {
                            connectionState.value = 'disconnected';
                        }
                    },
                    onPeers: () => updatePeersList(),
                    onAwarenessChange: () => updatePeersList()
                });

                ydoc = sessionRes.ydoc;
                provider = sessionRes.provider;
                idbProvider = sessionRes.idbProvider;

                isConnectingP2P.value = false;
                if (provider) {
                    updatePeersList();
                    connectionState.value = 'waiting';
                }

                let isSyncedHandled = false;
                const handleSynced = async () => {
                    if (isSyncedHandled) return;
                    isSyncedHandled = true;

                    try {
                        const syncAuthorColorsFromMeta = () => {
                            if (!yMeta) return;
                            const saved = yMeta.get('authorColors');
                            customAuthorColors.value = (saved && typeof saved === 'object') ? { ...saved } : {};
                        };

                        const maps = setupSessionMaps({
                            ydoc,
                            onCommentsChange: () => updateCommentsFromYjs(),
                            onProposalsChange: () => {
                                const act = yProposals.get('active');
                                activeProposal.value = act || null;
                                proposalTransferStatus.value = act ? getProposalTransferStatus(yProposals, act) : null;
                                if (!act && baselineSnapshot.value) baselineSnapshot.value = null;
                            },
                            onMetaChange: () => syncAuthorColorsFromMeta()
                        });
                        yComments = maps.yComments;
                        yMeta = maps.yMeta;
                        yProposals = maps.yProposals;
                        syncAuthorColorsFromMeta();

                        baselineSnapshot.value = null;
                        const initialProp = yProposals.get('active') || null;
                        activeProposal.value = initialProp;
                        proposalTransferStatus.value = initialProp ? getProposalTransferStatus(yProposals, initialProp) : null;
                        updateCommentsFromYjs();

                        isSessionStarted.value = true;
                        await nextTick();
                        await initPlayer();
                        initRichTextEditor();

                        if (localJsonBuffer.value) {
                            if (localJsonBuffer.value._yjs_state) {
                                if (yMeta && !yMeta.get('transcriptId')) {
                                    yMeta.set('transcriptId', localJsonBuffer.value.transcriptId || ('tr_' + Date.now()));
                                }
                                if (yComments && yComments.size === 0 && Array.isArray(localJsonBuffer.value.comments)) {
                                    mergeCommentsData(yComments, localJsonBuffer.value.comments);
                                }
                                localJsonBuffer.value = null;
                            } else {
                                const transcriptFrag = ydoc.getXmlFragment('emca-transcript');
                                let shouldLoadNew = true;
                                if (transcriptFrag.length > 0) {
                                    shouldLoadNew = window.confirm(t.value('confirm_overwrite_autosave'));
                                    if (shouldLoadNew) {
                                        ydoc.transact(() => { transcriptFrag.delete(0, transcriptFrag.length); });
                                    }
                                }
                                if (shouldLoadNew) loadInitialTranscript(localJsonBuffer.value);
                                localJsonBuffer.value = null;
                            }
                        }

                        initSpectrogram();
                    } catch (err) {
                        console.error('Initialization error:', err);
                    }
                };

                idbProvider.on('synced', handleSynced);
                setTimeout(() => { if (!isSyncedHandled) handleSynced(); }, 1500);

            } catch (err) {
                console.error('Failed to start session:', err);
                isConnectingP2P.value = false;
                connectionState.value = 'error';
                connectionErrorMsg.value = err.message || 'Не удалось подключиться к сигнальному серверу.';
            }
        };


        const updateCommentsFromYjs = () => {
            if (!yComments) return;
            const arr = [];
            yComments.forEach((val, key) => { if (val) arr.push({ ...val, id: key }); });
            arr.sort((a, b) => new Date(a.createdAt || 0) - new Date(b.createdAt || 0));
            commentsList.value = arr;
        };

        const toggleHighlightPicker = () => {
            if (isTextSelected.value) showHighlightPicker.value = !showHighlightPicker.value;
        };
        const applyHighlight = (colorHex) => {
            if (editor) editor.chain().focus().setMark('textColor', { color: colorHex }).run();
            showHighlightPicker.value = false;
        };
        const clearHighlight = () => {
            if (editor) editor.chain().focus().unsetMark('textColor').run();
            showHighlightPicker.value = false;
        };

        const addCommentAtSelection = () => {
            const newComment = createCommentAtSelection({ editor, userName: userName.value, yComments });
            if (!newComment) return;
            activeCommentId.value = newComment.id;
            editingCommentId.value = newComment.id;
            editingCommentText.value = '';
            nextTick(() => {
                const card = document.getElementById('comment-card-' + newComment.id);
                if (card) {
                    card.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
                    const textarea = card.querySelector('textarea');
                    if (textarea) textarea.focus();
                }
            });
        };

        const scrollTranscriptToComment = (commentId) => {
            if (!editorRef.value) return;
            const markEl = editorRef.value.querySelector(`[data-comment-id="${commentId}"]`);
            if (markEl) {
                markEl.scrollIntoView({ behavior: 'smooth', block: 'center' });
            }
        };

        const selectComment = (commentId, { scrollToEditor = true } = {}) => {
            const wasDifferent = activeCommentId.value !== commentId;
            if (commentAuthorFilter.value === '__discussions__') {
                const target = commentsList.value.find(c => c.id === commentId);
                if (target && (!Array.isArray(target.replies) || target.replies.length === 0)) {
                    commentAuthorFilter.value = 'all';
                }
            } else if (commentAuthorFilter.value !== 'all') {
                const target = commentsList.value.find(c => c.id === commentId);
                const targetAuthor = (target?.author || 'Anonymous').trim() || 'Anonymous';
                if (target && targetAuthor !== commentAuthorFilter.value) {
                    commentAuthorFilter.value = 'all';
                }
            }
            activeCommentId.value = commentId;
            nextTick(() => {
                const card = document.getElementById('comment-card-' + commentId);
                if (card) card.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
                if (scrollToEditor && wasDifferent) {
                    scrollTranscriptToComment(commentId);
                }
            });
        };

        const jumpToCommentInEditor = (commentId) => {
            activeCommentId.value = commentId;
            nextTick(() => {
                scrollTranscriptToComment(commentId);
            });
        };

        const jumpFromMinimap = (commentId) => {
            activeCommentId.value = commentId;
            nextTick(() => {
                scrollTranscriptToComment(commentId);
                const card = document.getElementById('comment-card-' + commentId);
                if (card) card.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
            });
        };

        const handleEditorCommentClick = (primaryCommentId, allCommentIds = []) => {
            const ids = (Array.isArray(allCommentIds) && allCommentIds.length > 0) ? allCommentIds : [primaryCommentId];
            if (ids.length <= 1) {
                selectComment(ids[0], { scrollToEditor: false });
                return;
            }
            const visibleOrder = filteredCommentsList.value.map(c => c.id);
            const matchingVisible = ids.filter(id => visibleOrder.includes(id));
            const pool = matchingVisible.length > 0 ? matchingVisible : [...ids];
            pool.sort((a, b) => {
                const ia = visibleOrder.indexOf(a);
                const ib = visibleOrder.indexOf(b);
                if (ia !== -1 && ib !== -1) return ia - ib;
                return a.localeCompare(b);
            });
            const currentIdx = pool.indexOf(activeCommentId.value);
            const nextId = currentIdx === -1 ? pool[0] : pool[(currentIdx + 1) % pool.length];
            selectComment(nextId, { scrollToEditor: false });
        };

        const startMergeCommentThread = (commentId) => {
            if (!commentId) return;
            if (mergingSourceCommentId.value === commentId) {
                mergingSourceCommentId.value = null;
                return;
            }
            editingCommentId.value = null;
            editingCommentText.value = '';
            mergingSourceCommentId.value = commentId;
            activeCommentId.value = commentId;
        };

        const cancelMergeCommentThread = () => {
            mergingSourceCommentId.value = null;
        };

        const executeMergeCommentThread = (targetCommentId) => {
            const sourceId = mergingSourceCommentId.value;
            if (!sourceId || !targetCommentId || sourceId === targetCommentId) {
                mergingSourceCommentId.value = null;
                return;
            }
            const src = commentsList.value.find(c => c.id === sourceId);
            const tgt = commentsList.value.find(c => c.id === targetCommentId);
            if (!src || !tgt) {
                mergingSourceCommentId.value = null;
                return;
            }
            const ok = window.confirm(t.value('merge_thread_confirm', {
                sourceAuthor: src.author || 'Anonymous',
                targetAuthor: tgt.author || 'Anonymous'
            }));
            if (!ok) return;

            const merged = mergeCommentsIntoThread({
                editor,
                ydoc,
                yComments,
                sourceCommentId: sourceId,
                targetCommentId,
                setInternalFormatting: (val) => { isInternalFormatting = val; }
            });
            mergingSourceCommentId.value = null;
            if (merged) {
                updateCommentsFromYjs();
                refreshCommentPositions();
                activeCommentId.value = targetCommentId;
                nextTick(() => {
                    syncCommentDecorations();
                    recomputeMinimapMarkers();
                    const card = document.getElementById('comment-card-' + targetCommentId);
                    if (card) card.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
                });
            }
        };

        const handleCommentCardClick = (comment) => {
            if (!comment || !comment.id) return;
            if (mergingSourceCommentId.value) {
                if (mergingSourceCommentId.value === comment.id) {
                    cancelMergeCommentThread();
                } else {
                    executeMergeCommentThread(comment.id);
                }
                return;
            }
            selectComment(comment.id);
        };

        const handleCommentQuoteClick = (comment) => {
            if (!comment || !comment.id) return;
            if (mergingSourceCommentId.value) {
                handleCommentCardClick(comment);
                return;
            }
            if (isCommentUnanchored(comment.id)) {
                selectComment(comment.id, { scrollToEditor: false });
                return;
            }
            jumpToCommentInEditor(comment.id);
        };

        const startEditComment = (comment) => {
            editingCommentId.value = comment.id;
            editingCommentText.value = comment.text || '';
            nextTick(() => {
                const card = document.getElementById('comment-card-' + comment.id);
                if (card) {
                    const textarea = card.querySelector('textarea');
                    if (textarea) textarea.focus();
                }
            });
        };

        const saveCommentEdit = (commentId) => {
            saveCommentText({ yComments, commentId, text: editingCommentText.value, onDelete: deleteComment });
            editingCommentId.value = null;
            editingCommentText.value = '';
        };

        const cancelCommentEdit = (commentId) => {
            const existing = yComments ? yComments.get(commentId) : null;
            if (existing && (!existing.text || existing.text.trim() === '') && (!existing.replies || existing.replies.length === 0)) {
                deleteComment(commentId);
            }
            editingCommentId.value = null;
            editingCommentText.value = '';
        };

        const deleteComment = (commentId) => {
            deleteCommentMarkAndData({ editor, yComments, commentId });
            if (activeCommentId.value === commentId) activeCommentId.value = null;
            if (mergingSourceCommentId.value === commentId) mergingSourceCommentId.value = null;
            if (editingCommentId.value === commentId) {
                editingCommentId.value = null;
                editingCommentText.value = '';
            }
        };

        const addReply = (commentId) => {
            addCommentReply({ yComments, commentId, author: userName.value, text: replyInputText.value[commentId] });
            replyInputText.value[commentId] = '';
        };

        const deleteReply = (commentId, replyId) => {
            deleteCommentReply({ yComments, commentId, replyId });
        };

        // --- Export Handlers ---
        const exportJson = () => {
            return exportJsonFile({
                ydoc,
                yMeta,
                audioFileName: audioFileName.value,
                comments: commentsList.value
            });
        };

        const exportWord = () => {
            return exportWordFile({
                editor,
                comments: commentsList.value,
                audioFileName: audioFileName.value
            });
        };

        // --- Proposals Handlers ---
        const handleProposalFileChange = async (event) => {
            const file = event.target?.files?.[0];
            if (!file) return;
            if (sessionMode.value === 'join' && (!provider || connectedPeers.value < 2)) {
                alert(t.value('proposal_no_peers_error'));
                event.target.value = '';
                return;
            }
            try {
                const currentTranscriptId = yMeta ? yMeta.get('transcriptId') : null;
                const proposal = await parseProposalFile(file, {
                    currentTranscriptId,
                    userName: userName.value,
                    t: t.value
                });
                if (!proposal) return;
                if (yProposals) {
                    isSendingProposal.value = true;
                    proposalSendProgress.value = '';
                    await sendProposalChunked({
                        yProposals,
                        ydoc,
                        proposal,
                        onProgress: (sent, total) => {
                            proposalSendProgress.value = `${sent}/${total}`;
                        }
                    });
                    alert(t.value('proposal_sent_notice'));
                }
            } catch (err) {
                console.error('Failed to parse or send proposal json:', err);
                alert(err.message || t.value('error_v2_required'));
            } finally {
                isSendingProposal.value = false;
                proposalSendProgress.value = '';
                event.target.value = '';
            }
        };

        const cancelOutgoingProposal = () => {
            if (!yProposals) return;
            clearActiveProposal(yProposals, ydoc);
            activeProposal.value = null;
            proposalTransferStatus.value = null;
        };

        const updateProposalAnchoredStats = () => {
            if (!editor || !activeProposal.value || activeProposal.value.status !== 'previewing' || !baselineSnapshot.value) {
                proposalAnchoredStats.value = null;
                return;
            }
            const currentIds = getAnchoredCommentIds(editor);
            const beforeIds = baselineSnapshot.value.anchoredCommentIds instanceof Set
                ? baselineSnapshot.value.anchoredCommentIds
                : new Set();
            const expectedIds = new Set((commentsList.value || []).map(c => c?.id).filter(Boolean));

            let anchored = 0;
            expectedIds.forEach(id => {
                if (currentIds.has(id)) anchored++;
            });
            let lostBaseline = 0;
            beforeIds.forEach(id => {
                if (!currentIds.has(id)) lostBaseline++;
            });

            proposalAnchoredStats.value = {
                anchored,
                expected: expectedIds.size,
                baselineAnchored: beforeIds.size,
                lostBaseline,
                unanchored: Math.max(0, expectedIds.size - anchored)
            };
        };

        watch([activeProposal, commentsList], () => {
            if (activeProposal.value?.status === 'previewing') {
                nextTick(() => updateProposalAnchoredStats());
            } else {
                proposalAnchoredStats.value = null;
            }
        }, { deep: true });

        const previewProposal = async () => {
            if (!editor || !ydoc || !yProposals) return;
            const proposal = yProposals.get('active');
            if (!proposal) return;
            const status = getProposalTransferStatus(yProposals, proposal);
            if (!status || !status.ready) {
                alert(t.value('proposal_receiving_wait', { received: status?.received || 0, total: status?.total || 1 }));
                return;
            }

            try {
                const snapshot = await previewProposalWorkflow({
                    editor,
                    ydoc,
                    yComments,
                    yProposals,
                    proposal,
                    commentsList: commentsList.value,
                    setFormattingFlag: (val) => { isInternalFormatting = val; }
                });

                if (snapshot) {
                    baselineSnapshot.value = snapshot;
                    yProposals.set('active', {
                        ...proposal,
                        status: 'previewing'
                    });
                    nextTick(() => updateProposalAnchoredStats());
                }
            } catch (err) {
                console.error('Failed to preview proposal:', err);
                alert(err.message || t.value('proposal_preview_error'));
            }
        };

        const acceptProposal = () => {
            baselineSnapshot.value = null;
            proposalAnchoredStats.value = null;
            proposalTransferStatus.value = null;
            if (yProposals) {
                clearActiveProposal(yProposals, ydoc);
            }
        };

        const rejectProposal = () => {
            if (baselineSnapshot.value) {
                rejectProposalWorkflow({
                    editor,
                    ydoc,
                    yComments,
                    baselineSnapshot: baselineSnapshot.value,
                    setFormattingFlag: (val) => { isInternalFormatting = val; }
                });
                updateCommentsFromYjs();
                baselineSnapshot.value = null;
            }
            proposalAnchoredStats.value = null;
            proposalTransferStatus.value = null;
            if (yProposals) {
                clearActiveProposal(yProposals, ydoc);
            }
        };

        // --- Editor Formatting Handlers ---
        const setAlignment = (align) => {
            if (!editor) return;
            isInternalFormatting = true;
            try {
                const { from, to } = editor.state.selection;
                if (from === to) {
                    editor.chain().focus().selectAll().setTextAlign(align).setTextSelection(from).run();
                } else {
                    editor.chain().focus().setTextAlign(align).run();
                }
                currentAlignment.value = align;
            } finally {
                isInternalFormatting = false;
            }
        };

        const toggleBold = () => {
            if (editor) editor.chain().focus().toggleBold().run();
        };

        const toggleUnderline = () => {
            if (editor) editor.chain().focus().toggleUnderline().run();
        };

        const toggleTextEditing = () => {
            if (!isTextEditingEnabled.value) {
                const ok = window.confirm(t.value('confirm_enable_text_edit'));
                if (ok) {
                    isTextEditingEnabled.value = true;
                }
            } else {
                isTextEditingEnabled.value = false;
            }
        };


        // --- Player, Spectrogram, Loop & Video Handlers ---
        const isLoopMode = ref(false);
        const hasActiveLoop = ref(false);
        const isDraggingWave = ref(false);
        let loopTimeout = null;

        const initSpectrogram = () => {
            if (!ws) return;
            if (activeSpectrogramPlugin) {
                try { activeSpectrogramPlugin.destroy(); } catch (e) {}
            }
            activeSpectrogramPlugin = createSpectrogramPlugin({
                freqMin: freqMin.value,
                freqMax: freqMax.value
            });
            ws.registerPlugin(activeSpectrogramPlugin);
        };

        const applyFrequencyRange = () => {
            let min = Number(freqMinInput.value);
            let max = Number(freqMaxInput.value);
            if (isNaN(min) || min < 0) min = 0;
            if (isNaN(max) || max <= min) max = min + 100;
            freqMinInput.value = min;
            freqMaxInput.value = max;
            freqMin.value = min;
            freqMax.value = max;
            initSpectrogram();
        };

        const initPlayer = async () => {
            await nextTick();
            if (isVideoMode.value && videoRef.value) {
                videoRef.value.src = audioUrl.value;
            }
            const playerObj = createPlayer({
                container: waveformRef.value,
                media: isVideoMode.value ? videoRef.value : null,
                audioUrl: audioUrl.value,
                autoCenter: autoScroll.value,
                isVideo: isVideoMode.value,
                onReady: (instance) => {
                    isAudioReady.value = true;
                    if (instance && playbackRate.value !== 1) {
                        instance.setPlaybackRate(Number(playbackRate.value), true);
                    }
                },
                onPlay: () => { isPlaying.value = true; },
                onPause: () => { isPlaying.value = false; },
                onTimeUpdate: (time) => { currentTime.value = time; },
                onRegionCreated: (region) => {
                    if (activeLoopRegion && activeLoopRegion !== region) activeLoopRegion.remove();
                    activeLoopRegion = region;
                    hasActiveLoop.value = true;
                },
                onRegionUpdated: () => { clearTimeout(loopTimeout); }
            });
            ws = playerObj.ws;
            regionsPlugin = playerObj.regionsPlugin;

            ws.on('seeking', (time) => {
                currentTime.value = time;
                if (highlightActiveSegment.value) {
                    updateSegmentHighlight(time);
                }
            });

            initSpectrogram();
        };

        const waveInteraction = createWaveInteraction({
            getWs: () => ws,
            getIsAudioReady: () => isAudioReady.value,
            getIsLoopMode: () => isLoopMode.value,
            getScrollContainer: () => getWaveScrollContainer(ws),
            onTimeChange: (newTime) => { currentTime.value = newTime; },
            onSegmentHighlight: (newTime) => {
                if (highlightActiveSegment.value) updateSegmentHighlight(newTime);
            },
            onDraggingChange: (val) => { isDraggingWave.value = val; },
            zoomIn: () => zoomIn(),
            zoomOut: () => zoomOut()
        });

        const onWaveWheel = waveInteraction.onWaveWheel;
        const onWavePointerDown = waveInteraction.onWavePointerDown;
        const onWavePointerMove = waveInteraction.onWavePointerMove;
        const onWavePointerUp = waveInteraction.onWavePointerUp;

        const togglePlay = () => {
            if (!ws) return;
            if (isPlaying.value) {
                ws.pause();
                clearTimeout(loopTimeout);
            } else {
                if (isLoopMode.value && activeLoopRegion) {
                    if (currentTime.value < activeLoopRegion.start || currentTime.value >= activeLoopRegion.end) {
                        ws.setTime(activeLoopRegion.start);
                    }
                }
                ws.play();
            }
        };

        const applyPlaybackRate = (rate) => {
            const safeRate = Number(rate) || 1;
            playbackRate.value = safeRate;
            if (ws) {
                ws.setPlaybackRate(safeRate, true);
            }
        };

        const stepPlaybackRate = (direction) => {
            const currentIdx = playbackRateOptions.indexOf(Number(playbackRate.value));
            const baseIdx = currentIdx === -1 ? playbackRateOptions.indexOf(1) : currentIdx;
            const nextIdx = Math.max(0, Math.min(playbackRateOptions.length - 1, baseIdx + direction));
            applyPlaybackRate(playbackRateOptions[nextIdx]);
        };

        const resetPlaybackRate = () => {
            applyPlaybackRate(1);
        };

        watch(playbackRate, (newRate) => {
            if (ws) {
                ws.setPlaybackRate(Number(newRate) || 1, true);
            }
        });

        const zoomIn = () => { zoomLevel.value = Math.min(500, Number(zoomLevel.value) + zoomStep); onZoom(); };
        const zoomOut = () => { zoomLevel.value = Math.max(10, Number(zoomLevel.value) - zoomStep); onZoom(); };

        const onZoom = () => {
            if (!ws) return;
            ws.zoom(Number(zoomLevel.value));
            clearTimeout(zoomRedrawTimer);
            zoomRedrawTimer = setTimeout(() => { initSpectrogram(); }, 300);
        };

        const jumpTo = (time) => {
            if (ws) {
                ws.setTime(time);
                currentTime.value = time;
                if (highlightActiveSegment.value) {
                    updateSegmentHighlight(time);
                }
                if (!isPlaying.value) ws.play();
            }
        };

        const toggleLoopMode = () => {
            isLoopMode.value = !isLoopMode.value;
            clearTimeout(loopTimeout);

            if (isLoopMode.value) {
                if (ws && isPlaying.value) ws.pause();
                if (regionsPlugin) disableDragSelectionFn = regionsPlugin.enableDragSelection({ color: 'rgba(147, 51, 234, 0.35)' });
            } else {
                if (disableDragSelectionFn) { disableDragSelectionFn(); disableDragSelectionFn = null; }
                if (regionsPlugin) regionsPlugin.clearRegions();
                activeLoopRegion = null;
                hasActiveLoop.value = false;
            }
        };


        const togglePiP = () => playerTogglePiP(videoRef.value);

        const onVideoPointerDown = (e) => {
            if (Number(videoZoom.value) > 1) {
                isPanningVideo.value = true;
                try { e.currentTarget.setPointerCapture(e.pointerId); } catch (_) {}
            }
        };

        const onVideoPointerMove = (e) => {
            if (isPanningVideo.value && Number(videoZoom.value) > 1) {
                videoPan.value = {
                    x: videoPan.value.x + (e.movementX || 0),
                    y: videoPan.value.y + (e.movementY || 0)
                };
            }
        };

        const onVideoPointerUp = (e) => {
            if (isPanningVideo.value) {
                isPanningVideo.value = false;
                try { e.currentTarget.releasePointerCapture(e.pointerId); } catch (_) {}
            }
        };

        const resetVideoZoom = () => {
            videoZoom.value = 1;
            videoPan.value = { x: 0, y: 0 };
        };

        watch(videoZoom, (newZoom) => {
            if (Number(newZoom) <= 1) {
                videoPan.value = { x: 0, y: 0 };
            }
        });

        watch(autoScroll, (newVal) => { if (ws) ws.setOptions({ autoCenter: newVal }); });

        watch(currentTime, async (newTime) => {
            if (highlightActiveSegment.value) {
                updateSegmentHighlight(newTime);
            }
            if (isLoopMode.value && isPlaying.value && activeLoopRegion) {
                if (newTime >= activeLoopRegion.end) {
                    ws.pause();
                    loopTimeout = setTimeout(() => {
                        if (isLoopMode.value && activeLoopRegion) {
                            ws.setTime(activeLoopRegion.start);
                            ws.play();
                        }
                    }, 1000);
                }
            }
        });

        // --- Popups Handlers ---
        const togglePeersList = () => { showPeersList.value = !showPeersList.value; };
        const closePopups = () => {
            showPeersList.value = false;
            showHighlightPicker.value = false;
            colorPickerAuthor.value = null;
        };


        // --- Offline Merge Workspace Handlers ---
        const processMergeFiles = async (files) => {
            for (const file of files) {
                try {
                    const item = await parseMergeFileInput(file, mergeFiles.value, t.value);
                    if (item) mergeFiles.value.push(item);
                } catch (err) {
                    console.error('Error reading merge file:', err);
                    alert(err.message);
                }
            }
        };

        const handleMergeFilesSelect = async (event) => {
            const files = Array.from(event.target?.files || []);
            if (files.length === 0) return;
            await processMergeFiles(files);
            event.target.value = '';
        };

        const handleMergeFilesDrop = async (event) => {
            isMergeDragging.value = false;
            const files = Array.from(event.dataTransfer?.files || []);
            if (files.length === 0) return;
            await processMergeFiles(files);
        };

        const moveMergeFile = (index, direction) => {
            const target = index + direction;
            if (target < 0 || target >= mergeFiles.value.length) return;
            const item = mergeFiles.value.splice(index, 1)[0];
            mergeFiles.value.splice(target, 0, item);
        };

        const removeMergeFile = (index) => {
            mergeFiles.value.splice(index, 1);
        };

        const updateMergeAnchoredStats = () => {
            if (!mergeEditorInstance) {
                mergeAnchoredStats.value = { anchored: 0, expected: 0, baselineAnchored: 0, lostBaseline: 0, unanchored: 0 };
                return;
            }
            const currentIds = getAnchoredCommentIds(mergeEditorInstance);
            const expectedIds = new Set();
            const baseComments = mergeFiles.value[0]?.parsed?.comments || [];
            for (const c of baseComments) {
                if (c && c.id) expectedIds.add(c.id);
            }
            for (const ch of mergeChanges.value) {
                if (ch && ch.type === 'comment' && ch.status === 'accepted' && ch.commentId) {
                    expectedIds.add(ch.commentId);
                }
            }

            let anchored = 0;
            expectedIds.forEach(id => {
                if (currentIds.has(id)) anchored++;
            });
            let lostBaseline = 0;
            mergeBaselineAnchoredIds.forEach(id => {
                if (!currentIds.has(id)) lostBaseline++;
            });

            mergeAnchoredStats.value = {
                anchored,
                expected: expectedIds.size,
                baselineAnchored: mergeBaselineAnchoredIds.size,
                lostBaseline,
                unanchored: Math.max(0, expectedIds.size - anchored)
            };
        };

        const triggerRebuildMergePreview = () => {
            rebuildMergePreview({
                mergeEditorInstance,
                mergeBaseParagraphs,
                mergeChanges: mergeChanges.value
            });
            updateMergeAnchoredStats();
        };

        const highlightAndScrollMergePreview = (change, { shouldScroll = true } = {}) => {
            if (!change || !mergePreviewRef.value) return;
            requestAnimationFrame(() => {
                if (!mergePreviewRef.value) return;
                const prevTargets = mergePreviewRef.value.querySelectorAll('.merge-active-target');
                prevTargets.forEach(el => el.classList.remove('merge-active-target'));

                let targetEl = null;
                if ((change.type === 'comment' || change.type === 'reply') && change.commentId) {
                    targetEl = mergePreviewRef.value.querySelector(`[data-comment-id="${change.commentId}"]`);
                }
                if (!targetEl && typeof change.paragraphIndex === 'number' && change.paragraphIndex >= 0) {
                    const paragraphs = mergePreviewRef.value.querySelectorAll('.ProseMirror > p');
                    if (paragraphs[change.paragraphIndex]) {
                        targetEl = paragraphs[change.paragraphIndex];
                    }
                }
                if (targetEl) {
                    targetEl.classList.add('merge-active-target');
                    if (shouldScroll) {
                        targetEl.scrollIntoView({ behavior: 'smooth', block: 'center' });
                    }
                }
            });
        };

        const scrollToMergeChange = (change) => {
            if (!change) return;
            activeMergeChangeId.value = change.id;
            highlightAndScrollMergePreview(change, { shouldScroll: true });
        };

        const acceptChange = (changeId) => {
            const change = mergeChanges.value.find(c => c.id === changeId);
            if (!change) return;
            change.status = 'accepted';
            activeMergeChangeId.value = change.id;
            triggerRebuildMergePreview();
            highlightAndScrollMergePreview(change, { shouldScroll: true });
        };

        const rejectChange = (changeId) => {
            const change = mergeChanges.value.find(c => c.id === changeId);
            if (!change) return;
            change.status = 'rejected';
            activeMergeChangeId.value = change.id;
            triggerRebuildMergePreview();
            highlightAndScrollMergePreview(change, { shouldScroll: true });
        };

        const acceptAllChanges = () => {
            mergeChanges.value.forEach(c => { c.status = 'accepted'; });
            triggerRebuildMergePreview();
        };

        const rejectAllChanges = () => {
            mergeChanges.value.forEach(c => { c.status = 'rejected'; });
            triggerRebuildMergePreview();
        };

        const acceptFilteredChanges = () => {
            const visible = filteredMergeChanges.value;
            if (!visible || visible.length === 0) return;
            visible.forEach(c => { c.status = 'accepted'; });
            triggerRebuildMergePreview();
        };

        const rejectFilteredChanges = () => {
            const visible = filteredMergeChanges.value;
            if (!visible || visible.length === 0) return;
            visible.forEach(c => { c.status = 'rejected'; });
            triggerRebuildMergePreview();
        };

        const toggleMergeStatusFilter = (status) => {
            mergeStatusFilter.value = (mergeStatusFilter.value === status) ? 'all' : status;
        };

        const resetMergeViewFilters = () => {
            mergeFilter.value = 'all';
            mergeSubTypeFilter.value = 'all';
            mergeAuthorFilter.value = 'all';
            mergeStatusFilter.value = 'all';
            mergeSortBy.value = 'document';
            mergeSearchQuery.value = '';
            activeMergeChangeId.value = null;
        };

        const openMergeEditor = async () => {
            if (mergeFiles.value.length < 2) {
                alert(t.value('merge_need_min_files'));
                return;
            }
            try {
                resetMergeViewFilters();
                const res = await initMergeEditorWorkflow({
                    mergeFiles: mergeFiles.value,
                    previewElement: null,
                    t: t.value
                });
                mergeChanges.value = res.changes;
                mergeBaseParagraphs = res.baseParagraphs;
                mergeBaselineYDoc = res.baselineYDoc;
                isMergeModeActive.value = true;

                await nextTick();
                if (mergePreviewRef.value) {
                    if (mergeEditorInstance) mergeEditorInstance.destroy();
                    mergeEditorInstance = createMergePreviewEditor({
                        element: mergePreviewRef.value,
                        content: mergeBaseParagraphs
                    });
                    mergeBaselineAnchoredIds = getAnchoredCommentIds(mergeEditorInstance);
                    updateMergeAnchoredStats();
                }
            } catch (err) {
                console.error('Failed to open merge editor:', err);
                alert(err.message);
            }
        };

        const exitMergeMode = () => {
            if (mergeEditorInstance) {
                try { mergeEditorInstance.destroy(); } catch (_) {}
                mergeEditorInstance = null;
            }
            if (mergeBaselineYDoc) {
                try { mergeBaselineYDoc.destroy(); } catch (_) {}
                mergeBaselineYDoc = null;
            }
            isMergeModeActive.value = false;
            sessionMode.value = null;
            mergeFiles.value = [];
            mergeChanges.value = [];
            mergeBaseParagraphs = null;
            mergeBaselineAnchoredIds = new Set();
            mergeAnchoredStats.value = { anchored: 0, expected: 0, baselineAnchored: 0, lostBaseline: 0, unanchored: 0 };
        };

        const backToMergeFiles = () => {
            if (mergeEditorInstance) {
                try { mergeEditorInstance.destroy(); } catch (_) {}
                mergeEditorInstance = null;
            }
            mergeBaselineAnchoredIds = new Set();
            mergeAnchoredStats.value = { anchored: 0, expected: 0, baselineAnchored: 0, lostBaseline: 0, unanchored: 0 };
            isMergeModeActive.value = false;
        };

        const saveMergedBaseline = async () => {
            if (mergeFiles.value.length === 0) return;
            try {
                await runSaveMergedBaseline({
                    mergeFiles: mergeFiles.value,
                    mergeChanges: mergeChanges.value,
                    mergeBaseParagraphs
                });
            } catch (err) {
                console.error('Error saving merged baseline:', err);
                alert(err.message || 'Failed to save merged baseline');
            }
        };

        const mergeAuthorsList = computed(() => {
            return getMergeAuthorsSummary(mergeChanges.value);
        });

        const mergeAuthorColorMap = computed(() => {
            return buildAuthorColorMap(mergeAuthorsList.value.map(a => a.name));
        });

        const getMergeAuthorColor = (authorName) => {
            return resolveAuthorColor(authorName, mergeAuthorColorMap.value);
        };

        const filteredMergeChanges = computed(() => {
            return filterMergeChanges(mergeChanges.value, {
                category: mergeFilter.value,
                subType: mergeSubTypeFilter.value,
                author: mergeAuthorFilter.value,
                status: mergeStatusFilter.value,
                sortBy: mergeSortBy.value,
                searchQuery: mergeSearchQuery.value
            });
        });

        const mergeChangesSummary = computed(() => {
            return summarizeMergeChanges(mergeChanges.value);
        });


        // --- Lifecycle Cleanup ---
        onUnmounted(() => {
            clearTimeout(loopTimeout);
            clearTimeout(zoomRedrawTimer);
            if (editor) editor.destroy();
            if (activeSpectrogramPlugin) {
                try { activeSpectrogramPlugin.destroy(); } catch (_) {}
            }
            if (mergeEditorInstance) mergeEditorInstance.destroy();
            if (ws) ws.destroy();
            if (provider) provider.destroy();
            if (idbProvider) idbProvider.destroy();
            if (ydoc) ydoc.destroy();
            if (mergeBaselineYDoc) mergeBaselineYDoc.destroy();
            if (audioUrl.value) URL.revokeObjectURL(audioUrl.value);
        });

        return {
            locale, t, toggleLocale, sessionMode, setMode, isSessionStarted, isConnectingP2P, connectionState, syncError,
            connectionErrorMsg, highlightErrors, audioUrl, audioFileName, jsonFileName, userName, roomName, roomPassword,
            showRoomPassword, isRoomCopied, copyRoomDetails,
            serverPreset, customServerUrl, isReadyToStart, isDraggingAudio, isDraggingJson, handleStartAudio, handleStartJson,
            handleAudioDrop, handleJsonDrop, startSession, connectedPeers, peersList, showPeersList, togglePeersList,
            currentTime, isPlaying, isAudioReady, zoomLevel, zoomIn, zoomOut, freqMinInput, freqMaxInput, freqLabels,
            applyFrequencyRange, waveformRef, autoScroll,
            isLoopMode, hasActiveLoop, isDraggingWave, onWaveWheel, onWavePointerDown,
            onWavePointerMove, onWavePointerUp, togglePlay, onZoom, jumpTo, toggleLoopMode, colorSwatches, closePopups,
            formatTime, localJsonBuffer, editorRef, applyHighlight,
            setAlignment, currentAlignment, highlightActiveSegment, seekOnClick, anonymizeSpeakers,
            isTextSelected, showHighlightPicker, toggleHighlightPicker, highlightColors, clearHighlight,
            commentsList, activeCommentId, selectComment, jumpToCommentInEditor, startEditComment, saveCommentEdit,
            cancelCommentEdit, deleteComment, editingCommentId, editingCommentText, replyInputText, addReply, deleteReply,
            addCommentAtSelection, formatCommentTime, exportJson, exportWord,
            activeProposal, proposalTransferStatus, isSendingProposal, proposalSendProgress,
            baselineSnapshot, proposalAnchoredStats, isCommentNew, isReplyNew, proposalFileInput, handleProposalFileChange,
            cancelOutgoingProposal, previewProposal, acceptProposal, rejectProposal,
            isVideoMode, showVideo, videoRef, videoZoom, videoPan, isPanningVideo,
            togglePiP, onVideoPointerDown, onVideoPointerMove, onVideoPointerUp, resetVideoZoom,
            isTextEditingEnabled, toggleTextEditing, toggleBold, toggleUnderline, isBoldActive, isUnderlineActive,
            showAdvancedNetwork, useTurnServer, turnPreset, customTurnUrl, customTurnUsername, customTurnCredential,
            mergeFiles, isMergeDragging, isMergeModeActive, mergeChanges, mergeFilter, mergeSubTypeFilter,
            mergeAuthorFilter, mergeStatusFilter, mergeSortBy, mergePreviewRef, mergeSearchQuery,
            mergeAuthorsList, getMergeAuthorColor, toggleMergeStatusFilter,
            activeMergeChangeId, mergeAnchoredStats, scrollToMergeChange,
            handleMergeFilesSelect, handleMergeFilesDrop, moveMergeFile, removeMergeFile, openMergeEditor,
            acceptChange, rejectChange, acceptAllChanges, rejectAllChanges, acceptFilteredChanges, rejectFilteredChanges,
            exitMergeMode, backToMergeFiles,
            saveMergedBaseline, filteredMergeChanges, mergeChangesSummary,
            appVersion, authorColorPalette, getResolvedAuthorColor, hasCustomAuthorColor,
            colorPickerAuthor, toggleAuthorColorPicker, setAuthorColorOverride, resetAuthorColorOverride,
            commentAuthorFilter, commentSortMode, toggleCommentSortMode, commentAuthorsList, discussionCommentsCount, filteredCommentsList,
            getCommentLineLabel, isCommentUnanchored, handleCommentQuoteClick,
            mergingSourceCommentId, mergingSourceComment, startMergeCommentThread, cancelMergeCommentThread, executeMergeCommentThread, handleCommentCardClick,
            transcriptScrollRef, minimapMarkers, minimapLanes, jumpFromMinimap,
            playbackRate, playbackRateOptions, applyPlaybackRate, stepPlaybackRate, resetPlaybackRate
        };
    }
}).mount('#app');
