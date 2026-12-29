import { useEffect, useReducer, useRef } from 'react';
import type { DrumScoreJSON, ProjectRecord } from '@kodo/shared/catalog';

export type DraftStatus = 'pending' | 'stored' | 'failed' | 'temporary';
export interface ScoreDraft {
  key: string;
  savedAt: string;
  score: DrumScoreJSON;
  writer: string;
}

let connection: Promise<IDBDatabase> | undefined;
const writer = Array.from(crypto.getRandomValues(new Uint32Array(3))).join('-');

function database(): Promise<IDBDatabase> {
  if (!connection) {
    connection = new Promise<IDBDatabase>((resolve, reject) => {
      const request = indexedDB.open('kodo.recovery', 1);
      request.onupgradeneeded = () => request.result.createObjectStore('drafts', { keyPath: 'key' });
      request.onerror = () => reject(request.error);
      request.onblocked = () => reject(new Error('Draft storage blocked'));
      request.onsuccess = () => {
        const db = request.result;
        db.onversionchange = () => { db.close(); connection = undefined; };
        resolve(db);
      };
    }).catch(error => { connection = undefined; throw error; });
  }
  return connection;
}

// Use an atomic read/compare/write for removal so a delayed save response in
// one tab cannot erase a newer recovery point from another tab.
async function access(key: string, change?: ScoreDraft | ((previous: ScoreDraft) => boolean)) {
  const db = await database();
  return new Promise<ScoreDraft | undefined>((resolve, reject) => {
    const tx = db.transaction('drafts', change ? 'readwrite' : 'readonly');
    const store = tx.objectStore('drafts');
    let result: ScoreDraft | undefined;
    tx.oncomplete = () => resolve(result);
    tx.onabort = () => reject(tx.error);
    if (change && typeof change !== 'function') {
      store.put(change);
    } else {
      const request = store.get(key);
      request.onsuccess = () => {
        result = request.result;
        if (result && change?.(result)) store.delete(key);
      };
    }
  });
}

export function draftKey(project: ProjectRecord, standalone: boolean) {
  return JSON.stringify([standalone ? 'local' : project.createdAt, project.id]);
}

export async function readDraft(key: string, saved: DrumScoreJSON) {
  const draft = await access(key);
  if (!draft) return;
  if (JSON.stringify(draft.score) !== JSON.stringify(saved)) return draft;
  await discardDraft(draft);
}

type DraftIdentity = Pick<ScoreDraft, 'writer' | 'savedAt'>;

function matches(draft: ScoreDraft, expected?: DraftIdentity) {
  return draft.writer === expected?.writer && draft.savedAt === expected.savedAt;
}

export function discardDraft(draft: ScoreDraft) {
  return access(draft.key, prev => matches(prev, draft));
}

interface Edit {
  baseline: DrumScoreJSON;
  project: ProjectRecord;
  status?: DraftStatus;
  recovered?: DraftIdentity;
  pendingSince?: number;
  timer?: number;
}

/** The editor can unmount for a stage preview. Keep dirty baselines and
 * outstanding writes above it, but never place drafts in the render queue. */
export function useProjectDrafts(standalone: boolean) {
  const edits = useRef(new Map<string, Edit>()).current;
  const [, updateStatus] = useReducer((n: number) => n + 1, 0);

  function flush(entry: Edit) {
    if (entry.timer === undefined) return;
    clearTimeout(entry.timer);
    entry.timer = undefined;
    const { project } = entry;
    const key = draftKey(project, standalone);
    const finish = (status: DraftStatus) => {
      if (edits.get(project.id) !== entry) return;
      entry.status = status;
      updateStatus();
    };
    if (project.score.audio.originalAudioUrl?.startsWith('blob:')) {
      finish('temporary');
      return;
    }
    void access(key, { key, savedAt: new Date().toISOString(), score: project.score, writer })
      .then(() => finish('stored'), () => finish('failed'));
  }

  function track(project: ProjectRecord, previous: DrumScoreJSON, recovered?: ScoreDraft) {
    const prior = edits.get(project.id);
    clearTimeout(prior?.timer);
    const baseline = prior?.baseline ?? previous;
    const entry: Edit = { project, baseline };
    edits.set(project.id, entry);
    if (project.score === baseline) {
      // Undo or save may happen before the first new write. Retire only
      // this tab's draft or the exact revision restored from another tab.
      if (prior?.status) void access(draftKey(project, standalone),
        d => d.writer === writer || matches(d, prior.recovered)).catch(() => {});
      return;
    }
    if (recovered && recovered.score === project.score) {
      entry.recovered = { writer: recovered.writer, savedAt: recovered.savedAt };
      entry.status = 'stored';
      return;
    }
    entry.recovered = prior?.recovered;
    entry.status = 'pending';
    // A long paint stroke or slider drag should still get a checkpoint.
    const now = performance.now();
    entry.pendingSince = prior?.timer !== undefined ? prior.pendingSince ?? now : now;
    const delay = Math.min(500, Math.max(0, 4000 - (now - entry.pendingSince)));
    entry.timer = window.setTimeout(() => flush(entry), delay);
  }

  function confirm(saved: ProjectRecord) {
    const entry = edits.get(saved.id);
    if (!entry) return;
    // Edits made while a manual save was in flight still need their own draft.
    entry.baseline = saved.score;
    if (entry.project.score !== saved.score && entry.status) return;
    track(entry.project, saved.score);
    updateStatus();
  }

  function forget(id: string) {
    const entry = edits.get(id);
    if (entry) flush(entry);
    edits.delete(id);
  }

  useEffect(() => {
    const flushAll = () => edits.forEach(flush);
    const beforeUnload = (e: BeforeUnloadEvent) => {
      flushAll();
      for (const { status } of edits.values()) {
        if (status && status !== 'stored') {
          e.preventDefault();
          e.returnValue = '';
          return;
        }
      }
    };
    const visibility = () => { if (document.hidden) flushAll(); };
    window.addEventListener('pagehide', flushAll);
    window.addEventListener('beforeunload', beforeUnload);
    document.addEventListener('visibilitychange', visibility);
    return () => {
      window.removeEventListener('pagehide', flushAll);
      window.removeEventListener('beforeunload', beforeUnload);
      document.removeEventListener('visibilitychange', visibility);
      flushAll();
    };
  }, [standalone, edits]);

  return { track, confirm, forget, status: (id: string) => edits.get(id)?.status };
}
