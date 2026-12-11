import { ChangeEvent, useState } from 'react';
import {
  Database,
  Download,
  FileUp,
  Flame,
  RefreshCw,
  RotateCcw,
  Smartphone,
  Star,
  UserRound,
  X,
  Zap,
} from 'lucide-react';
import { FIREBASE_CONSOLE_GUIDE } from '../firebase';
import { ClubStoreState, NivelAcesso } from '../types/club';
import { APP_BUILD_VERSION_LABEL, formatTimeHHMM } from '../utils/rosterRepair';

interface MaisMenuModalProps {
  open: boolean;
  onClose: () => void;
  nivelAcesso: NivelAcesso;
  hasExplicitSession?: boolean;
  store: ClubStoreState;
  onImportBackup: (next: ClubStoreState) => void;
  onResetDemo: () => void;
  onOpenSql: () => void;
  onOpenAuth: () => void;
  onOpenMemorial?: () => void;
  onOpenCopaFacil?: () => void;
  onOpenBabaRapido?: () => void;
  onOpenDiagnostico?: () => void;
  onTriggerPWAInstall: () => Promise<void>;
  pwaInstalled: boolean;
  lastServerUpdatedIso?: string | null;
  onRefreshPublicState?: () => Promise<{ ok: boolean; message: string }>;
}

export function MaisMenuModal({
  open,
  onClose,
  nivelAcesso,
  hasExplicitSession = true,
  store,
  onImportBackup,
  onResetDemo,
  onOpenSql,
  onOpenAuth,
  onOpenMemorial,
  onOpenCopaFacil,
  onOpenBabaRapido,
  onOpenDiagnostico,
  onTriggerPWAInstall,
  pwaInstalled,
  lastServerUpdatedIso,
  onRefreshPublicState,
}: MaisMenuModalProps) {
  const [feedback, setFeedback] = useState('');
  const [showFirebaseGuide, setShowFirebaseGuide] = useState(false);
  const [refreshingServer, setRefreshingServer] = useState(false);

  if (!open) return null;

  const isDirecao = nivelAcesso === 'direcao';

  const handleExportJson = () => {
    const blob = new Blob([JSON.stringify(store, null, 2)], {
      type: 'application/json;charset=utf-8',
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `baba_da_chacara_backup_${new Date().toISOString().slice(0, 10)}.json`;
    a.click();
    URL.revokeObjectURL(url);
    setFeedback('Backup JSON exportado!');
  };

  const handleRestoreJson = async (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    try {
      const text = await file.text();
      const parsed = JSON.parse(text) as ClubStoreState;
      if (!parsed || !parsed.configuracoes || !Array.isArray(parsed.associados)) {
        setFeedback('Arquivo inválido: selecione um backup JSON do Baba da Chácara.');
        return;
      }
      onImportBackup(parsed);
      setFeedback('Backup restaurado com sucesso!');
    } catch {
      setFeedback('Erro ao ler o arquivo JSON.');
    }
  };

  return (
    <div
      className="fixed inset-0 z-[70] flex items-end sm:items-center justify-center bg-black/75 backdrop-blur-sm p-0 sm:p-4"
      role="dialog"
      aria-modal="true"
    >
      <div className="bg-white dark:bg-[#0C2422] border border-slate-200 dark:border-emerald-900/70 rounded-t-3xl sm:rounded-2xl w-full max-w-md max-h-[90vh] overflow-y-auto shadow-2xl">
        <div className="px-5 py-4 border-b border-slate-200 dark:border-emerald-900/60 flex items-center justify-between">
          <div>
            <h3 className="font-display text-base font-bold text-slate-900 dark:text-white">
              {isDirecao ? 'Mais Opções e Sistema' : 'Opções e Acesso'}
            </h3>
            <p className="text-xs text-slate-500 dark:text-slate-400">
              {isDirecao
                ? 'Copa Fácil, backup, banco de dados e aplicativo'
                : 'Aplicativo e entrada para Direção / Súmula'}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="min-h-[38px] min-w-[38px] rounded-xl text-slate-500 hover:bg-slate-100 dark:hover:bg-[#112E2B] flex items-center justify-center cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-5 space-y-2.5">
          <div className="p-3 rounded-2xl bg-slate-50 dark:bg-[#071716]/80 border border-slate-200 dark:border-emerald-900/60 flex items-center justify-between gap-2 text-[11px]">
            <div className="space-y-0.5 min-w-0">
              <p className="font-bold text-slate-800 dark:text-slate-100">
                Dados do servidor de {formatTimeHHMM(lastServerUpdatedIso)}
              </p>
              <p className="text-slate-500 dark:text-slate-400">
                Versão do app: <span className="font-mono">{APP_BUILD_VERSION_LABEL}</span>
              </p>
            </div>
            {onRefreshPublicState && (
              <button
                type="button"
                disabled={refreshingServer}
                onClick={async () => {
                  setRefreshingServer(true);
                  try {
                    const res = await onRefreshPublicState();
                    setFeedback(res.message);
                  } finally {
                    setRefreshingServer(false);
                  }
                }}
                className="min-h-[34px] px-3 py-1.5 rounded-xl bg-[#A3E635]/20 hover:bg-[#A3E635]/30 border border-[#A3E635]/50 text-[#65A30D] dark:text-[#A3E635] text-[11px] font-bold inline-flex items-center gap-1.5 shrink-0 cursor-pointer disabled:opacity-60"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${refreshingServer ? 'animate-spin' : ''}`} />
                <span>{refreshingServer ? 'Atualizando…' : 'Atualizar agora'}</span>
              </button>
            )}
          </div>

          {feedback && (
            <div className="p-3 rounded-xl bg-[#A3E635]/15 border border-[#A3E635]/40 text-xs font-semibold text-emerald-800 dark:text-[#A3E635]">
              {feedback}
            </div>
          )}

          {onOpenMemorial && nivelAcesso !== 'convidado' && (
            <button
              type="button"
              onClick={() => {
                onClose();
                onOpenMemorial();
              }}
              className="w-full min-h-[52px] px-4 py-3 rounded-2xl bg-[#10161B] hover:bg-[#172027] border border-[#C9A227]/45 flex items-center gap-3 text-left cursor-pointer"
            >
              <Star className="w-5 h-5 text-[#D4AF37] shrink-0" />
              <div>
                <div className="text-xs font-extrabold text-white">
                  Memorial · Vinícius &quot;Bolt&quot; Moreira
                </div>
                <div className="text-[11px] text-[#E7D494]/80">
                  Homenagem, Copa Vinícius Moreira e mural de mensagens
                </div>
              </div>
            </button>
          )}

          {isDirecao && onOpenCopaFacil && (
            <button
              type="button"
              onClick={() => {
                onClose();
                onOpenCopaFacil();
              }}
              className="w-full min-h-[52px] px-4 py-3 rounded-2xl bg-[#A3E635]/15 hover:bg-[#A3E635]/25 border border-[#A3E635]/50 flex items-center gap-3 text-left cursor-pointer"
            >
              <RefreshCw className="w-5 h-5 text-[#65A30D] dark:text-[#A3E635] shrink-0" />
              <div>
                <div className="text-xs font-extrabold text-slate-900 dark:text-white">
                  Importar do Copa Fácil
                </div>
                <div className="text-[11px] text-slate-600 dark:text-slate-300">
                  Jogos, rodadas, classificação, artilharia, cartões e penalidades
                </div>
              </div>
            </button>
          )}

          {isDirecao && onOpenBabaRapido && (
            <button
              type="button"
              onClick={() => {
                onClose();
                onOpenBabaRapido();
              }}
              className="w-full min-h-[52px] px-4 py-3 rounded-2xl bg-amber-400/15 hover:bg-amber-400/25 border border-amber-400/50 flex items-center gap-3 text-left cursor-pointer"
            >
              <Zap className="w-5 h-5 text-amber-500 shrink-0" />
              <div>
                <div className="text-xs font-extrabold text-slate-900 dark:text-white">
                  Baba Rápido · 4 Times (Texto / PDF)
                </div>
                <div className="text-[11px] text-slate-600 dark:text-slate-300">
                  Colar ou ler PDF dos times, marcar campeão do dia e lançar gols
                </div>
              </div>
            </button>
          )}

          <button
            type="button"
            onClick={() => {
              onClose();
              onOpenAuth();
            }}
            className="w-full min-h-[48px] px-4 py-3 rounded-2xl bg-slate-50 dark:bg-[#071716]/80 hover:bg-slate-100 dark:hover:bg-[#112E2B] border border-slate-200 dark:border-emerald-900/60 flex items-center gap-3 text-left cursor-pointer"
          >
            <UserRound className="w-5 h-5 text-[#65A30D] dark:text-[#A3E635] shrink-0" />
            <div>
              <div className="text-xs font-bold text-slate-900 dark:text-white">
                {hasExplicitSession ? 'Minha Conta e Senha' : 'Entrar (Direção / Súmula)'}
              </div>
              <div className="text-[11px] text-slate-500 dark:text-slate-400">
                {hasExplicitSession
                  ? 'Alterar senha ou sair da conta'
                  : 'Acesso exclusivo para quem opera súmula e resultados'}
              </div>
            </div>
          </button>

          {!pwaInstalled && (
            <button
              type="button"
              onClick={onTriggerPWAInstall}
              className="w-full min-h-[48px] px-4 py-3 rounded-2xl bg-[#A3E635]/15 hover:bg-[#A3E635]/25 border border-[#A3E635]/50 flex items-center gap-3 text-left cursor-pointer"
            >
              <Smartphone className="w-5 h-5 text-[#65A30D] dark:text-[#A3E635] shrink-0" />
              <div>
                <div className="text-xs font-bold text-slate-900 dark:text-white">
                  Instalar App no Celular (PWA)
                </div>
                <div className="text-[11px] text-slate-600 dark:text-slate-300">
                  Funciona offline na beira do campo
                </div>
              </div>
            </button>
          )}

          {isDirecao && (
            <>
              <div className="grid grid-cols-2 gap-2.5">
                <button
                  type="button"
                  onClick={handleExportJson}
                  className="min-h-[48px] px-3 py-2.5 rounded-2xl bg-slate-50 dark:bg-[#071716]/80 hover:bg-slate-100 dark:hover:bg-[#112E2B] border border-slate-200 dark:border-emerald-900/60 flex items-center justify-center gap-2 text-xs font-bold text-slate-800 dark:text-white cursor-pointer"
                >
                  <Download className="w-4 h-4 text-[#65A30D] dark:text-[#A3E635]" />
                  <span>Backup JSON</span>
                </button>

                <label className="min-h-[48px] px-3 py-2.5 rounded-2xl bg-slate-50 dark:bg-[#071716]/80 hover:bg-slate-100 dark:hover:bg-[#112E2B] border border-slate-200 dark:border-emerald-900/60 flex items-center justify-center gap-2 text-xs font-bold text-slate-800 dark:text-white cursor-pointer">
                  <FileUp className="w-4 h-4 text-sky-500" />
                  <span>Restaurar JSON</span>
                  <input
                    type="file"
                    accept="application/json"
                    onChange={handleRestoreJson}
                    className="hidden"
                  />
                </label>
              </div>

              <button
                type="button"
                onClick={() => {
                  onClose();
                  onOpenSql();
                }}
                className="w-full min-h-[48px] px-4 py-3 rounded-2xl bg-slate-50 dark:bg-[#071716]/80 hover:bg-slate-100 dark:hover:bg-[#112E2B] border border-slate-200 dark:border-emerald-900/60 flex items-center gap-3 text-left cursor-pointer"
              >
                <Database className="w-5 h-5 text-sky-500 shrink-0" />
                <div>
                  <div className="text-xs font-bold text-slate-900 dark:text-white">
                    Esquema SQL (PostgreSQL / Supabase)
                  </div>
                  <div className="text-[11px] text-slate-500 dark:text-slate-400">
                    DDL completo com súmulas, disciplina, presença e Recopa
                  </div>
                </div>
              </button>

              {onOpenDiagnostico && (
                <button
                  type="button"
                  onClick={() => {
                    onClose();
                    onOpenDiagnostico();
                  }}
                  className="w-full min-h-[50px] px-4 py-3 rounded-2xl bg-amber-500/10 hover:bg-amber-500/20 border border-amber-500/40 flex items-center gap-3 text-left cursor-pointer"
                >
                  <Flame className="w-5 h-5 text-amber-500 shrink-0" />
                  <div>
                    <div className="text-xs font-extrabold text-slate-900 dark:text-white">
                      Diagnóstico Firebase e Votação
                    </div>
                    <div className="text-[11px] text-slate-600 dark:text-slate-300">
                      Testar gravação, Auth anônimo, eleitores e regras do Firestore
                    </div>
                  </div>
                </button>
              )}

              <button
                type="button"
                onClick={() => setShowFirebaseGuide(!showFirebaseGuide)}
                className="w-full min-h-[48px] px-4 py-3 rounded-2xl bg-slate-50 dark:bg-[#071716]/80 hover:bg-slate-100 dark:hover:bg-[#112E2B] border border-slate-200 dark:border-emerald-900/60 flex items-center gap-3 text-left cursor-pointer"
              >
                <Flame className="w-5 h-5 text-amber-500 shrink-0" />
                <div>
                  <div className="text-xs font-bold text-slate-900 dark:text-white">
                    Guia Firebase &amp; Regras de Segurança
                  </div>
                  <div className="text-[11px] text-slate-500 dark:text-slate-400">
                    Passo a passo do Console, Auth e Firestore Rules
                  </div>
                </div>
              </button>

              {showFirebaseGuide && (
                <div className="p-3.5 rounded-2xl bg-slate-950 text-slate-200 text-[11px] space-y-2 border border-emerald-900/60">
                  <p className="font-bold text-[#A3E635]">Configuração Firebase em Produção</p>
                  <ol className="list-decimal list-inside space-y-1 text-slate-300 leading-relaxed">
                    <li>
                      Projeto: <code>{FIREBASE_CONSOLE_GUIDE.projectId}</code>
                    </li>
                    <li>
                      Database ID: <code>{FIREBASE_CONSOLE_GUIDE.databaseId}</code>
                    </li>
                    <li>
                      Regras em <code>firestore.rules</code> com isolamento de PII.
                    </li>
                  </ol>
                </div>
              )}

              <button
                type="button"
                onClick={() => {
                  onResetDemo();
                  setFeedback('Dados restaurados para a 12ª Edição oficial.');
                }}
                className="w-full min-h-[44px] px-4 py-2.5 rounded-2xl bg-amber-500/10 hover:bg-amber-500/20 border border-amber-500/30 flex items-center justify-center gap-2 text-xs font-bold text-amber-700 dark:text-amber-300 cursor-pointer"
              >
                <RotateCcw className="w-4 h-4" />
                <span>Carregar dados padrão (12ª Edição)</span>
              </button>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
