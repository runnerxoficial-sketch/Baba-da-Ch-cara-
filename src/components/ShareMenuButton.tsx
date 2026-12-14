import { useEffect, useRef, useState } from 'react';
import { Check, Copy, Image as ImageIcon, MessageSquare, Share2 } from 'lucide-react';
import { ShareImageResult } from '../utils/compartilharImagem';

interface ShareMenuButtonProps {
  label?: string;
  compact?: boolean;
  disabledReason?: string;
  onShareImage: () => Promise<ShareImageResult | void>;
  onShareText: () => Promise<{ shared?: boolean; copied?: boolean } | void>;
  onCopyText: () => Promise<boolean | void>;
}

export function ShareMenuButton({
  label = 'Compartilhar',
  compact = false,
  disabledReason,
  onShareImage,
  onShareText,
  onCopyText,
}: ShareMenuButtonProps) {
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState<'image' | 'text' | 'copy' | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);
  const containerRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!open) return;
    const onPointerDown = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    document.addEventListener('mousedown', onPointerDown);
    document.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('mousedown', onPointerDown);
      document.removeEventListener('keydown', onKeyDown);
    };
  }, [open]);

  const showNotice = (msg: string) => {
    setFeedback(msg);
    window.setTimeout(() => setFeedback((curr) => (curr === msg ? null : curr)), 2800);
  };

  const handleAction = async (kind: 'image' | 'text' | 'copy') => {
    if (disabledReason || busy) return;
    setBusy(kind);
    try {
      if (kind === 'image') {
        const res = await onShareImage();
        if (res && res.cancelled) {
          return;
        }
        showNotice(res?.shared ? 'Imagem compartilhada!' : 'Imagem PNG salva!');
      } else if (kind === 'text') {
        const res = await onShareText();
        if (res?.shared) {
          showNotice('Texto compartilhado!');
        } else if (res?.copied) {
          showNotice('Texto copiado para WhatsApp!');
        }
      } else {
        const ok = await onCopyText();
        showNotice(ok === false ? 'Não foi possível copiar.' : 'Texto copiado!');
      }
      setOpen(false);
    } finally {
      setBusy(null);
    }
  };

  return (
    <div ref={containerRef} className="relative inline-flex items-center gap-1.5">
      {feedback && (
        <span className="text-[11px] font-bold text-[#65A30D] dark:text-[#A3E635] inline-flex items-center gap-1">
          <Check className="w-3.5 h-3.5 shrink-0" />
          <span>{feedback}</span>
        </span>
      )}

      <button
        type="button"
        disabled={Boolean(disabledReason)}
        title={disabledReason || label}
        onClick={() => setOpen((prev) => !prev)}
        className={`${
          compact ? 'min-h-[34px] px-2.5 py-1 text-[11px]' : 'min-h-[38px] px-3.5 py-1.5 text-xs'
        } rounded-xl bg-[#A3E635] hover:bg-[#84CC16] text-[#071716] font-extrabold inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-45 disabled:cursor-not-allowed shrink-0 transition-colors`}
      >
        <Share2 className="w-3.5 h-3.5 shrink-0" />
        <span>{label}</span>
      </button>

      {open && !disabledReason && (
        <div
          role="menu"
          className="absolute right-0 top-full mt-1.5 z-40 w-60 rounded-2xl bg-white dark:bg-[#0C2422] border border-slate-200 dark:border-emerald-900/70 shadow-2xl p-1.5 space-y-1"
        >
          <button
            type="button"
            role="menuitem"
            disabled={busy !== null}
            onClick={() => void handleAction('image')}
            className="w-full min-h-[40px] px-3 py-2 rounded-xl hover:bg-[#A3E635]/15 text-left flex items-center gap-2.5 text-xs font-bold text-slate-900 dark:text-white cursor-pointer disabled:opacity-50"
          >
            <ImageIcon className="w-4 h-4 text-[#65A30D] dark:text-[#A3E635] shrink-0" />
            <span>
              {busy === 'image' ? 'Gerando imagem...' : 'Imagem (Instagram / Stories)'}
            </span>
          </button>

          <button
            type="button"
            role="menuitem"
            disabled={busy !== null}
            onClick={() => void handleAction('text')}
            className="w-full min-h-[40px] px-3 py-2 rounded-xl hover:bg-emerald-500/15 text-left flex items-center gap-2.5 text-xs font-bold text-slate-900 dark:text-white cursor-pointer disabled:opacity-50"
          >
            <MessageSquare className="w-4 h-4 text-emerald-500 shrink-0" />
            <span>{busy === 'text' ? 'Abrindo...' : 'Texto (WhatsApp)'}</span>
          </button>

          <button
            type="button"
            role="menuitem"
            disabled={busy !== null}
            onClick={() => void handleAction('copy')}
            className="w-full min-h-[40px] px-3 py-2 rounded-xl hover:bg-slate-100 dark:hover:bg-[#112E2B] text-left flex items-center gap-2.5 text-xs font-bold text-slate-700 dark:text-slate-200 cursor-pointer disabled:opacity-50"
          >
            <Copy className="w-4 h-4 text-slate-400 shrink-0" />
            <span>{busy === 'copy' ? 'Copiando...' : 'Copiar texto'}</span>
          </button>
        </div>
      )}
    </div>
  );
}
