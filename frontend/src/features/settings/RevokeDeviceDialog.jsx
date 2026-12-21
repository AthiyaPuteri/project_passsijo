import { useId } from 'react';
import { Button, ModalFrame } from '../../components/index.js';

/**
 * The confirmation before a device is removed (FigCraft s31 "Keluarkan perangkat", decision K4): it names the device, says what happens, and sends nothing itself: "Keluarkan perangkat" only calls `onConfirm`. Escape and "Batal" call `onClose`.
 * @param {{ device: { id: number, name: string, typeLabel: string }, onConfirm: () => void, onClose: () => void, returnFocusId?: string }} props
 */
export function RevokeDeviceDialog({ device, onConfirm, onClose, returnFocusId }) {
  const titleId = useId();
  const descriptionId = useId();
  return (
    <ModalFrame labelledBy={titleId} describedBy={descriptionId} returnFocusId={returnFocusId} onClose={onClose}>
      <h2 id={titleId} tabIndex={-1} className="text-section font-bold text-ink">Keluarkan perangkat ini?</h2>
      <p id={descriptionId} className="text-body text-ink-2">
        <span className="font-bold text-ink">{device.name}</span> ({device.typeLabel}) akan dikeluarkan dari akun Anda. Sesinya berakhir dan perangkat itu harus masuk lagi dengan kode verifikasi. Tindakan ini tidak dapat dibatalkan dari sini.
      </p>
      <div className="flex flex-wrap justify-end gap-3">
        <Button variant="secondary" onClick={onClose}>Batal</Button>
        <Button onClick={onConfirm}>Keluarkan perangkat</Button>
      </div>
    </ModalFrame>
  );
}
