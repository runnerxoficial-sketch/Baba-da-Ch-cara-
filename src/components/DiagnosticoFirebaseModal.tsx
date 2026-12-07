import { useEffect, useState } from 'react';
import {
  Activity,
  AlertTriangle,
  Check,
  CheckCircle2,
  Copy,
  Flame,
  Lock,
  Play,
  RefreshCw,
  ShieldAlert,
  ShieldCheck,
  UserCheck,
  X,
} from 'lucide-react';
import { loginDirecaoGoogle } from '../firebase';
import {
  cleanExposedTokensFromPublicDoc,
  DiagnosticoOverview,
  runFirebaseVotacaoDiagnostics,
  runTestarComoEleitorAnonimo,
  runTestarGravacaoDirecao,
  SyncEleitoresResult,
} from '../services/firestoreSync';
import { ClubStoreState } from '../types/club';

interface DiagnosticoFirebaseModalProps {
  open: boolean;
  onClose: () => void;
  isDirecao: boolean;
  expectedEleitoresCount?: number;
  onSyncEleitoresAgora?: () => Promise<SyncEleitoresResult>;
  publicStoreForRepair?: ClubStoreState;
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

    // Tokens privados, convidados extras e anulações (somente Direção)
    match /votacao_privada/{docId} {
      allow get, list: if isDirecao();
      allow create, update: if isValidId(docId) && isValidVotacaoPrivada(incoming()) && isDirecao();
      allow delete: if isValidId(docId) && isDirecao();
    }

    // Eleitores autorizados da rodada (chaveados pelo token privado)
    match /eleitores_votacao/{eleitorDocId} {
      allow get: if isValidId(eleitorDocId) && (
        isDirecao() || (isSignedIn() && eleitorDocId.size() >= 12)
      );
      allow list: if isDirecao();
      allow create, update: if isValidId(eleitorDocId) && isValidEleitorVotacao(incoming()) && isDirecao() &&
        incoming().id == eleitorDocId && incoming().token == eleitorDocId;
      allow delete: if isValidId(eleitorDocId) && isDirecao();
    }

    // Votos definitivos: apenas CREATE para eleitores; UPDATE/DELETE/LIST apenas Direção
    match /votos_selecao/{votoId} {
      allow get: if isValidId(votoId) && (
        isDirecao() ||
        (isSignedIn() && votoId.size() >= 12 &&
         exists(/databases/$(database)/documents/eleitores_votacao/$(votoId)))
      );
      allow list: if isDirecao();
      allow create: if isValidId(votoId) && isSignedIn() && isValidVotoSelecao(incoming()) && (
        (isDirecao() && votoId == incoming().token && incoming().id == votoId && incoming().eleitorDocId == votoId) ||
        isMatchingEleitorForVote(votoId, incoming())
      );
      allow update: if isValidId(votoId) && isDirecao() && isValidVotoSelecao(incoming()) &&
        votoId == incoming().token && incoming().id == votoId &&
        incoming().token == existing().token && incoming().eleitorId == existing().eleitorId;
      allow delete: if isValidId(votoId) && isDirecao();
    }
  }
}`;

export function DiagnosticoFirebaseModal({
  open,
  onClose,
  isDirecao,
  expectedEleitoresCount,
  onSyncEleitoresAgora,
  publicStoreForRepair,
}: DiagnosticoFirebaseModalProps) {
  const [loading, setLoading] = useState(false);
  const [overview, setOverview] = useState<DiagnosticoOverview | null>(null);
  const [testingWrite, setTestingWrite] = useState(false);
  const [writeResult, setWriteResult] = useState<{ ok: boolean; details: string } | null>(null);
  const [testingVoter, setTestingVoter] = useState(false);
  const [voterResult, setVoterResult] = useState<{ ok: boolean; details: string } | null>(null);
  const [connectingGoogle, setConnectingGoogle] = useState(false);
  const [syncingInvites, setSyncingInvites] = useState(false);
  const [cleaningPublic, setCleaningPublic] = useState(false);
  const [copiedRules, setCopiedRules] = useState(false);

  const loadDiagnostics = async () => {
    setLoading(true);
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

  const invitesMatch =
    overview && overview.eleitoresCount !== null
      ? typeof expectedEleitoresCount === 'number'
        ? overview.eleitoresCount >= expectedEleitoresCount
        : overview.eleitoresCount > 0
      : false;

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
                Verifique segurança de tokens, login da Direção, Auth Anônimo e testes ponta a ponta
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
          {/* Ambiente Conectado + Checklist Verde/Vermelho */}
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
                  {/* 1. Direção Firebase */}
                  <div
                    className={`p-3 rounded-xl border ${
                      overview.direcaoConectada
                        ? 'bg-[#A3E635]/10 border-[#A3E635]/40'
                        : 'bg-red-500/10 border-red-500/40'
                    }`}
                  >
                    <div className="flex items-center gap-1.5 font-bold text-slate-900 dark:text-white">
                      {overview.direcaoConectada ? (
                        <CheckCircle2 className="w-4 h-4 text-[#65A30D] dark:text-[#A3E635]" />
                      ) : (
                        <AlertTriangle className="w-4 h-4 text-red-500" />
                      )}
                      <span>Login da Direção</span>
                    </div>
                    <p className="text-[11px] text-slate-600 dark:text-slate-300 mt-1">
                      {overview.direcaoConectada
                        ? `Conectado com e-mail verificado (${overview.direcaoEmail}).`
                        : 'Causa: sessão Google da Direção desconectada ou e-mail não verificado. Ação: conecte abaixo.'}
                    </p>
                    {!overview.direcaoConectada && (
                      <button
                        type="button"
                        disabled={connectingGoogle}
                        onClick={async () => {
                          setConnectingGoogle(true);
                          try {
                            await loginDirecaoGoogle();
                            await loadDiagnostics();
                          } finally {
                            setConnectingGoogle(false);
                          }
                        }}
                        className="mt-2 min-h-[32px] px-3 py-1 rounded-lg bg-amber-400 text-slate-950 font-extrabold cursor-pointer"
                      >
                        {connectingGoogle ? 'Conectando...' : 'Conectar Google'}
                      </button>
                    )}
                  </div>

                  {/* 2. Auth Anônimo */}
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
                      <span>Auth Anônimo (Eleitores)</span>
                    </div>
                    <p className="text-[11px] text-slate-600 dark:text-slate-300 mt-1">
                      {overview.anonymousAuthOk
                        ? 'Ativo e funcionando normalmente.'
                        : overview.anonymousAuthError ||
                          'Causa: login anônimo falhou. Ação: ative Authentication > Anônimo no Console.'}
                    </p>
                  </div>

                  {/* 3. Zero Tokens no Documento Público */}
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
                      <span>Segurança: clube_publico/main</span>
                    </div>
                    <p className="text-[11px] text-slate-600 dark:text-slate-300 mt-1">
                      {overview.clubePublicoSemTokensOk
                        ? 'Zero tokens e zero links privados expostos no documento público ✔'
                        : overview.publicCheckError ||
                          `Atenção: encontrados ${overview.exposedTokenCount} token(s) e ${overview.exposedExtrasCount} convidado(s) no doc público. Ação: limpe agora.`}
                    </p>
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
                        {cleaningPublic ? 'Limpando...' : 'Limpar tokens do público'}
                      </button>
                    )}
                  </div>

                  {/* 4. Leitura votacao_privada/main */}
                  <div
                    className={`p-3 rounded-xl border ${
                      overview.votacaoPrivadaOk
                        ? 'bg-[#A3E635]/10 border-[#A3E635]/40'
                        : 'bg-red-500/10 border-red-500/40'
                    }`}
                  >
                    <div className="flex items-center gap-1.5 font-bold text-slate-900 dark:text-white">
                      {overview.votacaoPrivadaOk ? (
                        <CheckCircle2 className="w-4 h-4 text-[#65A30D] dark:text-[#A3E635]" />
                      ) : (
                        <AlertTriangle className="w-4 h-4 text-red-500" />
                      )}
                      <span>Cofre Privado (votacao_privada)</span>
                    </div>
                    <p className="text-[11px] text-slate-600 dark:text-slate-300 mt-1">
                      {overview.votacaoPrivadaOk
                        ? `Leitura Direção-only ativa (${overview.votacaoPrivadaTokensCount ?? 0} tokens, ${overview.votacaoPrivadaExtrasCount ?? 0} convidados).`
                        : overview.votacaoPrivadaError ||
                          'Causa: sem permissão ou regras não publicadas.'}
                    </p>
                  </div>

                  {/* 5. Convites em eleitores_votacao vs Esperado */}
                  <div
                    className={`p-3 rounded-xl border ${
                      invitesMatch
                        ? 'bg-[#A3E635]/10 border-[#A3E635]/40'
                        : 'bg-red-500/10 border-red-500/40'
                    }`}
                  >
                    <div className="flex items-center gap-1.5 font-bold text-slate-900 dark:text-white">
                      {invitesMatch ? (
                        <CheckCircle2 className="w-4 h-4 text-[#65A30D] dark:text-[#A3E635]" />
                      ) : (
                        <AlertTriangle className="w-4 h-4 text-red-500" />
                      )}
                      <span>Convites em eleitores_votacao</span>
                    </div>
                    <p className="text-[11px] text-slate-600 dark:text-slate-300 mt-1">
                      Banco:{' '}
                      <strong className="font-mono">
                        {overview.eleitoresCount !== null ? overview.eleitoresCount : '—'}
                      </strong>
                      {typeof expectedEleitoresCount === 'number' && (
                        <>
                          {' '}
                          · Esperado:{' '}
                          <strong className="font-mono">{expectedEleitoresCount}</strong>
                        </>
                      )}
                    </p>
                    {!invitesMatch && onSyncEleitoresAgora && (
                      <button
                        type="button"
                        disabled={syncingInvites}
                        onClick={async () => {
                          setSyncingInvites(true);
                          try {
                            await onSyncEleitoresAgora();
                            await loadDiagnostics();
                          } finally {
                            setSyncingInvites(false);
                          }
                        }}
                        className="mt-2 min-h-[32px] px-3 py-1 rounded-lg bg-amber-400 text-slate-950 font-extrabold cursor-pointer"
                      >
                        {syncingInvites ? 'Sincronizando...' : 'Sincronizar convites agora'}
                      </button>
                    )}
                  </div>

                  {/* 6. Leitura Tempo Real votos_selecao */}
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
                      <span>Votos em Tempo Real (votos_selecao)</span>
                    </div>
                    <p className="text-[11px] text-slate-600 dark:text-slate-300 mt-1">
                      {overview.votosRealtimeOk
                        ? `${overview.votosCount ?? 0} voto(s) confirmados no servidor.`
                        : overview.votosRealtimeError ||
                          overview.countsError ||
                          'Causa: sem permissão para listar votos_selecao.'}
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

          {/* Testes Ativos */}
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
            </div>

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

          {/* Passo a passo de Configuração */}
          <div className="p-4 rounded-2xl bg-slate-50 dark:bg-[#071716]/85 border border-slate-200 dark:border-emerald-900/60 space-y-2.5">
            <h4 className="font-display font-bold text-slate-900 dark:text-white">
              Passo a passo no Firebase Console (Configuração)
            </h4>
            <ol className="list-decimal list-inside space-y-1.5 text-slate-600 dark:text-slate-300 leading-relaxed">
              <li>
                <strong>Ativar login anônimo:</strong> no Firebase Console, abra{' '}
                <code>Authentication &gt; Método de login &gt; Anônimo</code> e deixe{' '}
                <strong>Ativado</strong> (para eleitores via link votarem direto no Firestore sem criar conta).
              </li>
              <li>
                <strong>Publicar as regras do Firestore:</strong> em{' '}
                <code>Firestore Database &gt; Regras</code>, confira que o banco{' '}
                <code>{overview?.databaseId || '(default)'}</code> tem as regras atualizadas abaixo (incluindo <code>votacao_privada</code> e criação única em <code>votos_selecao</code>).
              </li>
              <li>
                <strong>Conferir URL e banco:</strong> acesse sempre o mesmo endereço publicado e verifique acima que <code>Project ID</code> e <code>Database ID</code> batem com o seu Console.
              </li>
            </ol>

            <div className="pt-2 space-y-1.5">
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
