import { useEffect, useRef, useState } from 'react';
import { Calendar, Clock, Lock, Plus, Unlock, Users } from 'lucide-react';
import { VotacaoPrazoConfig } from '../types/club';

export function getStatusPrazoVotacao(
  prazo: VotacaoPrazoConfig | undefined,
  nowMs: number
): { aberta: boolean; expirada: boolean; texto: string } {
  const cfg = prazo || { encerraEm: null, encerrada: false };
  if (cfg.encerrada) {
    return { aberta: false, expirada: false, texto: 'Votação encerrada' };
  }
  if (!cfg.encerraEm) {
    return {
      aberta: true,
      expirada: false,
      texto: 'Aberta até a Direção encerrar',
    };
  }
  const targetMs = Date.parse(cfg.encerraEm);
  if (Number.isNaN(targetMs)) {
    return {
      aberta: true,
      expirada: false,
      texto: 'Aberta até a Direção encerrar',
    };
  }
  const diff = targetMs - nowMs;
  if (diff <= 0) {
    return {
      aberta: false,
      expirada: true,
      texto: 'Prazo encerrado',
    };
  }

  const totalMin = Math.max(1, Math.floor(diff / 60000));
  const days = Math.floor(totalMin / (60 * 24));
  const hours = Math.floor((totalMin % (60 * 24)) / 60);
  const mins = totalMin % 60;

  if (days > 0) {
    return {
      aberta: true,
      expirada: false,
      texto: `Encerra em ${days}d ${hours}h ${mins}min`,
    };
  }
  if (hours > 0) {
    return {
      aberta: true,
      expirada: false,
      texto: `Encerra em ${hours}h ${mins}min`,
    };
  }
  return {
    aberta: true,
    expirada: false,
    texto: `Encerra em ${mins}min`,
  };
}

function toDatetimeLocalValue(iso: string | null): string {
  if (!iso) return '';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(
    d.getHours()
  )}:${pad(d.getMinutes())}`;
}

interface VotacaoPrazoControlsProps {
  titulo?: string;
  prazo: VotacaoPrazoConfig;
  canEdit: boolean;
  canSeeVoteCount: boolean;
  voteCount: number;
  editLabel?: string;
  onChangePrazo: (next: VotacaoPrazoConfig) => void;
  onRequestClose?: () => boolean; // se retornar false, cancela fechamento imediato (ex.: confirmação pendente)
}

export function VotacaoPrazoControls({
  titulo,
  prazo,
  canEdit,
  canSeeVoteCount,
  voteCount,
  editLabel = 'Direção',
  onChangePrazo,
  onRequestClose,
}: VotacaoPrazoControlsProps) {
  const [nowMs, setNowMs] = useState(() => Date.now());
  const dateInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    const id = window.setInterval(() => setNowMs(Date.now()), 15000);
    return () => window.clearInterval(id);
  }, []);

  const status = getStatusPrazoVotacao(prazo, nowMs);

  const addDuration = (msToAdd: number) => {
    const baseMs =
      prazo.encerraEm && Date.parse(prazo.encerraEm) > Date.now()
        ? Date.parse(prazo.encerraEm)
        : Date.now();
    onChangePrazo({
      encerraEm: new Date(baseMs + msToAdd).toISOString(),
      encerrada: false,
    });
  };

  const handleCloseNow = () => {
    if (onRequestClose && !onRequestClose()) return;
    onChangePrazo({
      ...prazo,
      encerrada: true,
    });
  };

  const handleReopen = () => {
    const isPast = prazo.encerraEm ? Date.parse(prazo.encerraEm) <= Date.now() : false;
    onChangePrazo({
      encerraEm: isPast ? null : prazo.encerraEm,
      encerrada: false,
    });
  };

  return (
    <div
      className={`rounded-2xl border p-3.5 space-y-3 ${
        status.aberta
          ? 'bg-[#A3E635]/10 border-[#A3E635]/40'
          : 'bg-amber-500/10 border-amber-500/40'
      }`}
    >
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex items-center gap-2 min-w-0">
          <Clock
            className={`w-4 h-4 shrink-0 ${
              status.aberta ? 'text-[#65A30D] dark:text-[#A3E635]' : 'text-amber-500'
            }`}
          />
          <div className="min-w-0">
            {titulo && (
              <p className="text-[11px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                {titulo}
              </p>
            )}
            <p className="text-xs sm:text-sm font-extrabold text-slate-900 dark:text-white">
              {status.texto}
              {prazo.encerraEm && !prazo.encerrada && (
                <span className="font-normal text-[11px] text-slate-500 dark:text-slate-300 ml-1.5">
                  ({new Date(prazo.encerraEm).toLocaleString('pt-BR', {
                    day: '2-digit',
                    month: '2-digit',
                    hour: '2-digit',
                    minute: '2-digit',
                  })})
                </span>
              )}
            </p>
          </div>
        </div>

        {canSeeVoteCount && (
          <span className="px-2.5 py-1 rounded-full bg-slate-900 dark:bg-[#071716] text-[#A3E635] text-[11px] font-mono font-bold inline-flex items-center gap-1.5 shrink-0">
            <Users className="w-3.5 h-3.5" />
            <span>{voteCount} voto(s)</span>
          </span>
        )}
      </div>

      {canEdit && (
        <div className="pt-2 border-t border-slate-200/70 dark:border-emerald-900/50 space-y-2.5">
          <div className="flex flex-wrap items-end gap-2">
            <div className="flex-1 min-w-[200px]">
              <label className="block text-[11px] font-semibold text-slate-600 dark:text-slate-300 mb-1">
                Encerra em ({editLabel} — vazio = aberta até encerrar)
              </label>
              <input
                ref={dateInputRef}
                type="datetime-local"
                value={toDatetimeLocalValue(prazo.encerraEm)}
                onChange={(e) => {
                  const val = e.target.value;
                  if (!val) {
                    onChangePrazo({ ...prazo, encerraEm: null });
                    return;
                  }
                  const dt = new Date(val);
                  if (!Number.isNaN(dt.getTime())) {
                    onChangePrazo({
                      encerraEm: dt.toISOString(),
                      encerrada: false,
                    });
                  }
                }}
                className="w-full min-h-[40px] px-3 rounded-xl border border-slate-200 dark:border-emerald-900/60 bg-white dark:bg-[#071716] text-xs font-mono text-slate-900 dark:text-white"
              />
            </div>

            <div className="flex flex-wrap items-center gap-1.5">
              <button
                type="button"
                onClick={() => addDuration(60 * 60 * 1000)}
                className="min-h-[38px] px-2.5 py-1.5 rounded-xl bg-white dark:bg-[#071716] border border-slate-200 dark:border-emerald-900/60 text-[11px] font-bold text-slate-800 dark:text-slate-100 inline-flex items-center gap-1 cursor-pointer"
              >
                <Plus className="w-3 h-3 text-[#65A30D] dark:text-[#A3E635]" />
                <span>+1 hora</span>
              </button>
              <button
                type="button"
                onClick={() => addDuration(24 * 60 * 60 * 1000)}
                className="min-h-[38px] px-2.5 py-1.5 rounded-xl bg-white dark:bg-[#071716] border border-slate-200 dark:border-emerald-900/60 text-[11px] font-bold text-slate-800 dark:text-slate-100 inline-flex items-center gap-1 cursor-pointer"
              >
                <Plus className="w-3 h-3 text-[#65A30D] dark:text-[#A3E635]" />
                <span>+1 dia</span>
              </button>
              <button
                type="button"
                onClick={() => addDuration(3 * 24 * 60 * 60 * 1000)}
                className="min-h-[38px] px-2.5 py-1.5 rounded-xl bg-white dark:bg-[#071716] border border-slate-200 dark:border-emerald-900/60 text-[11px] font-bold text-slate-800 dark:text-slate-100 inline-flex items-center gap-1 cursor-pointer"
              >
                <Plus className="w-3 h-3 text-[#65A30D] dark:text-[#A3E635]" />
                <span>+3 dias</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  const el = dateInputRef.current;
                  if (el) {
                    el.focus();
                    if (typeof el.showPicker === 'function') {
                      try {
                        el.showPicker();
                      } catch {
                        // ignore
                      }
                    }
                  }
                }}
                className="min-h-[38px] px-2.5 py-1.5 rounded-xl bg-white dark:bg-[#071716] border border-slate-200 dark:border-emerald-900/60 text-[11px] font-bold text-slate-800 dark:text-slate-100 inline-flex items-center gap-1 cursor-pointer"
              >
                <Calendar className="w-3 h-3 text-sky-500" />
                <span>Escolher data</span>
              </button>
              {prazo.encerraEm && (
                <button
                  type="button"
                  onClick={() => onChangePrazo({ ...prazo, encerraEm: null })}
                  className="min-h-[38px] px-2.5 py-1.5 rounded-xl bg-slate-100 dark:bg-[#112E2B] text-[11px] font-semibold text-slate-600 dark:text-slate-300 cursor-pointer"
                >
                  Sem prazo
                </button>
              )}
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            {status.aberta ? (
              <button
                type="button"
                onClick={handleCloseNow}
                className="min-h-[38px] px-3.5 py-1.5 rounded-xl bg-slate-900 dark:bg-red-500/20 border border-slate-700 dark:border-red-500/40 text-white dark:text-red-300 text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
              >
                <Lock className="w-3.5 h-3.5" />
                <span>Encerrar agora</span>
              </button>
            ) : (
              <button
                type="button"
                onClick={handleReopen}
                className="min-h-[38px] px-3.5 py-1.5 rounded-xl bg-[#A3E635] hover:bg-[#84CC16] text-[#071716] text-xs font-extrabold inline-flex items-center gap-1.5 cursor-pointer"
              >
                <Unlock className="w-3.5 h-3.5" />
                <span>Reabrir votação</span>
              </button>
            )}
            <span className="text-[10px] text-slate-500 dark:text-slate-400">
              Votos já registrados são preservados ao alterar o prazo.
            </span>
          </div>
        </div>
      )}
    </div>
  );
}
