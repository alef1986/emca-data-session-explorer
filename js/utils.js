/**
 * Pure shared helper utilities for EMCA Data Session Explorer.
 * Zero internal dependencies.
 */

export const APP_VERSION = '1.9.0';

export const AUTHOR_COLOR_PALETTE = [
    { name: 'amber',   hex: '#d97706', bg: 'rgba(251, 191, 36, 0.28)', activeBg: 'rgba(251, 191, 36, 0.65)', softBg: '#fffbeb', text: '#92400e' },
    { name: 'blue',    hex: '#2563eb', bg: 'rgba(59, 130, 246, 0.20)', activeBg: 'rgba(59, 130, 246, 0.45)', softBg: '#eff6ff', text: '#1e40af' },
    { name: 'emerald', hex: '#059669', bg: 'rgba(16, 185, 129, 0.22)', activeBg: 'rgba(16, 185, 129, 0.48)', softBg: '#ecfdf5', text: '#065f46' },
    { name: 'purple',  hex: '#7c3aed', bg: 'rgba(139, 92, 246, 0.20)', activeBg: 'rgba(139, 92, 246, 0.45)', softBg: '#f5f3ff', text: '#5b21b6' },
    { name: 'rose',    hex: '#e11d48', bg: 'rgba(244, 63, 94, 0.20)',  activeBg: 'rgba(244, 63, 94, 0.45)',  softBg: '#fff1f2', text: '#9f1239' },
    { name: 'teal',    hex: '#0d9488', bg: 'rgba(20, 184, 166, 0.22)', activeBg: 'rgba(20, 184, 166, 0.48)', softBg: '#f0fdfa', text: '#115e59' },
    { name: 'orange',  hex: '#ea580c', bg: 'rgba(249, 115, 22, 0.22)', activeBg: 'rgba(249, 115, 22, 0.48)', softBg: '#fff7ed', text: '#9a3412' },
    { name: 'indigo',  hex: '#4f46e5', bg: 'rgba(99, 102, 241, 0.20)', activeBg: 'rgba(99, 102, 241, 0.45)', softBg: '#eef2ff', text: '#3730a3' },
    { name: 'pink',    hex: '#db2777', bg: 'rgba(236, 72, 153, 0.20)', activeBg: 'rgba(236, 72, 153, 0.45)', softBg: '#fdf2f8', text: '#9d174d' },
    { name: 'cyan',    hex: '#0891b2', bg: 'rgba(6, 182, 212, 0.22)',  activeBg: 'rgba(6, 182, 212, 0.48)',  softBg: '#ecfeff', text: '#155e75' }
];

export const normalizeAuthorKey = (authorName) => {
    return String(authorName || 'Anonymous').trim().toLowerCase() || 'anonymous';
};

const hashAuthorKey = (key) => {
    let hash = 2166136261;
    for (let i = 0; i < key.length; i++) {
        hash ^= key.charCodeAt(i);
        hash = Math.imul(hash, 16777619);
    }
    return hash >>> 0;
};

export const getAuthorColor = (authorName) => {
    const key = normalizeAuthorKey(authorName);
    const idx = hashAuthorKey(key) % AUTHOR_COLOR_PALETTE.length;
    return AUTHOR_COLOR_PALETTE[idx];
};

export const buildAuthorColorMap = (authorNames = [], customOverrides = {}) => {
    const uniqueKeys = new Set();
    for (const name of (authorNames || [])) {
        if (name != null && String(name).trim() !== '') {
            uniqueKeys.add(normalizeAuthorKey(name));
        }
    }
    if (customOverrides && typeof customOverrides === 'object') {
        for (const k of Object.keys(customOverrides)) {
            if (k && customOverrides[k]) uniqueKeys.add(normalizeAuthorKey(k));
        }
    }

    const sortedKeys = Array.from(uniqueKeys).sort();
    const colorMap = new Map();
    const usedIndices = new Set();
    const paletteLen = AUTHOR_COLOR_PALETTE.length;

    // Pass 1: apply explicit manual overrides first
    for (const key of sortedKeys) {
        const overrideVal = customOverrides?.[key];
        if (!overrideVal) continue;
        const idx = AUTHOR_COLOR_PALETTE.findIndex(
            p => p.hex.toLowerCase() === String(overrideVal).toLowerCase() || p.name === overrideVal
        );
        if (idx !== -1) {
            colorMap.set(key, AUTHOR_COLOR_PALETTE[idx]);
            usedIndices.add(idx);
        }
    }

    // Pass 2: collision-free deterministic allocation for remaining authors
    for (const key of sortedKeys) {
        if (colorMap.has(key)) continue;
        const baseIdx = hashAuthorKey(key) % paletteLen;
        let chosenIdx = baseIdx;
        if (usedIndices.size < paletteLen) {
            for (let step = 0; step < paletteLen; step++) {
                const candidate = (baseIdx + step) % paletteLen;
                if (!usedIndices.has(candidate)) {
                    chosenIdx = candidate;
                    break;
                }
            }
        }
        usedIndices.add(chosenIdx);
        colorMap.set(key, AUTHOR_COLOR_PALETTE[chosenIdx]);
    }

    return colorMap;
};

export const resolveAuthorColor = (authorName, authorColorMap = null) => {
    const key = normalizeAuthorKey(authorName);
    if (authorColorMap instanceof Map && authorColorMap.has(key)) {
        return authorColorMap.get(key);
    }
    if (authorColorMap && typeof authorColorMap === 'object' && authorColorMap[key]) {
        return authorColorMap[key];
    }
    return getAuthorColor(authorName);
};

export const escapeHtml = (str) => {
    if (str === null || str === undefined) return '';
    return String(str)
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&#039;');
};

export const parseTimestampToSeconds = (timeStr) => {
    if (typeof timeStr === 'number') {
        return isNaN(timeStr) ? 0 : timeStr;
    }
    if (!timeStr || typeof timeStr !== 'string') {
        return 0;
    }
    const clean = timeStr.trim().replace(',', '.');
    const parts = clean.split(':');
    if (parts.length === 3) {
        const hours = parseFloat(parts[0]);
        const minutes = parseFloat(parts[1]);
        const seconds = parseFloat(parts[2]);
        if (isNaN(hours) || isNaN(minutes) || isNaN(seconds)) return 0;
        return hours * 3600 + minutes * 60 + seconds;
    } else if (parts.length === 2) {
        const minutes = parseFloat(parts[0]);
        const seconds = parseFloat(parts[1]);
        if (isNaN(minutes) || isNaN(seconds)) return 0;
        return minutes * 60 + seconds;
    } else if (parts.length === 1) {
        const sec = parseFloat(parts[0]);
        return isNaN(sec) ? 0 : sec;
    }
    return 0;
};

export const formatTime = (seconds) => {
    const m = Math.floor(seconds / 60).toString().padStart(2, '0');
    const s = Math.floor(seconds % 60).toString().padStart(2, '0');
    const ms = Math.floor((seconds % 1) * 10).toString();
    return `${m}:${s}.${ms}`;
};

export const formatCommentTime = (isoString) => {
    if (!isoString) return '';
    try {
        const d = new Date(isoString);
        return d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }) + ' ' + d.toLocaleDateString([], { day: 'numeric', month: 'short' });
    } catch {
        return '';
    }
};

export const uint8ArrayToBase64 = (bytes) => {
    let binary = '';
    const len = bytes.byteLength;
    for (let i = 0; i < len; i++) {
        binary += String.fromCharCode(bytes[i]);
    }
    return btoa(binary);
};

export const base64ToUint8Array = (base64) => {
    const binaryString = atob(base64);
    const len = binaryString.length;
    const bytes = new Uint8Array(len);
    for (let i = 0; i < len; i++) {
        bytes[i] = binaryString.charCodeAt(i);
    }
    return bytes;
};

export const compressStringToBase64 = async (str) => {
    if (typeof CompressionStream === 'undefined' || typeof Blob === 'undefined' || typeof Response === 'undefined') {
        return { data: str, encoding: 'plain' };
    }
    try {
        const stream = new Blob([str]).stream().pipeThrough(new CompressionStream('gzip'));
        const buf = await new Response(stream).arrayBuffer();
        return { data: uint8ArrayToBase64(new Uint8Array(buf)), encoding: 'gzip' };
    } catch (err) {
        console.warn('Gzip compression unavailable, falling back to plain:', err);
        return { data: str, encoding: 'plain' };
    }
};

export const decompressBase64ToString = async (data, encoding = 'plain') => {
    if (encoding !== 'gzip') return data;
    if (typeof DecompressionStream === 'undefined' || typeof Blob === 'undefined' || typeof Response === 'undefined') {
        throw new Error('Browser does not support DecompressionStream for gzip.');
    }
    const bytes = base64ToUint8Array(data);
    const stream = new Blob([bytes]).stream().pipeThrough(new DecompressionStream('gzip'));
    return await new Response(stream).text();
};

export const generateId = (prefix = 'id') => {
    return prefix + '_' + Date.now() + '_' + Math.random().toString(36).substring(2, 8);
};

export const downloadBlob = (blob, filename) => {
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = filename;
    a.click();
    URL.revokeObjectURL(url);
};

export const copyToClipboard = async (text) => {
    if (navigator.clipboard && navigator.clipboard.writeText) {
        await navigator.clipboard.writeText(text);
    } else {
        const textarea = document.createElement('textarea');
        textarea.value = text;
        textarea.style.position = 'fixed';
        textarea.style.opacity = '0';
        document.body.appendChild(textarea);
        textarea.select();
        document.execCommand('copy');
        document.body.removeChild(textarea);
    }
};

export const debounce = (fn, delay = 200) => {
    let timer = null;
    return (...args) => {
        clearTimeout(timer);
        timer = setTimeout(() => fn(...args), delay);
    };
};


export const mergeCommentsData = (yCommentsMap, incomingCommentsArray) => {
    if (!yCommentsMap || !Array.isArray(incomingCommentsArray)) return;

    incomingCommentsArray.forEach(incoming => {
        if (!incoming || !incoming.id) return;
        const existing = yCommentsMap.get(incoming.id);

        if (!existing) {
            yCommentsMap.set(incoming.id, incoming);
        } else {
            const existingReplies = Array.isArray(existing.replies) ? existing.replies : [];
            const incomingReplies = Array.isArray(incoming.replies) ? incoming.replies : [];

            const repliesMap = new Map();
            existingReplies.forEach(r => {
                if (r && r.id) repliesMap.set(r.id, r);
            });
            incomingReplies.forEach(r => {
                if (!r || !r.id) return;
                if (!repliesMap.has(r.id)) {
                    repliesMap.set(r.id, r);
                } else {
                    const prev = repliesMap.get(r.id);
                    const prevTime = new Date(prev.updatedAt || prev.createdAt || 0).getTime();
                    const currTime = new Date(r.updatedAt || r.createdAt || 0).getTime();
                    if (currTime >= prevTime) {
                        repliesMap.set(r.id, { ...prev, ...r });
                    }
                }
            });

            const mergedReplies = Array.from(repliesMap.values()).sort(
                (a, b) => new Date(a.createdAt || 0) - new Date(b.createdAt || 0)
            );

            const existingTime = new Date(existing.updatedAt || existing.createdAt || 0).getTime();
            const incomingTime = new Date(incoming.updatedAt || incoming.createdAt || 0).getTime();
            const useIncoming = incomingTime >= existingTime;

            const mergedComment = {
                ...existing,
                ...incoming,
                text: useIncoming ? (incoming.text !== undefined ? incoming.text : existing.text) : existing.text,
                updatedAt: useIncoming ? (incoming.updatedAt || existing.updatedAt) : existing.updatedAt,
                replies: mergedReplies
            };

            yCommentsMap.set(incoming.id, mergedComment);
        }
    });
};


export const createCommentAtSelection = ({ editor, userName = 'Anonymous', yComments }) => {
    if (!editor) return null;
    const { from, to, empty } = editor.state.selection;
    if (empty || from >= to) return null;

    const quote = editor.state.doc.textBetween(from, to, ' ').trim().slice(0, 150);
    const commentId = generateId('c');

    editor.chain().focus().setMark('comment', { commentId }).run();

    const authorName = (typeof userName === 'function' ? userName() : userName) || 'Anonymous';
    const newComment = {
        id: commentId,
        author: authorName.trim() || 'Anonymous',
        text: '',
        quote: quote,
        createdAt: new Date().toISOString(),
        updatedAt: new Date().toISOString(),
        replies: []
    };

    if (yComments) {
        yComments.set(commentId, newComment);
    }

    return newComment;
};

export const deleteCommentMarkAndData = ({ editor, yComments, commentId }) => {
    if (editor) {
        editor.commands.command(({ tr, dispatch }) => {
            if (dispatch) {
                tr.doc.descendants((node, pos) => {
                    if (!node.marks || node.marks.length === 0) return;
                    node.marks.forEach(mark => {
                        if (mark.type.name === 'comment' && mark.attrs.commentId === commentId) {
                            tr.removeMark(pos, pos + node.nodeSize, mark);
                        }
                    });
                });
            }
            return true;
        });
    }

    if (yComments) {
        yComments.delete(commentId);
    }
};

export const saveCommentText = ({ yComments, commentId, text, onDelete }) => {
    if (!yComments) return;
    const existing = yComments.get(commentId);
    if (!existing) return;

    const trimmed = (text || '').trim();
    if (!trimmed && (!existing.replies || existing.replies.length === 0)) {
        if (onDelete) onDelete(commentId);
        return;
    }

    yComments.set(commentId, {
        ...existing,
        text: trimmed,
        updatedAt: new Date().toISOString()
    });
};

export const addCommentReply = ({ yComments, commentId, author = 'Anonymous', text }) => {
    const trimmed = (text || '').trim();
    if (!trimmed || !yComments) return null;

    const existing = yComments.get(commentId);
    if (!existing) return null;

    const replies = Array.isArray(existing.replies) ? [...existing.replies] : [];
    const authorName = (typeof author === 'function' ? author() : author) || 'Anonymous';
    const newReply = {
        id: generateId('r'),
        author: authorName.trim() || 'Anonymous',
        text: trimmed,
        createdAt: new Date().toISOString()
    };
    replies.push(newReply);

    yComments.set(commentId, {
        ...existing,
        replies,
        updatedAt: new Date().toISOString()
    });
    return newReply;
};

export const deleteCommentReply = ({ yComments, commentId, replyId }) => {
    if (!yComments) return;
    const existing = yComments.get(commentId);
    if (!existing || !Array.isArray(existing.replies)) return;

    const replies = existing.replies.filter(r => r.id !== replyId);
    yComments.set(commentId, {
        ...existing,
        replies,
        updatedAt: new Date().toISOString()
    });
};

export const mergeCommentsIntoThread = ({
    editor,
    ydoc,
    yComments,
    sourceCommentId,
    targetCommentId,
    setInternalFormatting = null
}) => {
    if (!yComments || !sourceCommentId || !targetCommentId || sourceCommentId === targetCommentId) {
        return false;
    }

    const source = yComments.get(sourceCommentId);
    const target = yComments.get(targetCommentId);
    if (!source || !target) return false;

    let updatedTargetQuote = target.quote || '';

    if (editor && editor.state && editor.view && !editor.isDestroyed) {
        const doc = editor.state.doc;
        const sourceSpans = [];
        const targetSpans = [];
        let sourceMin = Infinity;
        let sourceMax = -Infinity;
        let targetMin = Infinity;
        let targetMax = -Infinity;

        doc.descendants((node, pos) => {
            if (!node.isText || !node.marks || node.marks.length === 0) return;
            const endPos = pos + node.nodeSize;
            for (const m of node.marks) {
                if (m.type.name !== 'comment') continue;
                if (m.attrs?.commentId === sourceCommentId) {
                    sourceSpans.push({ from: pos, to: endPos, mark: m });
                    if (pos < sourceMin) sourceMin = pos;
                    if (endPos > sourceMax) sourceMax = endPos;
                } else if (m.attrs?.commentId === targetCommentId) {
                    targetSpans.push({ from: pos, to: endPos, mark: m });
                    if (pos < targetMin) targetMin = pos;
                    if (endPos > targetMax) targetMax = endPos;
                }
            }
        });

        const spansOverlapOrTouch =
            sourceSpans.length > 0 &&
            targetSpans.length > 0 &&
            sourceMin <= targetMax + 1 &&
            targetMin <= sourceMax + 1;

        if (sourceSpans.length > 0) {
            if (setInternalFormatting) setInternalFormatting(true);
            try {
                const tr = editor.state.tr;
                const commentMarkType = editor.state.schema.marks.comment;
                for (const sp of sourceSpans) {
                    tr.removeMark(sp.from, sp.to, sp.mark);
                    if (spansOverlapOrTouch && commentMarkType) {
                        tr.addMark(sp.from, sp.to, commentMarkType.create({ commentId: targetCommentId }));
                    }
                }
                editor.view.dispatch(tr);

                if (spansOverlapOrTouch) {
                    const unionFrom = Math.min(sourceMin, targetMin);
                    const unionTo = Math.max(sourceMax, targetMax);
                    if (unionFrom < unionTo && unionFrom >= 0 && unionTo <= editor.state.doc.content.size) {
                        const combinedQuote = editor.state.doc.textBetween(unionFrom, unionTo, ' ').trim().slice(0, 150);
                        if (combinedQuote) updatedTargetQuote = combinedQuote;
                    }
                }
            } finally {
                if (setInternalFormatting) setInternalFormatting(false);
            }
        }
    }

    const applyYjsUpdate = () => {
        const mergedReplies = Array.isArray(target.replies) ? target.replies.map(r => ({ ...r })) : [];
        const srcQuote = (source.quote || '').trim();
        const tgtQuote = (target.quote || '').trim();
        const keepMergedQuote = Boolean(srcQuote && srcQuote.toLowerCase() !== tgtQuote.toLowerCase());

        const sourceText = (source.text || '').trim();
        const sourceReplies = Array.isArray(source.replies) ? source.replies : [];

        if (sourceText || sourceReplies.length === 0) {
            const convertedReply = {
                id: generateId('r'),
                author: (source.author || 'Anonymous').trim() || 'Anonymous',
                text: sourceText || '—',
                createdAt: source.createdAt || new Date().toISOString()
            };
            if (keepMergedQuote) {
                convertedReply.mergedQuote = srcQuote;
            }
            mergedReplies.push(convertedReply);
        }

        for (const r of sourceReplies) {
            if (!r) continue;
            if (!mergedReplies.some(existing => existing.id === r.id)) {
                mergedReplies.push({ ...r });
            }
        }

        mergedReplies.sort((a, b) => new Date(a.createdAt || 0) - new Date(b.createdAt || 0));

        yComments.set(targetCommentId, {
            ...target,
            quote: updatedTargetQuote,
            replies: mergedReplies,
            updatedAt: new Date().toISOString()
        });
        yComments.delete(sourceCommentId);
    };

    if (ydoc && typeof ydoc.transact === 'function') {
        ydoc.transact(applyYjsUpdate);
    } else {
        applyYjsUpdate();
    }

    return true;
};
