// مرفقات المهمة: تصوير المعاملة بالكاميرا، أو إرفاق صورة أو ملف PDF.
// الصورة تُصغّر على الجهاز، وكل شيء يُحفظ في قاعدة الجهاز.

import { useEffect, useMemo, useRef, useState } from 'preact/hooks';
import { isImage, isPdf, prepareImage } from '../lib/images';
import { useLive } from '../lib/live';
import { addAttachment, attachmentsFor, MAX_ATTACHMENT_BYTES, removeAttachment, type AttachmentOwner } from '../lib/taskStore';
import { formatBytes } from '../lib/text';
import type { Attachment } from '../lib/types';
import { confirmDialog, toast } from '../ui';
import { Icon } from './Icon';
import { Sheet } from './Overlays';

function useObjectURL(blob: Blob | undefined): string | undefined {
  const url = useMemo(() => (blob ? URL.createObjectURL(blob) : undefined), [blob]);
  useEffect(() => () => url && URL.revokeObjectURL(url), [url]);
  return url;
}

function Thumb({ att, onOpen }: { att: Attachment; onOpen: () => void }) {
  const url = useObjectURL(isImage(att.mime) ? att.blob : undefined);
  return (
    <button type="button" class="att" onClick={onOpen} aria-label={'فتح المرفق ' + att.name}>
      {url ? (
        <img src={url} alt="" />
      ) : (
        <span class="att-file">
          <Icon name="file" />
          <span>{isPdf(att.mime) ? 'PDF' : 'ملف'}</span>
        </span>
      )}
      <span class="att-name">{att.name}</span>
    </button>
  );
}

function Viewer({ att, onClose }: { att: Attachment; onClose: () => void }) {
  const url = useObjectURL(att.blob);
  const file = useMemo(() => new File([att.blob], att.name, { type: att.mime }), [att]);
  const canShare = typeof navigator.canShare === 'function' && navigator.canShare({ files: [file] });

  const share = async () => {
    try {
      await navigator.share({ files: [file], title: att.name });
    } catch {
      // أغلق المدير قائمة المشاركة
    }
  };
  const del = async () => {
    const ok = await confirmDialog({ title: 'حذف المرفق؟', message: att.name, confirmText: 'حذف', danger: true });
    if (!ok) return;
    await removeAttachment(att);
    toast('حُذف المرفق');
    onClose();
  };

  return (
    <Sheet title={att.name} onClose={onClose}>
      <div class="viewer">
        {isImage(att.mime) && url ? (
          <img src={url} alt={att.name} />
        ) : (
          <div class="empty">
            <Icon name="file" />
            <strong>{isPdf(att.mime) ? 'ملف PDF' : 'ملف'}</strong>
            {formatBytes(att.size)}
          </div>
        )}
        <div class="btn-row">
          <a class="btn secondary" href={url} download={att.name}>
            <Icon name="download" />
            {isImage(att.mime) ? 'حفظ' : 'فتح'}
          </a>
          {canShare && (
            <button type="button" class="btn secondary" onClick={share}>
              <Icon name="share" />
              مشاركة
            </button>
          )}
        </div>
        <button type="button" class="btn danger" onClick={del}>
          <Icon name="trash" />
          حذف المرفق
        </button>
      </div>
    </Sheet>
  );
}

/** قسم المرفقات. ownerId قد يكون معرّف مهمة أو موعد لم يُحفظ بعد. */
export function Attachments({ ownerId, ownerType = 'task' }: { ownerId: string; ownerType?: AttachmentOwner }) {
  const list = useLive(() => attachmentsFor(ownerId), ['attachments'], [ownerId]);
  const [open, setOpen] = useState<Attachment | null>(null);
  const [busy, setBusy] = useState(false);
  const camRef = useRef<HTMLInputElement>(null);
  const fileRef = useRef<HTMLInputElement>(null);

  const onFiles = async (input: HTMLInputElement) => {
    const files = [...(input.files ?? [])];
    input.value = '';
    if (!files.length) return;
    setBusy(true);
    let added = 0;
    try {
      for (const f of files) {
        if (!isImage(f.type) && !isPdf(f.type)) {
          toast('يُقبل التصوير والصور وملفات PDF فقط', 'error');
          continue;
        }
        const { blob, name } = await prepareImage(f);
        if (blob.size > MAX_ATTACHMENT_BYTES) {
          toast(`«${f.name}» أكبر من ٢٥ ميغابايت`, 'error');
          continue;
        }
        await addAttachment(ownerId, blob, name, ownerType);
        added++;
      }
      if (added) toast(added === 1 ? 'أُضيف المرفق' : 'أُضيفت المرفقات');
    } catch {
      toast('تعذّر حفظ المرفق. قد تكون مساحة الجهاز ممتلئة.', 'error');
    } finally {
      setBusy(false);
    }
  };

  // إن حُذف المرفق المفتوح من مكان آخر
  const current = open && list?.find((a) => a.id === open.id);

  return (
    <div class="atts">
      {list && list.length > 0 && (
        <div class="att-grid">
          {list.map((a) => (
            <Thumb key={a.id} att={a} onOpen={() => setOpen(a)} />
          ))}
        </div>
      )}
      <div class="btn-row">
        <button type="button" class="btn secondary" disabled={busy} onClick={() => camRef.current?.click()}>
          <Icon name="camera" />
          تصوير
        </button>
        <button type="button" class="btn secondary" disabled={busy} onClick={() => fileRef.current?.click()}>
          <Icon name="paperclip" />
          إرفاق ملف
        </button>
      </div>
      <input
        ref={camRef}
        id={'cam-' + ownerId}
        type="file"
        accept="image/*"
        capture="environment"
        hidden
        onChange={(e) => onFiles(e.currentTarget)}
      />
      <input
        ref={fileRef}
        id={'file-' + ownerId}
        type="file"
        accept="image/*,application/pdf"
        multiple
        hidden
        onChange={(e) => onFiles(e.currentTarget)}
      />
      {busy && <span class="field-hint">جارٍ حفظ المرفق…</span>}
      {current && <Viewer att={current} onClose={() => setOpen(null)} />}
    </div>
  );
}
