import { useEffect, useRef, useState } from 'react';
import { downloadBlob } from '../../services/download.js';
import { getCommunityApi } from '../../services/readTransport.js';
import { useAuthStore } from '../../stores/useAuthStore.js';

const EXTENSION = { 'application/pdf': 'pdf', 'image/png': 'png', 'image/jpeg': 'jpg', 'image/webp': 'webp' };
const generationNow = () => useAuthStore.getState().generation;

/**
 * Saves one file of a post at a time (GET /posts/{id}/attachments/{attachmentId}). It is a file of another customer, so it is only ever saved, under a name of our own: never opened or shown here.
 * A file that arrives after the sign-in changed or the post went away is not saved.
 * @returns {{ busy: number | null, failed: number | null, save: (attachmentId: number) => Promise<void> }}
 */
export function usePostFile(postId) {
  const [state, setState] = useState({ busy: null, failed: null });
  const controller = useRef(null);
  useEffect(() => () => controller.current?.abort(), []);

  const save = async (attachmentId) => {
    if (state.busy !== null) return;
    const generation = generationNow();
    const abort = new AbortController();
    controller.current = abort;
    const gone = () => abort.signal.aborted || generationNow() !== generation;
    setState({ busy: attachmentId, failed: null });
    try {
      const blob = await getCommunityApi().getFile({ postId, attachmentId, signal: abort.signal });
      if (gone()) return;
      downloadBlob(blob, { filename: `BIONS-lampiran-${attachmentId}.${EXTENSION[blob.type.split(';')[0].trim().toLowerCase()]}` });
      setState({ busy: null, failed: null });
    } catch {
      if (!gone()) setState({ busy: null, failed: attachmentId });
    }
  };
  return { ...state, save };
}
