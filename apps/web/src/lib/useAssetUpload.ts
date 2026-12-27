import { useLayoutEffect, useRef, useState } from 'react';
import { kodoApi } from './api';

type Asset = Awaited<ReturnType<typeof kodoApi.uploadAsset>>;

/** Apply an upload only to the initiating project, using its most recent edits. */
export function useAssetUpload(owner: string, apply: (asset: Asset, file: File) => void) {
  const [uploading, setUploading] = useState(false);
  const [failed, setFailed] = useState(false);
  const request = useRef<AbortController | null>(null);
  const latest = useRef(apply);
  useLayoutEffect(() => { latest.current = apply; });
  useLayoutEffect(() => {
    setUploading(false);
    setFailed(false);
    return () => { request.current?.abort(); };
  }, [owner]);

  const upload = async (file: File) => {
    request.current?.abort();
    const controller = new AbortController();
    request.current = controller;
    setUploading(true);
    setFailed(false);
    try {
      const asset = await kodoApi.uploadAsset(file, controller.signal);
      if (!controller.signal.aborted) latest.current(asset, file);
    } catch {
      if (!controller.signal.aborted) setFailed(true);
    } finally {
      if (!controller.signal.aborted) {
        request.current = null;
        setUploading(false);
      }
    }
  };

  return { uploading, failed, upload };
}
