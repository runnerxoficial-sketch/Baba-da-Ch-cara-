import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  ImagePlus,
  Link2,
  Loader2,
  Plus,
  RotateCcw,
  Save,
  Shield,
  Sparkles,
  Upload,
  X,
} from 'lucide-react';
import { CampeaoHistorico, RecopaEdicao, TimeCampeonato } from '../types/club';
import {
  collectKnownHistoricalTeamNames,
  comprimirEscudoParaBase64,
  isValidEscudoInput,
  normalizeTeamEscudoKey,
  sanitizeStoredEscudoUrl,
} from '../utils/teamEscudos';
import { TeamEscudo } from './TeamEscudo';

export interface EscudoSavePayload {
  timesEscudos: Record<string, string | undefined>;
  escudosEquipes: Record<string, string>;
}

interface EscudoManagerModalProps {
  isOpen: boolean;
  onClose: () => void;
  times: TimeCampeonato[];
  escudosEquipes: Record<string, string>;
  campeoesHistoricos: CampeaoHistorico[];
  recopas: RecopaEdicao[];
  initialTab?: 'atuais' | 'historicos';
  focusTeamId?: string | null;
  onSaveAndPublish: (
    payload: EscudoSavePayload
  ) => Promise<{ ok: boolean; error?: string }>;
}

export const EscudoManagerModal: React.FC<EscudoManagerModalProps> = ({
  isOpen,
  onClose,
  times,
  escudosEquipes,
  campeoesHistoricos,
  recopas,
  initialTab = 'atuais',
  focusTeamId = null,
  onSaveAndPublish,
}) => {
  const [activeTab, setActiveTab] = useState<'atuais' | 'historicos'>(initialTab);
  const [draftTimes, setDraftTimes] = useState<Record<string, string>>({});
  const [draftHistoricos, setDraftHistoricos] = useState<Record<string, string>>({});
  const [urlInputs, setUrlInputs] = useState<Record<string, string>>({});
  const [brokenKeys, setBrokenKeys] = useState<Record<string, boolean>>({});
  const [newTeamName, setNewTeamName] = useState('');
  const [customAddedNames, setCustomAddedNames] = useState<string[]>([]);
  const [busyKey, setBusyKey] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [feedback, setFeedback] = useState<{
    type: 'ok' | 'err';
    msg: string;
  } | null>(null);

  useEffect(() => {
    if (!isOpen) return;
    setActiveTab(initialTab);
    const tInit: Record<string, string> = {};
    const uInit: Record<string, string> = {};
    for (const t of times) {
      const val = sanitizeStoredEscudoUrl(t.escudoUrl) || '';
      tInit[t.id] = val;
      uInit[`team:${t.id}`] = val.startsWith('data:') ? '' : val;
    }
    const hInit: Record<string, string> = {};
    for (const [k, v] of Object.entries(escudosEquipes || {})) {
      const clean = sanitizeStoredEscudoUrl(v);
      if (clean) {
        hInit[k] = clean;
        uInit[`hist:${k}`] = clean.startsWith('data:') ? '' : clean;
      }
    }
    setDraftTimes(tInit);
    setDraftHistoricos(hInit);
    setUrlInputs(uInit);
    setBrokenKeys({});
    setCustomAddedNames([]);
    setNewTeamName('');
    setFeedback(null);
  }, [isOpen, initialTab, times, escudosEquipes]);

  const historicalTeams = useMemo(() => {
    const base = collectKnownHistoricalTeamNames(campeoesHistoricos, recopas, draftHistoricos);
    const seen = new Set(base.map((n) => normalizeTeamEscudoKey(n)));
    const extra: string[] = [];
    for (const c of customAddedNames) {
      const k = normalizeTeamEscudoKey(c);
      if (k && !seen.has(k)) {
        seen.add(k);
        extra.push(c);
      }
    }
    return [...extra, ...base];
  }, [campeoesHistoricos, recopas, draftHistoricos, customAddedNames]);

  const totalCustomBytes = useMemo(() => {
    let chars = 0;
    Object.values(draftTimes).forEach((v) => {
      if (v) chars += v.length;
    });
    Object.values(draftHistoricos).forEach((v) => {
      if (v) chars += v.length;
    });
    return Math.round(chars / 1024);
  }, [draftTimes, draftHistoricos]);

  if (!isOpen) return null;

  const handleUploadTeam = async (
    kind: 'team' | 'hist',
    keyOrId: string,
    file?: File | null
  ) => {
    if (!file) return;
    const lockId = `${kind}:${keyOrId}`;
    setBusyKey(lockId);
    setFeedback(null);
    try {
      const dataUrl = await comprimirEscudoParaBase64(file);
      setBrokenKeys((prev) => ({ ...prev, [lockId]: false }));
      if (kind === 'team') {
        setDraftTimes((prev) => ({ ...prev, [keyOrId]: dataUrl }));
      } else {
        setDraftHistoricos((prev) => ({ ...prev, [keyOrId]: dataUrl }));
      }
      setUrlInputs((prev) => ({ ...prev, [lockId]: '' }));
      const kb = Math.max(1, Math.round(dataUrl.length / 1024));
      setFeedback({
        type: 'ok',
        msg: `Escudo comprimido (${kb} KB) e pré-carregado. Clique em "Salvar e Publicar" para sincronizar.`,
      });
    } catch (err) {
      setFeedback({
        type: 'err',
        msg: err instanceof Error ? err.message : 'Falha ao processar imagem.',
      });
    } finally {
      setBusyKey(null);
    }
  };

  const handleApplyUrl = (kind: 'team' | 'hist', keyOrId: string) => {
    const lockId = `${kind}:${keyOrId}`;
    const raw = (urlInputs[lockId] || '').trim();
    if (!raw) {
      setFeedback({ type: 'err', msg: 'Cole uma URL válida (https://...) antes de aplicar.' });
      return;
    }
    if (!isValidEscudoInput(raw)) {
      setFeedback({
        type: 'err',
        msg: 'URL inválida. Use um endereço https://... ou caminho relativo (/...).',
      });
      return;
    }
    setBrokenKeys((prev) => ({ ...prev, [lockId]: false }));
    if (kind === 'team') {
      setDraftTimes((prev) => ({ ...prev, [keyOrId]: raw }));
    } else {
      setDraftHistoricos((prev) => ({ ...prev, [keyOrId]: raw }));
    }
    setFeedback({
      type: 'ok',
      msg: 'URL aplicada na prévia. Clique em "Salvar e Publicar" para confirmar.',
    });
  };

  const handleResetDefault = (kind: 'team' | 'hist', keyOrId: string) => {
    const lockId = `${kind}:${keyOrId}`;
    setBrokenKeys((prev) => ({ ...prev, [lockId]: false }));
    if (kind === 'team') {
      setDraftTimes((prev) => ({ ...prev, [keyOrId]: '' }));
    } else {
      setDraftHistoricos((prev) => {
        const next = { ...prev };
        delete next[keyOrId];
        return next;
      });
    }
    setUrlInputs((prev) => ({ ...prev, [lockId]: '' }));
    setFeedback({
      type: 'ok',
      msg: 'Restaurado para o emblema padrão oficial. Salve para aplicar a todos.',
    });
  };

  const handleAddHistoricalTeam = () => {
    const clean = newTeamName.trim();
    if (!clean) return;
    setCustomAddedNames((prev) => [clean, ...prev]);
    setNewTeamName('');
  };

  const handleSave = async () => {
    setSaving(true);
    setFeedback(null);
    try {
      const timesEscudos: Record<string, string | undefined> = {};
      for (const t of times) {
        const v = sanitizeStoredEscudoUrl(draftTimes[t.id]);
        timesEscudos[t.id] = v;
      }

      const cleanHistoricos: Record<string, string> = {};
      for (const [k, v] of Object.entries(draftHistoricos)) {
        const clean = sanitizeStoredEscudoUrl(v);
        if (clean) cleanHistoricos[k] = clean;
      }

      // Espelha também os times atuais pelo nome normalizado para garantir fallback em snapshots
      for (const t of times) {
        const v = timesEscudos[t.id];
        const norm = normalizeTeamEscudoKey(t.nomeTime);
        if (v && norm) {
          cleanHistoricos[norm] = v;
        } else if (!v && norm) {
          delete cleanHistoricos[norm];
        }
      }

      const res = await onSaveAndPublish({
        timesEscudos,
        escudosEquipes: cleanHistoricos,
      });

      if (!res.ok) {
        setFeedback({
          type: 'err',
          msg: res.error || 'Não foi possível publicar os escudos no Firestore.',
        });
      } else {
        setFeedback({
          type: 'ok',
          msg: 'Escudos salvos e sincronizados em tempo real com todos os perfis e telas!',
        });
      }
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 bg-black/80 backdrop-blur-sm flex items-center justify-center p-3 sm:p-5">
      <div className="w-full max-w-4xl max-h-[92vh] flex flex-col rounded-2xl bg-[#071716] border border-[#1E4742] shadow-2xl overflow-hidden text-white">
        {/* Header */}
        <div className="px-5 py-4 bg-[#0C2422] border-b border-[#153431] flex items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            <div className="w-10 h-10 rounded-xl bg-emerald-500/15 border border-emerald-400/30 flex items-center justify-center shrink-0">
              <Shield className="w-5 h-5 text-emerald-400" />
            </div>
            <div className="min-w-0">
              <h3 className="text-base sm:text-lg font-black text-white truncate">
                Gestão de Escudos das Equipes
              </h3>
              <p className="text-xs text-slate-400 truncate">
                Upload automático comprimido (PNG/WebP/SVG), URL externa ou emblema padrão oficial.
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-2 rounded-lg bg-white/5 hover:bg-white/10 text-slate-300 transition-colors"
            title="Fechar"
          >
            <X className="w-5 h-5" />
          </button>
        </div>

        {/* Tabs */}
        <div className="px-5 pt-3 pb-2 bg-[#091C1B] border-b border-[#153431] flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-2">
            <button
              type="button"
              onClick={() => setActiveTab('atuais')}
              className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-all ${
                activeTab === 'atuais'
                  ? 'bg-emerald-500 text-slate-950'
                  : 'bg-[#0C2422] text-slate-300 border border-[#153431] hover:border-emerald-500/40'
              }`}
            >
              12º Campeonato ({times.length})
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('historicos')}
              className={`px-3 py-1.5 rounded-lg text-xs font-bold transition-all ${
                activeTab === 'historicos'
                  ? 'bg-amber-400 text-slate-950'
                  : 'bg-[#0C2422] text-slate-300 border border-[#153431] hover:border-amber-400/40'
              }`}
            >
              Histórico, Recopa e Outros ({historicalTeams.length})
            </button>
          </div>
          <span className="text-[11px] font-bold text-slate-400">
            Peso total em nuvem:{' '}
            <span className={totalCustomBytes > 450 ? 'text-amber-300' : 'text-emerald-300'}>
              {totalCustomBytes} KB
            </span>
          </span>
        </div>

        {/* Feedback */}
        {feedback && (
          <div
            className={`mx-5 mt-3 px-3.5 py-2.5 rounded-xl border text-xs font-bold flex items-center gap-2 ${
              feedback.type === 'ok'
                ? 'bg-emerald-500/15 border-emerald-500/40 text-emerald-200'
                : 'bg-rose-500/15 border-rose-500/40 text-rose-200'
            }`}
          >
            {feedback.type === 'ok' ? (
              <CheckCircle2 className="w-4 h-4 shrink-0 text-emerald-400" />
            ) : (
              <AlertTriangle className="w-4 h-4 shrink-0 text-rose-400" />
            )}
            <span>{feedback.msg}</span>
          </div>
        )}

        {/* Body */}
        <div className="flex-1 overflow-y-auto p-5 space-y-3">
          {activeTab === 'atuais' && (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
              {times.map((team) => {
                const draftVal = draftTimes[team.id] ?? '';
                const lockId = `team:${team.id}`;
                const isHighlighted = focusTeamId === team.id;
                const isCustom = Boolean(draftVal);
                const isBroken = Boolean(brokenKeys[lockId]);

                return (
                  <div
                    key={team.id}
                    className={`rounded-2xl p-4 bg-[#0C2422] border transition-colors ${
                      isHighlighted
                        ? 'border-emerald-400 ring-1 ring-emerald-400/30'
                        : 'border-[#153431]'
                    }`}
                  >
                    <div className="flex items-start gap-3.5">
                      <TeamEscudo
                        team={team}
                        escudoUrlOverride={draftVal}
                        size="xl"
                        onImageError={() =>
                          setBrokenKeys((prev) => ({ ...prev, [lockId]: true }))
                        }
                      />
                      <div className="flex-1 min-w-0">
                        <div className="flex items-center justify-between gap-2">
                          <h4 className="font-black text-sm text-white truncate">
                            {team.nomeTime}
                          </h4>
                          <span
                            className={`text-[10px] font-black uppercase px-2 py-0.5 rounded-md border shrink-0 ${
                              isCustom
                                ? 'bg-emerald-500/15 border-emerald-500/35 text-emerald-300'
                                : 'bg-slate-800 border-slate-700 text-slate-300'
                            }`}
                          >
                            {isCustom ? 'Personalizado' : 'Padrão SVG'}
                          </span>
                        </div>
                        <p className="text-[11px] text-slate-400 mt-0.5">
                          Sigla: <strong className="text-slate-200">{team.sigla}</strong>
                          {draftVal.startsWith('data:') && (
                            <> • {Math.max(1, Math.round(draftVal.length / 1024))} KB</>
                          )}
                        </p>
                        {isBroken && (
                          <p className="text-[11px] text-amber-300 font-bold mt-1 flex items-center gap-1">
                            <AlertTriangle className="w-3.5 h-3.5" />
                            URL falhou ao carregar — exibindo escudo padrão.
                          </p>
                        )}
                      </div>
                    </div>

                    <div className="mt-3 pt-3 border-t border-[#153431] space-y-2">
                      <div className="flex flex-wrap items-center gap-2">
                        <label className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg bg-emerald-500 hover:bg-emerald-400 text-slate-950 font-black text-xs cursor-pointer transition-colors">
                          {busyKey === lockId ? (
                            <Loader2 className="w-3.5 h-3.5 animate-spin" />
                          ) : (
                            <Upload className="w-3.5 h-3.5" />
                          )}
                          <span>Enviar imagem</span>
                          <input
                            type="file"
                            accept="image/*"
                            className="hidden"
                            onChange={(e) => {
                              const file = e.target.files?.[0];
                              void handleUploadTeam('team', team.id, file);
                              e.target.value = '';
                            }}
                          />
                        </label>

                        {isCustom && (
                          <button
                            type="button"
                            onClick={() => handleResetDefault('team', team.id)}
                            className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-lg bg-white/5 hover:bg-white/10 border border-white/10 text-xs font-bold text-slate-200 transition-colors"
                          >
                            <RotateCcw className="w-3.5 h-3.5" />
                            Restaurar padrão
                          </button>
                        )}
                      </div>

                      <div className="flex items-center gap-1.5">
                        <div className="relative flex-1">
                          <Link2 className="w-3.5 h-3.5 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
                          <input
                            type="url"
                            value={urlInputs[lockId] || ''}
                            onChange={(e) =>
                              setUrlInputs((prev) => ({
                                ...prev,
                                [lockId]: e.target.value,
                              }))
                            }
                            placeholder="Ou cole https://... do escudo"
                            className="w-full pl-8 pr-2.5 py-1.5 rounded-lg bg-[#071716] border border-[#153431] focus:border-emerald-500 outline-none text-xs text-white placeholder:text-slate-500"
                          />
                        </div>
                        <button
                          type="button"
                          onClick={() => handleApplyUrl('team', team.id)}
                          className="px-2.5 py-1.5 rounded-lg bg-[#153431] hover:bg-[#1E4742] text-emerald-300 font-bold text-xs shrink-0"
                        >
                          Aplicar
                        </button>
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}

          {activeTab === 'historicos' && (
            <div className="space-y-4">
              {/* Adicionar equipe histórica manualmente */}
              <div className="rounded-xl p-3.5 bg-[#0C2422] border border-[#153431] flex flex-wrap items-center gap-2">
                <ImagePlus className="w-4 h-4 text-amber-400 shrink-0" />
                <input
                  type="text"
                  value={newTeamName}
                  onChange={(e) => setNewTeamName(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter') {
                      e.preventDefault();
                      handleAddHistoricalTeam();
                    }
                  }}
                  placeholder="Adicionar outra equipe (ex.: Arsenal, Seleção 2019...)"
                  className="flex-1 min-w-[200px] px-3 py-1.5 rounded-lg bg-[#071716] border border-[#153431] focus:border-amber-400 outline-none text-xs text-white placeholder:text-slate-500"
                />
                <button
                  type="button"
                  onClick={handleAddHistoricalTeam}
                  className="inline-flex items-center gap-1 px-3 py-1.5 rounded-lg bg-amber-400 hover:bg-amber-300 text-slate-950 font-black text-xs"
                >
                  <Plus className="w-3.5 h-3.5" />
                  Adicionar
                </button>
              </div>

              <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                {historicalTeams.map((teamName) => {
                  const key = normalizeTeamEscudoKey(teamName);
                  const draftVal = draftHistoricos[key] ?? '';
                  const lockId = `hist:${key}`;
                  const isCustom = Boolean(draftVal);
                  const isBroken = Boolean(brokenKeys[lockId]);

                  return (
                    <div
                      key={key}
                      className="rounded-2xl p-3.5 bg-[#0C2422] border border-[#153431]"
                    >
                      <div className="flex items-center gap-3">
                        <TeamEscudo
                          nomeTime={teamName}
                          escudoUrlOverride={draftVal}
                          size="lg"
                          onImageError={() =>
                            setBrokenKeys((prev) => ({ ...prev, [lockId]: true }))
                          }
                        />
                        <div className="flex-1 min-w-0">
                          <div className="flex items-center justify-between gap-2">
                            <p className="text-sm font-black text-white truncate">{teamName}</p>
                            <span
                              className={`text-[10px] font-black uppercase px-2 py-0.5 rounded-md border shrink-0 ${
                                isCustom
                                  ? 'bg-amber-400/15 border-amber-400/35 text-amber-300'
                                  : 'bg-slate-800 border-slate-700 text-slate-300'
                              }`}
                            >
                              {isCustom ? 'Personalizado' : 'Padrão'}
                            </span>
                          </div>
                          {isBroken && (
                            <p className="text-[11px] text-amber-300 font-bold mt-0.5">
                              URL falhou — usando escudo padrão.
                            </p>
                          )}
                        </div>
                      </div>

                      <div className="mt-2.5 pt-2.5 border-t border-[#153431] space-y-2">
                        <div className="flex flex-wrap items-center gap-2">
                          <label className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-lg bg-amber-400 hover:bg-amber-300 text-slate-950 font-black text-xs cursor-pointer">
                            {busyKey === lockId ? (
                              <Loader2 className="w-3.5 h-3.5 animate-spin" />
                            ) : (
                              <Upload className="w-3.5 h-3.5" />
                            )}
                            <span>Upload</span>
                            <input
                              type="file"
                              accept="image/*"
                              className="hidden"
                              onChange={(e) => {
                                const file = e.target.files?.[0];
                                void handleUploadTeam('hist', key, file);
                                e.target.value = '';
                              }}
                            />
                          </label>
                          {isCustom && (
                            <button
                              type="button"
                              onClick={() => handleResetDefault('hist', key)}
                              className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg bg-white/5 hover:bg-white/10 text-xs font-bold text-slate-200"
                            >
                              <RotateCcw className="w-3 h-3" />
                              Padrão
                            </button>
                          )}
                        </div>
                        <div className="flex items-center gap-1.5">
                          <input
                            type="url"
                            value={urlInputs[lockId] || ''}
                            onChange={(e) =>
                              setUrlInputs((prev) => ({
                                ...prev,
                                [lockId]: e.target.value,
                              }))
                            }
                            placeholder="Ou URL https://..."
                            className="flex-1 px-2.5 py-1 rounded-lg bg-[#071716] border border-[#153431] focus:border-amber-400 outline-none text-xs text-white placeholder:text-slate-500"
                          />
                          <button
                            type="button"
                            onClick={() => handleApplyUrl('hist', key)}
                            className="px-2.5 py-1 rounded-lg bg-[#153431] hover:bg-[#1E4742] text-amber-300 font-bold text-xs"
                          >
                            Aplicar
                          </button>
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}
        </div>

        {/* Footer */}
        <div className="px-5 py-3.5 bg-[#0C2422] border-t border-[#153431] flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-1.5 text-[11px] text-slate-400">
            <Sparkles className="w-3.5 h-3.5 text-emerald-400 shrink-0" />
            <span>
              Se alguma imagem externa falhar, o emblema padrão assume automaticamente sem ícones quebrados.
            </span>
          </div>
          <div className="flex items-center gap-2 ml-auto">
            <button
              type="button"
              onClick={onClose}
              className="px-4 py-2 rounded-xl bg-white/5 hover:bg-white/10 text-xs font-bold text-slate-200"
            >
              Fechar
            </button>
            <button
              type="button"
              disabled={saving}
              onClick={() => void handleSave()}
              className="inline-flex items-center gap-2 px-4 py-2 rounded-xl bg-emerald-500 hover:bg-emerald-400 disabled:opacity-50 text-slate-950 font-black text-xs shadow-lg shadow-emerald-950/50 transition-all"
            >
              {saving ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : (
                <Save className="w-4 h-4" />
              )}
              <span>{saving ? 'Publicando...' : 'Salvar e Publicar no Firestore'}</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
