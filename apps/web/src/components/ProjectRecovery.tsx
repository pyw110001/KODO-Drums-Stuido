import { useEffect, useId, useRef, useState, type ReactNode } from 'react';
import { ArchiveRestore, History, RotateCcw, Trash2, X } from 'lucide-react';
import type { DrumScoreJSON, ProjectRecord, ScoreVersionInfo, TrashedProjectInfo } from '@kodo/shared/catalog';
import { kodoApi } from '../lib/api';
import { discardDraft, draftKey, readDraft, type DraftStatus, type ScoreDraft } from '../lib/projectDrafts';
import { useI18n } from '../lib/i18n';
import './projectRecovery.css';

function timestamp(time: string, locale: string) {
  return new Date(time).toLocaleString(locale === 'en' ? 'en-US' : 'zh-CN', {
    month: 'short', day: 'numeric', year: 'numeric', hour: '2-digit', minute: '2-digit', second: '2-digit',
  });
}

function RecoveryDialog({ title, description, children, close, busy }: {
  title: string; description: string; children: ReactNode; close: () => void; busy?: boolean;
}) {
  const ref = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  const { tx } = useI18n();
  useEffect(() => {
    const element = ref.current!;
    element.showModal();
    return () => element.close();
  }, []);
  return (
    <dialog className="recovery" ref={ref} role="dialog" aria-modal="true" aria-labelledby={titleId}
      onCancel={event => { event.preventDefault(); if (!busy) close(); }}>
      <header>
        <h2 id={titleId}>{title}</h2>
        <button type="button" aria-label={tx('关闭', 'Close')} disabled={busy} onClick={close}><X /></button>
      </header>
      <p>{description}</p>
      {children}
    </dialog>
  );
}

function RecoveryList<T extends { id: string }>({ load, apply, describe, action, empty, close, title, description }: {
  load: (signal: AbortSignal) => Promise<T[]>;
  apply: (item: T) => Promise<void>;
  describe: (item: T) => ReactNode;
  action: string; empty: string; close: () => void; title: string; description: string;
}) {
  const { tx } = useI18n();
  const [items, setItems] = useState<T[]>();
  const [retry, setRetry] = useState(0);
  const [error, setError] = useState(false);
  const [busy, setBusy] = useState('');
  const loadRef = useRef(load);
  loadRef.current = load;
  useEffect(() => {
    const controller = new AbortController();
    setError(false);
    loadRef.current(controller.signal)
      .then(list => { if (!controller.signal.aborted) setItems(list); })
      .catch(() => { if (!controller.signal.aborted) setError(true); });
    return () => controller.abort();
  }, [retry]);
  return (
    <RecoveryDialog title={title} description={description} busy={!!busy} close={close}>
      {error && (
        <div className="recovery-status" role="alert">
          {tx('操作失败，原有内容已保留。', 'Could not complete the action. Nothing was changed.')}
          <button type="button" onClick={() => setRetry(v => v + 1)}>{tx('重试', 'Retry')}</button>
        </div>
      )}
      {!error && !items && <div className="recovery-status" role="status">{tx('正在加载…', 'Loading…')}</div>}
      {items && !items.length && <div className="recovery-status">{empty}</div>}
      <ul>
        {items?.map(item => (
          <li key={item.id}>
            <div>{describe(item)}</div>
            <button type="button" disabled={!!busy} onClick={async () => {
              setBusy(item.id);
              setError(false);
              try { await apply(item); close(); }
              catch { setError(true); setBusy(''); }
            }}><RotateCcw />{busy === item.id ? tx('恢复中…', 'Restoring…') : action}</button>
          </li>
        ))}
      </ul>
    </RecoveryDialog>
  );
}

export function ProjectTrash({ standalone, onRestore, onOpenChange }: {
  standalone: boolean;
  onRestore: (id: string) => Promise<void>;
  onOpenChange?: (open: boolean) => void;
}) {
  const { tx, locale } = useI18n();
  const [open, setOpen] = useState(false);
  const toggle = (value: boolean) => { setOpen(value); onOpenChange?.(value); };
  const title = tx('回收站', 'Trash');
  return (
    <>
      <button type="button" className="hub-btn hub-trash" aria-label={title} title={title} onClick={() => toggle(true)}>
        <ArchiveRestore /><span>{title}</span>
      </button>
      {open && (
        <RecoveryList<TrashedProjectInfo>
          load={signal => kodoApi.listTrash(signal)}
          title={title}
          description={standalone ? tx('独立预览的回收站仅在当前页面有效。', 'Standalone trash is available for this session only.')
            : tx('恢复时会保留鼓谱、原曲关联、场景和历史版本。', 'Restoring keeps the score, audio link, scene and version history.')}
          action={tx('恢复工程', 'Restore project')}
          empty={tx('回收站为空', 'Trash is empty')}
          apply={item => onRestore(item.id)}
          close={() => toggle(false)}
          describe={item => (
            <>
              <strong>{item.name}</strong>
              <small>{item.totalMeasures} {tx('小节', 'bars')} · {tx('移除于', 'Removed')} {timestamp(item.deletedAt, locale)}</small>
            </>
          )}
        />
      )}
    </>
  );
}

export function ScoreRecovery({ project, status, standalone, disabled, apply, leave }: {
  project: ProjectRecord;
  status?: DraftStatus;
  standalone: boolean;
  disabled: boolean;
  apply: (score: DrumScoreJSON, recovered?: ScoreDraft) => void;
  leave: () => void;
}) {
  const { tx, locale } = useI18n();
  const [history, setHistory] = useState(false);
  const [draft, setDraft] = useState<ScoreDraft>();
  const [readError, setReadError] = useState(false);
  const [discarding, setDiscarding] = useState(false);
  const initial = useRef(status ? undefined : project);
  useEffect(() => {
    const saved = initial.current;
    if (!saved || status || saved.score !== project.score) return;
    let closed = false;
    readDraft(draftKey(saved, standalone), saved.score).then(found => {
      if (!closed) setDraft(found);
    }).catch(() => { if (!closed) setReadError(true); });
    return () => { closed = true; };
  }, [standalone, status, project.score]);

  const title = tx('历史版本', 'Versions');
  const versionDescription = standalone
    ? tx('独立预览仅保存浏览器草稿，连接本地服务后可查看正式版本。', 'Standalone preview keeps browser drafts only. Connect to the server for saved versions.')
    : tx('保留最近 10 个旧版鼓谱。恢复后可试听或撤销，保存谱面后正式生效。', 'The last 10 previous scores are kept. Audition or undo a restored version before saving.');
  return (
    <>
      <button type="button" className="score-versions" aria-label={title} title={title} disabled={disabled}
        onClick={() => setHistory(true)}><History /><span>{title}</span></button>
      {readError && !draft && !status && <span className="text-xs text-amber-300">{tx('草稿存储不可用', 'Draft storage unavailable')}</span>}
      {history && (
        <RecoveryList<ScoreVersionInfo>
          title={title} description={versionDescription}
          load={signal => kodoApi.listScoreVersions(project.id, signal)}
          close={() => setHistory(false)}
          action={tx('恢复此版', 'Restore')}
          empty={tx('暂无历史版本', 'No previous versions')}
          apply={async item => apply(await kodoApi.getScoreVersion(project.id, item.id))}
          describe={item => (
            <>
              <strong>{timestamp(item.savedAt, locale)}</strong>
              <small>{item.bpm} BPM · {item.totalMeasures} {tx('小节', 'bars')} · {item.hitCount} {tx('鼓点', 'hits')}</small>
            </>
          )}
        />
      )}
      {draft && !status && (
        <RecoveryDialog title={tx('发现未保存的草稿', 'Recover unsaved draft')}
          description={tx('此浏览器保存了一份不同的鼓谱。恢复后可撤销，正式版本会保留到你再次保存。', 'This browser has a different score. Restore it to the editor first. Your saved score will stay intact.')}
          close={leave} busy={discarding}>
          <div className="recovery-draft">
            <strong>{draft.score.meta.title || project.name}</strong>
            <small>{timestamp(draft.savedAt, locale)} · {draft.score.meta.bpm} BPM · {draft.score.hits.length} {tx('鼓点', 'hits')}</small>
          </div>
          {readError && <p role="alert">{tx('未能移除草稿，请重试。', 'Could not remove the draft. Please retry.')}</p>}
          <footer>
            <button type="button" disabled={discarding} onClick={async () => {
              setDiscarding(true);
              try { await discardDraft(draft); setDraft(undefined); }
              catch { setReadError(true); }
              finally { setDiscarding(false); }
            }}><Trash2 />{tx('丢弃草稿', 'Discard')}</button>
            <button type="button" disabled={discarding} onClick={() => {
              apply(draft.score, draft);
              setDraft(undefined);
            }}><RotateCcw />{tx('恢复草稿', 'Recover draft')}</button>
          </footer>
        </RecoveryDialog>
      )}
    </>
  );
}
