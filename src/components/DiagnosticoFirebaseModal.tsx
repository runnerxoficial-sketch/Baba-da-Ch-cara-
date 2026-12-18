import { useEffect, useState } from 'react';
import {
  Activity,
  AlertTriangle,
  Check,
  CheckCircle2,
  Copy,
  Download,
  Flame,
  Lock,
  Play,
  RefreshCw,
  Shield,
  ShieldAlert,
  ShieldCheck,
  UserCheck,
  X,
} from 'lucide-react';
import {
  cleanExposedTokensFromPublicDoc,
  clearPublishDiagnosticsHistory,
  DiagnosticoOverview,
  formatDurationSecondsPt,
  getPublishDiagnosticsHistory,
  PublishDiagnosticEntry,
  PublicPublishResult,
  runFirebaseVotacaoDiagnostics,
  runTestarComoEleitorAnonimo,
  runTestarGravacaoDirecao,
  runTestarSincronizacaoTabela,
  TabelaSyncDiagnosticResult,
} from '../services/firestoreSync';
import { ClubStoreState } from '../types/club';
import {
  APP_BUILD_VERSION_LABEL,
  diagnosticarElencos,
  downloadStoreBackupJson,
  formatTimeHHMM,
  FullRepairExecutionResult,
  repararElencosState,
  RosterDiagnosisReport,
  RosterRepairResult,
} from '../utils/rosterRepair';

interface DiagnosticoFirebaseModalProps {
  open: boolean;
  onClose: () => void;
  isDirecao: boolean;
  publicStoreForRepair?: ClubStoreState;
  onApplyRepairedStore?: (next: ClubStoreState) => Promise<PublicPublishResult>;
  onRepararTudo?: () => Promise<{
    repair: FullRepairExecutionResult;
    publishRes: PublicPublishResult;
  } | null>;
}

const UPDATED_VOTING_RULES_SNIPPET = `rules_version = '2';
service cloud.firestore {
  match /databases/{database}/documents {
    function isSignedIn() { return request.auth != null; }
    function isVerifiedUser() { return isSignedIn() && request.auth.token.email_verified == true; }
    function isDirecao() {
      return isVerifiedUser() && (
        request.auth.token.email in [
          'runnerxoficial@gmail.com',
          'yurinog0395@gmail.com'
        ] ||
        exists(/databases/$(database)/documents/admins/$(request.auth.uid))
      );
    }

    function isDiretoriaPin() {
      return isSignedIn() && exists(/databases/$(database)/documents/diretoria_sessoes/$(request.auth.uid));
    }
    function isDirecaoAutorizada() {
      return isDiretoriaPin() || isDirecao();
    }

    // Histórico de anulações (somente Direção)
    match /votacao_privada/{docId} {
      allow get, list: if isDirecaoAutorizada();
      allow create, update: if isValidId(docId) && isValidVotacaoPrivada(incoming()) && isDirecaoAutorizada();
      allow delete: if isValidId(docId) && isDirecaoAutorizada();
    }

    // Caminho único e padronizado por rodada: votacoes_rodada/{rodadaId}/votos/{votoId}
    match /votacoes_rodada/{rodadaId} {
      allow get: if isValidId(rodadaId);
      allow list: if true;
      allow create, update: if isValidId(rodadaId) && isValidRodadaVotacaoDoc(incoming()) &&
        incoming().rodadaId == rodadaId;
      allow delete: if isValidId(rodadaId) && isDirecaoAutorizada();

      match /votos/{votoId} {
        allow get: if isValidId(rodadaId) && isValidId(votoId);
        allow list: if isValidId(rodadaId);
        allow create: if isValidId(rodadaId) && isValidId(votoId) &&
          isValidVotoRodadaUnificado(incoming()) &&
          incoming().id == votoId &&
          incoming().rodadaId == rodadaId;
        allow update: if false;
        allow delete: if isValidId(rodadaId) && isValidId(votoId) && isDirecaoAutorizada();
      }
    }
  }
}`;

export function DiagnosticoFirebaseModal({
  open,
  onClose,
  isDirecao,
  publicStoreForRepair,
  onApplyRepairedStore,
  onRepararTudo,
}: DiagnosticoFirebaseModalProps) {
  const [loading, setLoading] = useState(false);
  const [overview, setOverview] = useState<DiagnosticoOverview | null>(null);
  const [testingWrite, setTestingWrite] = useState(false);
  const [writeResult, setWriteResult] = useState<{ ok: boolean; details: string } | null>(null);
  const [testingVoter, setTestingVoter] = useState(false);
  const [voterResult, setVoterResult] = useState<{ ok: boolean; details: string } | null>(null);
  const [testingTabelaSync, setTestingTabelaSync] = useState(false);
  const [tabelaSyncResult, setTabelaSyncResult] = useState<TabelaSyncDiagnosticResult | null>(null);
  const [cleaningPublic, setCleaningPublic] = useState(false);
  const [copiedRules, setCopiedRules] = useState(false);
  const [rosterDiag, setRosterDiag] = useState<RosterDiagnosisReport | null>(null);
  const [rosterRepair, setRosterRepair] = useState<RosterRepairResult | null>(null);
  const [repairingRoster, setRepairingRoster] = useState(false);
  const [rosterPublishMsg, setRosterPublishMsg] = useState<{ ok: boolean; text: string } | null>(null);
  const [runningFullRepair, setRunningFullRepair] = useState(false);
  const [fullRepairReport, setFullRepairReport] = useState<{
    repair: FullRepairExecutionResult;
    publishRes: PublicPublishResult;
  } | null>(null);

  const [publishHistory, setPublishHistory] = useState<PublishDiagnosticEntry[]>([]);

  const loadDiagnostics = async () => {
    setLoading(true);
    setPublishHistory(getPublishDiagnosticsHistory());
    try {
      const data = await runFirebaseVotacaoDiagnostics();
      setOverview(data);
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (open && isDirecao) {
      setWriteResult(null);
      setVoterResult(null);
      setTabelaSyncResult(null);
      setRosterDiag(null);
      setRosterRepair(null);
      setRosterPublishMsg(null);
      setFullRepairReport(null);
      setPublishHistory(getPublishDiagnosticsHistory());
      void loadDiagnostics();
    }
  }, [open, isDirecao]);

  if (!open || !isDirecao) return null;

  const handleCopyRules = async () => {
    try {
      await navigator.clipboard.writeText(UPDATED_VOTING_RULES_SNIPPET);
      setCopiedRules(true);
      window.setTimeout(() => setCopiedRules(false), 2400);
    } catch {
      // ignore
    }
  };

  return (
    <div
      className="fixed inset-0 z-[85] flex items-end sm:items-center justify-center bg-black/75 backdrop-blur-sm p-0 sm:p-4"
      role="dialog"
      aria-modal="true"
    >
      <div className="bg-white dark:bg-[#0C2422] border border-slate-200 dark:border-emerald-900/70 rounded-t-3xl sm:rounded-2xl w-full max-w-2xl max-h-[92vh] flex flex-col overflow-hidden shadow-2xl">
        <div className="px-5 py-4 border-b border-slate-200 dark:border-emerald-900/60 flex items-center justify-between gap-3">
          <div className="flex items-center gap-2.5 min-w-0">
            <div className="w-9 h-9 rounded-xl bg-amber-500/15 border border-amber-500/40 flex items-center justify-center shrink-0">
              <Flame className="w-5 h-5 text-amber-500" />
            </div>
            <div className="min-w-0">
              <h3 className="font-display text-base font-extrabold text-slate-900 dark:text-white truncate">
                Diagnóstico Firebase &amp; Votação
              </h3>
              <p className="text-xs text-slate-500 dark:text-slate-400 truncate">
                Versão do app: <strong className="font-mono">{APP_BUILD_VERSION_LABEL}</strong> · Diretoria, Auth Anônimo e Sincronização
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={onClose}
            className="min-h-[38px] min-w-[38px] rounded-xl text-slate-500 hover:bg-slate-100 dark:hover:bg-[#112E2B] flex items-center justify-center cursor-pointer"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        <div className="p-5 overflow-y-auto space-y-4 flex-1 text-xs">
          <div className="p-4 rounded-2xl bg-slate-50 dark:bg-[#071716]/85 border border-slate-200 dark:border-emerald-900/60 space-y-3">
            <div className="flex items-center justify-between gap-2">
              <span className="font-display font-bold text-slate-900 dark:text-white flex items-center gap-1.5">
                <Activity className="w-4 h-4 text-[#65A30D] dark:text-[#A3E635]" />
                <span>Verificações Automáticas do Sistema</span>
              </span>
              <button
                type="button"
                disabled={loading}
                onClick={() => void loadDiagnostics()}
                className="min-h-[32px] px-2.5 py-1 rounded-lg bg-white dark:bg-[#0C2422] border border-slate-200 dark:border-emerald-900/60 font-bold text-slate-700 dark:text-slate-200 inline-flex items-center gap-1 cursor-pointer"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${loading ? 'animate-spin' : ''}`} />
                <span>Atualizar</span>
              </button>
            </div>

            {overview ? (
              <div className="space-y-3">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  <div className="p-2.5 rounded-xl bg-white dark:bg-[#0C2422] border border-slate-200 dark:border-emerald-900/50">
                    <span className="text-[10px] text-slate-500 dark:text-slate-400 block">
                      Project ID
                    </span>
                    <code className="font-mono font-bold text-slate-900 dark:text-[#A3E635] break-all">
                      {overview.projectId}
                    </code>
                  </div>
                  <div className="p-2.5 rounded-xl bg-white dark:bg-[#0C2422] border border-slate-200 dark:border-emerald-900/50">
                    <span className="text-[10px] text-slate-500 dark:text-slate-400 block">
                      Firestore Database ID
                    </span>
                    <code className="font-mono font-bold text-slate-900 dark:text-[#A3E635] break-all">
                      {overview.databaseId}
                    </code>
                  </div>
                  <div className="p-2.5 rounded-xl bg-white dark:bg-[#0C2422] border border-slate-200 dark:border-emerald-900/50 sm:col-span-2">
                    <span className="text-[10px] text-slate-500 dark:text-slate-400 block">
                      URL de Origem Atual
                    </span>
                    <code className="font-mono font-semibold text-slate-700 dark:text-slate-200 break-all">
                      {overview.appOrigin}
                    </code>
                  </div>
                </div>

                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  <div
                    className={`p-3 rounded-xl border ${
                      isDirecao
                        ? 'bg-[#A3E635]/10 border-[#A3E635]/40'
                        : 'bg-slate-100 dark:bg-[#0C2422] border-slate-200 dark:border-emerald-900/50'
                    }`}
                  >
                    <div className="flex items-center gap-1.5 font-bold text-slate-900 dark:text-white">
                      {isDirecao ? (
                        <CheckCircle2 className="w-4 h-4 text-[#65A30D] dark:text-[#A3E635]" />
                      ) : (
                        <AlertTriangle className="w-4 h-4 text-amber-500" />
                      )}
                      <span>Modo Diretoria</span>
                    </div>
                    <p className="text-[11px] text-slate-600 dark:text-slate-300 mt-1">
                      {isDirecao
                        ? 'Ativo neste aparelho (PIN/Telefone autorizado, sem precisar de login Google).'
                        : 'Visualização pública ativa. Entre no Acesso Diretoria para editar dados.'}
                    </p>
                  </div>

                  <div
                    className={`p-3 rounded-xl border ${
                      overview.anonymousAuthOk
                        ? 'bg-[#A3E635]/10 border-[#A3E635]/40'
                        : 'bg-red-500/10 border-red-500/40'
                    }`}
                  >
                    <div className="flex items-center gap-1.5 font-bold text-slate-900 dark:text-white">
                      {overview.anonymousAuthOk ? (
                        <CheckCircle2 className="w-4 h-4 text-[#65A30D] dark:text-[#A3E635]" />
                      ) : (
                        <AlertTriangle className="w-4 h-4 text-red-500" />
                      )}
                      <span>Auth Anônimo (Votantes)</span>
                    </div>
                    <p className="text-[11px] text-slate-600 dark:text-slate-300 mt-1">
                      {overview.anonymousAuthOk
                        ? 'Ativo e funcionando normalmente.'
                        : overview.anonymousAuthError ||
                          'Ative Authentication > Anônimo no Console.'}
                    </p>
                  </div>

                  <div
                    className={`p-3 rounded-xl border ${
                      overview.clubePublicoSemTokensOk
                        ? 'bg-[#A3E635]/10 border-[#A3E635]/40'
                        : 'bg-red-500/10 border-red-500/40'
                    }`}
                  >
                    <div className="flex items-center gap-1.5 font-bold text-slate-900 dark:text-white">
                      {overview.clubePublicoSemTokensOk ? (
                        <Lock className="w-4 h-4 text-[#65A30D] dark:text-[#A3E635]" />
                      ) : (
                        <ShieldAlert className="w-4 h-4 text-red-500" />
                      )}
                      <span>Documento Público Limpo</span>
                    </div>
                    <p className="text-[11px] text-slate-600 dark:text-slate-300 mt-1">
                      {overview.clubePublicoSemTokensOk
                        ? 'Sem dados privados de votação expostos ✔'
                        : overview.publicCheckError ||
                          'Encontrados dados legados no documento público.'}
                    </p>
                    {overview.publicDocSizeKb !== null && overview.publicDocSizeKb !== undefined && (
                      <p
                        className={`text-[11px] font-mono mt-1 font-bold ${
                          overview.publicDocSizeWarning
                            ? 'text-red-500'
                            : 'text-slate-600 dark:text-slate-300'
                        }`}
                      >
                        Tamanho clube_publico/main: {overview.publicDocSizeKb} KB
                        {overview.publicDocSizeWarning
                          ? ' ⚠️ Próximo do limite de 900 KB!'
                          : ' / 900 KB'}
                      </p>
                    )}
                    {!overview.clubePublicoSemTokensOk && publicStoreForRepair && (
                      <button
                        type="button"
                        disabled={cleaningPublic}
                        onClick={async () => {
                          setCleaningPublic(true);
                          try {
                            await cleanExposedTokensFromPublicDoc(publicStoreForRepair);
                            await loadDiagnostics();
                          } finally {
                            setCleaningPublic(false);
                          }
                        }}
                        className="mt-2 min-h-[32px] px-3 py-1 rounded-lg bg-red-500 text-white font-extrabold cursor-pointer"
                      >
                        {cleaningPublic ? 'Limpando...' : 'Limpar documento público'}
                      </button>
                    )}
                  </div>

                  <div
                    className={`p-3 rounded-xl border ${
                      overview.votosRealtimeOk
                        ? 'bg-[#A3E635]/10 border-[#A3E635]/40'
                        : 'bg-red-500/10 border-red-500/40'
                    }`}
                  >
                    <div className="flex items-center gap-1.5 font-bold text-slate-900 dark:text-white">
                      {overview.votosRealtimeOk ? (
                        <CheckCircle2 className="w-4 h-4 text-[#65A30D] dark:text-[#A3E635]" />
                      ) : (
                        <AlertTriangle className="w-4 h-4 text-red-500" />
                      )}
                      <span>Votos em Tempo Real (votacoes_rodada)</span>
                    </div>
                    <p className="text-[11px] text-slate-600 dark:text-slate-300 mt-1">
                      {overview.votosRealtimeOk
                        ? `${overview.votosCount ?? 0} voto(s) confirmados na 1ª Rodada.`
                        : overview.votosRealtimeError ||
                          overview.countsError ||
                          'Falha ao consultar votacoes_rodada/rodada_1/votos.'}
                    </p>
                  </div>
                </div>
              </div>
            ) : (
              <p className="text-slate-500 dark:text-slate-400 py-2">
                Executando verificação no servidor...
              </p>
            )}
          </div>

          <div className="p-4 rounded-2xl bg-slate-50 dark:bg-[#071716]/85 border border-slate-200 dark:border-emerald-900/60 space-y-3">
            <h4 className="font-display font-bold text-slate-900 dark:text-white flex items-center gap-1.5">
              <ShieldCheck className="w-4 h-4 text-[#65A30D] dark:text-[#A3E635]" />
              <span>Testes Reais de Gravação e Segurança (Regras)</span>
            </h4>

            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                disabled={testingWrite || testingVoter}
                onClick={async () => {
                  setTestingWrite(true);
                  try {
                    const res = await runTestarGravacaoDirecao();
                    setWriteResult(res);
                    await loadDiagnostics();
                  } finally {
                    setTestingWrite(false);
                  }
                }}
                className="min-h-[42px] px-4 py-2 rounded-xl bg-[#A3E635] hover:bg-[#84CC16] disabled:opacity-50 text-[#071716] font-extrabold inline-flex items-center gap-1.5 cursor-pointer"
              >
                <Play className="w-3.5 h-3.5" />
                <span>{testingWrite ? 'Testando gravação...' : 'Testar gravação'}</span>
              </button>

              <button
                type="button"
                disabled={testingWrite || testingVoter}
                onClick={async () => {
                  setTestingVoter(true);
                  try {
                    const res = await runTestarComoEleitorAnonimo();
                    setVoterResult(res);
                    await loadDiagnostics();
                  } finally {
                    setTestingVoter(false);
                  }
                }}
                className="min-h-[42px] px-4 py-2 rounded-xl bg-sky-500 hover:bg-sky-600 disabled:opacity-50 text-white font-extrabold inline-flex items-center gap-1.5 cursor-pointer"
              >
                <UserCheck className="w-3.5 h-3.5" />
                <span>{testingVoter ? 'Simulando eleitor...' : 'Testar como eleitor'}</span>
              </button>
              <button
                type="button"
                disabled={testingWrite || testingVoter || testingTabelaSync || !publicStoreForRepair}
                onClick={async () => {
                  if (!publicStoreForRepair) return;
                  setTestingTabelaSync(true);
                  try {
                    const res = await runTestarSincronizacaoTabela(publicStoreForRepair, isDirecao);
                    setTabelaSyncResult(res);
                    await loadDiagnostics();
                  } finally {
                    setTestingTabelaSync(false);
                  }
                }}
                className="min-h-[42px] px-4 py-2 rounded-xl bg-amber-400 hover:bg-amber-300 disabled:opacity-50 text-slate-950 font-extrabold inline-flex items-center gap-1.5 cursor-pointer"
              >
                <RefreshCw className={`w-3.5 h-3.5 ${testingTabelaSync ? 'animate-spin' : ''}`} />
                <span>
                  {testingTabelaSync
                    ? 'Verificando tabela...'
                    : 'Teste de sincronização da tabela'}
                </span>
              </button>
            </div>

            {tabelaSyncResult && (
              <div
                className={`p-3 rounded-xl border space-y-1.5 ${
                  tabelaSyncResult.ok && tabelaSyncResult.matches && tabelaSyncResult.direcaoAutorizada
                    ? 'bg-[#A3E635]/15 border-[#A3E635]/40 text-emerald-900 dark:text-[#A3E635]'
                    : tabelaSyncResult.ok && tabelaSyncResult.matches
                    ? 'bg-amber-500/12 border-amber-500/45 text-amber-800 dark:text-amber-200'
                    : 'bg-red-500/10 border-red-500/40 text-red-600 dark:text-red-300'
                }`}
              >
                <p className="font-bold">Teste de sincronização da tabela (clube_publico/main):</p>
                <ul className="space-y-1 text-[11px] font-medium">
                  <li>
                    • Acesso Diretoria:{' '}
                    <strong>
                      {isDirecao || tabelaSyncResult.direcaoAutorizada
                        ? 'Ativo para publicação direta no Firestore'
                        : 'Visualização pública (ative o Acesso Diretoria para publicar)'}
                    </strong>
                  </li>
                  <li>
                    • Versão do app: <strong className="font-mono">{APP_BUILD_VERSION_LABEL}</strong> · Revisão no servidor:{' '}
                    <strong>#{tabelaSyncResult.serverRevision ?? 0}</strong>
                  </li>
                  <li>
                    • Servidor (<code>clube_publico/main</code>):{' '}
                    <strong>
                      {tabelaSyncResult.serverExists
                        ? `Dados de ${formatTimeHHMM(tabelaSyncResult.serverUpdatedAt)} · ${tabelaSyncResult.serverSizeKb ?? 0} KB`
                        : 'Documento ainda não publicado'}
                    </strong>
                  </li>
                  <li>
                    • Contagens Local × Servidor:{' '}
                    <strong>
                      Jogos ({tabelaSyncResult.localJogosCount} vs {tabelaSyncResult.serverJogosCount ?? '?'}) · Súmulas (
                      {tabelaSyncResult.localSumulasCount} vs {tabelaSyncResult.serverSumulasCount ?? '?'}) · Eventos (
                      {tabelaSyncResult.localEventosCount} vs {tabelaSyncResult.serverEventosCount ?? '?'})
                    </strong>
                  </li>
                  <li>
                    • Classificação Local × Servidor:{' '}
                    <strong>
                      Local ({tabelaSyncResult.localJogosFinalizados} finalizados · 1º{' '}
                      {tabelaSyncResult.localPrimeiroNome} {tabelaSyncResult.localPrimeiroPontos} pts)
                      {' vs '}
                      Servidor (
                      {tabelaSyncResult.serverJogosFinalizados !== null
                        ? `${tabelaSyncResult.serverJogosFinalizados} finalizados · 1º ${tabelaSyncResult.serverPrimeiroNome} ${tabelaSyncResult.serverPrimeiroPontos} pts`
                        : 'indisponível'}
                      )
                    </strong>
                  </li>
                </ul>
                <p className="text-[11px] font-bold pt-0.5">{tabelaSyncResult.summaryPtBr}</p>
                <p className="text-[11px] opacity-90">
                  <strong>Ação sugerida:</strong> {tabelaSyncResult.suggestedAction}
                </p>
              </div>
            )}

            {writeResult && (
              <div
                className={`p-3 rounded-xl border ${
                  writeResult.ok
                    ? 'bg-[#A3E635]/15 border-[#A3E635]/40 text-emerald-900 dark:text-[#A3E635]'
                    : 'bg-red-500/10 border-red-500/40 text-red-500'
                } font-semibold`}
              >
                <strong>Testar gravação:</strong> {writeResult.details}
              </div>
            )}

            {voterResult && (
              <div
                className={`p-3 rounded-xl border ${
                  voterResult.ok
                    ? 'bg-[#A3E635]/15 border-[#A3E635]/40 text-emerald-900 dark:text-[#A3E635]'
                    : 'bg-red-500/10 border-red-500/40 text-red-500'
                } font-semibold`}
              >
                <strong>Testar como eleitor:</strong> {voterResult.details}
              </div>
            )}
          </div>

          {publicStoreForRepair && (
            <div className="p-4 rounded-2xl bg-slate-50 dark:bg-[#071716]/85 border border-slate-200 dark:border-emerald-900/60 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h4 className="font-display font-bold text-slate-900 dark:text-white flex items-center gap-1.5">
                  <Shield className="w-4 h-4 text-amber-500" />
                  <span>Diagnóstico e Reparo de Times, Jogos e Elencos</span>
                </h4>
                <div className="flex flex-wrap gap-2">
                  {onRepararTudo && (
                    <button
                      type="button"
                      disabled={runningFullRepair}
                      onClick={async () => {
                        setRunningFullRepair(true);
                        try {
                          const res = await onRepararTudo();
                          if (res) setFullRepairReport(res);
                        } finally {
                          setRunningFullRepair(false);
                        }
                      }}
                      className="min-h-[34px] px-3.5 py-1 rounded-xl bg-[#A3E635] hover:bg-[#84CC16] disabled:opacity-60 text-[#071716] font-extrabold inline-flex items-center gap-1.5 cursor-pointer shadow-sm"
                    >
                      <RefreshCw className={`w-3.5 h-3.5 ${runningFullRepair ? 'animate-spin' : ''}`} />
                      <span>{runningFullRepair ? 'Reparando tudo...' : 'Reparar tudo'}</span>
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => {
                      setRosterDiag(
                        diagnosticarElencos(
                          publicStoreForRepair.associados,
                          publicStoreForRepair.times,
                          publicStoreForRepair.elencoJogadores,
                          publicStoreForRepair.sumulas,
                          publicStoreForRepair.eventos,
                          publicStoreForRepair.jogos
                        )
                      );
                      setRosterRepair(null);
                      setRosterPublishMsg(null);
                    }}
                    className="min-h-[34px] px-3 py-1 rounded-xl bg-amber-400 hover:bg-amber-300 text-slate-950 font-extrabold cursor-pointer"
                  >
                    Verificar elencos
                  </button>
                  <button
                    type="button"
                    onClick={() => downloadStoreBackupJson(publicStoreForRepair, 'baba_diagnostico_backup')}
                    className="min-h-[34px] px-3 py-1 rounded-xl bg-white dark:bg-[#0C2422] border border-slate-200 dark:border-emerald-900/60 text-slate-700 dark:text-slate-200 font-bold inline-flex items-center gap-1 cursor-pointer"
                  >
                    <Download className="w-3.5 h-3.5" />
                    <span>Baixar cópia (JSON)</span>
                  </button>
                </div>
              </div>

              {fullRepairReport && (
                <div
                  className={`p-3.5 rounded-xl border space-y-2.5 text-xs ${
                    fullRepairReport.publishRes.ok
                      ? 'bg-[#A3E635]/12 border-[#A3E635]/50 text-emerald-950 dark:text-emerald-100'
                      : 'bg-red-500/12 border-red-500/45 text-red-700 dark:text-red-200'
                  }`}
                >
                  <p className="font-extrabold">
                    {fullRepairReport.publishRes.ok
                      ? '✅ Backup JSON baixado, reparo completo aplicado e publicado no Firestore!'
                      : `⚠️ Backup JSON baixado e reparo aplicado localmente, mas publicação falhou: ${fullRepairReport.publishRes.message}`}
                  </p>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2 font-mono text-[11px]">
                    <div className="p-2.5 rounded-lg bg-white/80 dark:bg-[#0C2422] border border-slate-200 dark:border-emerald-900/50 space-y-1">
                      <span className="font-bold block text-slate-500 dark:text-slate-400">ANTES</span>
                      <div>Times: <strong>{fullRepairReport.repair.before.timesCount}</strong></div>
                      <div>Jogos: <strong>{fullRepairReport.repair.before.jogosCount}</strong></div>
                      <div>Atletas com time: <strong>{fullRepairReport.repair.before.jogadoresValidosCount}</strong></div>
                      <div>Súmulas: <strong>{fullRepairReport.repair.before.sumulasCount}</strong> · Eventos: <strong>{fullRepairReport.repair.before.eventosCount}</strong></div>
                    </div>
                    <div className="p-2.5 rounded-lg bg-white/80 dark:bg-[#0C2422] border border-[#A3E635]/40 space-y-1">
                      <span className="font-bold block text-[#65A30D] dark:text-[#A3E635]">DEPOIS</span>
                      <div>Times: <strong>{fullRepairReport.repair.after.timesCount}</strong></div>
                      <div>Jogos: <strong>{fullRepairReport.repair.after.jogosCount}</strong></div>
                      <div>Atletas com time: <strong>{fullRepairReport.repair.after.jogadoresValidosCount}</strong></div>
                      <div>Súmulas: <strong>{fullRepairReport.repair.after.sumulasCount}</strong> · Eventos: <strong>{fullRepairReport.repair.after.eventosCount}</strong></div>
                    </div>
                  </div>
                  <div className="flex flex-wrap gap-1.5 text-[11px] font-mono">
                    {fullRepairReport.repair.after.jogadoresPorTime.map((tp) => {
                      const prevCount =
                        fullRepairReport.repair.before.jogadoresPorTime.find((b) => b.timeId === tp.timeId)?.count ?? 0;
                      return (
                        <span
                          key={tp.timeId}
                          className="px-2 py-0.5 rounded bg-white/80 dark:bg-[#0C2422] border border-slate-200 dark:border-emerald-900/50"
                        >
                          {tp.nomeTime}: {prevCount} → <strong>{tp.count}</strong>
                        </span>
                      );
                    })}
                  </div>
                </div>
              )}

              {rosterDiag && (
                <div className="space-y-2.5">
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                    {rosterDiag.teams.map((tr) => (
                      <div
                        key={tr.timeId}
                        className="p-2.5 rounded-xl bg-white dark:bg-[#0C2422] border border-slate-200 dark:border-emerald-900/50"
                      >
                        <span className="font-bold text-slate-900 dark:text-white block">{tr.nomeTime}</span>
                        <span className="text-[11px] font-mono text-slate-600 dark:text-slate-300">
                          Antes: <strong>{tr.countBefore}</strong> → Depois:{' '}
                          <strong className="text-[#65A30D] dark:text-[#A3E635]">{tr.countAfter}</strong>
                        </span>
                      </div>
                    ))}
                  </div>
                  <p className="text-[11px] text-slate-600 dark:text-slate-300">
                    Sem <code>timeId</code> válido:{' '}
                    <strong>{rosterDiag.associadosSemTime + rosterDiag.associadosTimeInvalido}</strong> · Recuperáveis:{' '}
                    <strong>{rosterDiag.recuperaveis.length}</strong> · Ausentes da base:{' '}
                    <strong>{rosterDiag.associadosFaltantesDoSeed}</strong>
                  </p>
                  {onApplyRepairedStore && (
                    <button
                      type="button"
                      disabled={repairingRoster}
                      onClick={async () => {
                        setRepairingRoster(true);
                        setRosterPublishMsg(null);
                        try {
                          const rep = repararElencosState(publicStoreForRepair);
                          setRosterRepair(rep);
                          setRosterDiag(rep.reportAfter);
                          if (rep.repairedPlayers.length === 0 && rep.addedSeedAssociatesCount === 0) {
                            setRosterPublishMsg({
                              ok: true,
                              text: 'Todos os elencos já estão íntegros.',
                            });
                            return;
                          }
                          const pub = await onApplyRepairedStore(rep.nextState);
                          setRosterPublishMsg({
                            ok: pub.ok,
                            text: pub.ok
                              ? `✅ Elencos reparados (${rep.repairedPlayers.length} vínculos, ${rep.addedSeedAssociatesCount} reinseridos) e publicados.`
                              : `❌ Reparo gerado, mas falhou ao publicar: ${pub.message}`,
                          });
                        } finally {
                          setRepairingRoster(false);
                        }
                      }}
                      className="min-h-[36px] px-4 py-1.5 rounded-xl bg-[#A3E635] hover:bg-[#84CC16] disabled:opacity-60 text-[#071716] font-extrabold cursor-pointer"
                    >
                      {repairingRoster ? 'Reparando...' : 'Reparar elencos'}
                    </button>
                  )}
                  {rosterRepair && (
                    <p className="text-[11px] font-mono text-slate-500 dark:text-slate-400">
                      Resumo: {rosterRepair.repairedPlayers.length} atleta(s) vinculados ·{' '}
                      {rosterRepair.addedSeedAssociatesCount} reinserido(s).
                    </p>
                  )}
                  {rosterPublishMsg && (
                    <div
                      className={`p-2.5 rounded-xl border font-bold ${
                        rosterPublishMsg.ok
                          ? 'bg-[#A3E635]/15 border-[#A3E635]/40 text-emerald-900 dark:text-[#A3E635]'
                          : 'bg-red-500/10 border-red-500/40 text-red-500'
                      }`}
                    >
                      {rosterPublishMsg.text}
                    </div>
                  )}
                </div>
              )}
            </div>
          )}

          {/* Últimas 10 gravações de publicação (desempenho + tamanho) */}
          <div className="p-4 rounded-2xl bg-slate-50 dark:bg-[#071716]/85 border border-slate-200 dark:border-emerald-900/60 space-y-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <h4 className="font-display font-bold text-slate-900 dark:text-white flex items-center gap-1.5">
                <Activity className="w-4 h-4 text-[#65A30D] dark:text-[#A3E635]" />
                <span>Últimas 10 Gravações (Desempenho &amp; KB)</span>
              </h4>
              <div className="flex items-center gap-1.5">
                <button
                  type="button"
                  onClick={() => setPublishHistory(getPublishDiagnosticsHistory())}
                  className="min-h-[28px] px-2.5 py-1 rounded-lg bg-white dark:bg-[#0C2422] border border-slate-200 dark:border-emerald-900/60 text-[11px] font-bold text-slate-700 dark:text-slate-200 cursor-pointer"
                >
                  Atualizar lista
                </button>
                {publishHistory.length > 0 && (
                  <button
                    type="button"
                    onClick={() => {
                      clearPublishDiagnosticsHistory();
                      setPublishHistory([]);
                    }}
                    className="min-h-[28px] px-2.5 py-1 rounded-lg bg-white dark:bg-[#0C2422] border border-slate-200 dark:border-emerald-900/60 text-[11px] font-bold text-slate-500 dark:text-slate-400 cursor-pointer"
                  >
                    Limpar
                  </button>
                )}
              </div>
            </div>

            {publishHistory.length === 0 ? (
              <p className="text-[11px] text-slate-500 dark:text-slate-400">
                Nenhuma publicação registrada neste aparelho ainda. Ao salvar algo na Diretoria, as etapas aparecerão aqui.
              </p>
            ) : (
              <div className="space-y-1.5 max-h-[240px] overflow-y-auto pr-1">
                {publishHistory.map((item) => {
                  const hora = formatTimeHHMM(item.timestampIso);
                  const modeLabel =
                    item.mode === 'section_update'
                      ? 'Seções'
                      : item.mode === 'transaction_merge'
                      ? 'Mesclagem'
                      : item.mode === 'transaction_create'
                      ? 'Inicial'
                      : item.mode === 'offline_queue'
                      ? 'Fila offline'
                      : 'Falha';
                  const keysSummary =
                    item.changedKeys.length > 0
                      ? item.changedKeys.map((k) => `payload.${k}`).join(', ')
                      : 'metadados';
                  return (
                    <div
                      key={item.id}
                      className={`p-2.5 rounded-xl border text-[11px] space-y-1 ${
                        item.ok
                          ? 'bg-white dark:bg-[#0C2422] border-slate-200 dark:border-emerald-900/50'
                          : 'bg-red-500/10 border-red-500/40'
                      }`}
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex items-center gap-1.5 font-bold">
                          <span className={item.ok ? 'text-[#65A30D] dark:text-[#A3E635]' : 'text-red-500'}>
                            {item.ok ? '✔' : '✖'} {hora}
                          </span>
                          <span className="px-1.5 py-0.5 rounded bg-slate-100 dark:bg-[#112E2B] text-slate-700 dark:text-slate-200 text-[10px]">
                            {modeLabel}
                          </span>
                          <span className="font-mono text-slate-900 dark:text-white">
                            {formatDurationSecondsPt(item.totalMs)} · {Math.round(item.sizeKb)} KB
                          </span>
                        </div>
                        <span className="font-mono text-[10px] text-slate-500 dark:text-slate-400">
                          prep {item.prepararMs}ms · env {item.enviarMs}ms · conf {item.confirmarMs}ms
                        </span>
                      </div>
                      <p className="text-[10px] text-slate-500 dark:text-slate-400 truncate">
                        Enviado: <code>{keysSummary}</code>
                      </p>
                      {!item.ok && item.error && (
                        <p className="text-[10px] text-red-500 font-semibold">{item.error}</p>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </div>

          <div className="p-4 rounded-2xl bg-slate-50 dark:bg-[#071716]/85 border border-slate-200 dark:border-emerald-900/60 space-y-2.5">
            <h4 className="font-display font-bold text-slate-900 dark:text-white">
              Regras de Votação no Firestore
            </h4>
            <p className="text-slate-600 dark:text-slate-300 leading-relaxed">
              Todos os votos de capitães e convidados são gravados em{' '}
              <code>votacoes_rodada/&#123;rodadaId&#125;/votos/&#123;votoId&#125;</code> e lidos
              em tempo real no painel da Presidência, com bloqueio de edição após o envio.
            </p>
            <div className="pt-1 space-y-1.5">
              <div className="flex items-center justify-between gap-2">
                <span className="font-bold text-slate-800 dark:text-slate-200">
                  Trecho atualizado (<code>firestore.rules</code>):
                </span>
                <button
                  type="button"
                  onClick={() => void handleCopyRules()}
                  className="min-h-[30px] px-2.5 py-1 rounded-lg bg-white dark:bg-[#0C2422] border border-slate-200 dark:border-emerald-900/60 font-bold text-slate-700 dark:text-slate-200 inline-flex items-center gap-1 cursor-pointer"
                >
                  {copiedRules ? (
                    <Check className="w-3.5 h-3.5 text-[#65A30D] dark:text-[#A3E635]" />
                  ) : (
                    <Copy className="w-3.5 h-3.5" />
                  )}
                  <span>{copiedRules ? 'Regras copiadas!' : 'Copiar regras'}</span>
                </button>
              </div>
              <pre className="p-3 rounded-xl bg-slate-950 text-emerald-300 font-mono text-[10px] leading-relaxed overflow-x-auto max-h-[220px] border border-emerald-900/60">
                {UPDATED_VOTING_RULES_SNIPPET}
              </pre>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
