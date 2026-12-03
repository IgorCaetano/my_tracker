import React, { useEffect, useMemo, useState } from 'react';
import {
  Archive,
  ArchiveRestore,
  Edit3,
  FolderOpen,
  Plus,
  Search,
  Tag,
  Trash2,
  X,
} from 'lucide-react';
import type { Project, WorkSession } from '../../../shared/types';
import { DEFAULT_PALETTE, formatDateTimeBR, formatDurationCompact } from '../../../shared/datetime';
import { useAppStore } from '../stores/AppStoreContext';
import { SessionEditorModal, sessionToEditorProps } from '../components/modals/SessionEditorModal';

export const ProjectsPage: React.FC = () => {
  const {
    projects,
    labels,
    dataVersion,
    createProject,
    updateProject,
    toggleProjectArchive,
    deleteProject,
    createLabel,
    deleteLabel,
    updateSession,
    deleteSession,
    pushToast,
  } = useAppStore();

  const [selectedProjectId, setSelectedProjectId] = useState<number | null>(null);
  const [projectSearch, setProjectSearch] = useState('');
  const [filterLabelId, setFilterLabelId] = useState<number | null>(null);
  const [showArchived, setShowArchived] = useState(false);

  const [sessionSearch, setSessionSearch] = useState('');
  const [sessions, setSessions] = useState<WorkSession[]>([]);
  const [editingSession, setEditingSession] = useState<WorkSession | null>(null);

  // Project Modal
  const [projectModalOpen, setProjectModalOpen] = useState(false);
  const [editingProject, setEditingProject] = useState<Project | null>(null);
  const [projName, setProjName] = useState('');
  const [projDesc, setProjDesc] = useState('');
  const [projColor, setProjColor] = useState('#8A05BE');
  const [projLabelIds, setProjLabelIds] = useState<number[]>([]);
  const [newLabelName, setNewLabelName] = useState('');

  // Label Manager Modal
  const [labelsModalOpen, setLabelsModalOpen] = useState(false);
  const [lblInputName, setLblInputName] = useState('');
  const [lblInputColor, setLblInputColor] = useState('#8A05BE');

  const filteredProjects = useMemo(() => {
    return projects.filter((p) => {
      if (!showArchived && p.archived) return false;
      if (projectSearch.trim() && !p.name.toLowerCase().includes(projectSearch.trim().toLowerCase())) return false;
      if (filterLabelId !== null && !p.labels.some((l) => l.id === filterLabelId)) return false;
      return true;
    });
  }, [projects, showArchived, projectSearch, filterLabelId]);

  useEffect(() => {
    if (filteredProjects.length > 0 && !filteredProjects.some((p) => p.id === selectedProjectId)) {
      setSelectedProjectId(filteredProjects[0].id);
    } else if (filteredProjects.length === 0) {
      setSelectedProjectId(null);
    }
  }, [filteredProjects, selectedProjectId]);

  const selectedProject = useMemo(
    () => projects.find((p) => p.id === selectedProjectId) ?? null,
    [projects, selectedProjectId]
  );

  useEffect(() => {
    if (selectedProjectId === null) {
      setSessions([]);
      return;
    }
    let active = true;
    window.api.sessions
      .list({
        viewMode: 'custom',
        projectIds: [selectedProjectId],
        search: sessionSearch || undefined,
      })
      .then((res) => {
        if (active) setSessions(res);
      })
      .catch(console.error);
    return () => {
      active = false;
    };
  }, [selectedProjectId, sessionSearch, dataVersion]);

  const openNewProject = () => {
    setEditingProject(null);
    setProjName('');
    setProjDesc('');
    setProjColor(DEFAULT_PALETTE[projects.length % DEFAULT_PALETTE.length]);
    setProjLabelIds([]);
    setNewLabelName('');
    setProjectModalOpen(true);
  };

  const openEditProject = (proj: Project) => {
    setEditingProject(proj);
    setProjName(proj.name);
    setProjDesc(proj.description);
    setProjColor(proj.color);
    setProjLabelIds(proj.labels.map((l) => l.id));
    setNewLabelName('');
    setProjectModalOpen(true);
  };

  const handleAddLabelInline = async () => {
    const clean = newLabelName.trim();
    if (!clean) return;
    const created = await createLabel(clean);
    if (!projLabelIds.includes(created.id)) {
      setProjLabelIds((prev) => [...prev, created.id]);
    }
    setNewLabelName('');
  };

  const handleSaveProject = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!projName.trim()) return;
    try {
      if (editingProject) {
        await updateProject({
          id: editingProject.id,
          name: projName.trim(),
          description: projDesc.trim(),
          color: projColor,
          labelIds: projLabelIds,
        });
        pushToast('Projeto atualizado!', 'success');
      } else {
        const created = await createProject({
          name: projName.trim(),
          description: projDesc.trim(),
          color: projColor,
          labelIds: projLabelIds,
        });
        setSelectedProjectId(created.id);
        pushToast('Projeto criado!', 'success');
      }
      setProjectModalOpen(false);
    } catch (err) {
      pushToast((err as Error).message, 'error');
    }
  };

  return (
    <div className="max-w-7xl mx-auto space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">Projetos & Histórico</h1>
          <p className="text-sm text-zinc-500 dark:text-zinc-400">
            Cadastre projetos, etiquetas e edite anotações ou tarefas de qualquer sessão concluída.
          </p>
        </div>
        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => setLabelsModalOpen(true)}
            className="inline-flex items-center gap-1.5 px-3.5 py-2 rounded-xl border border-zinc-300 dark:border-zinc-700 hover:bg-zinc-100 dark:hover:bg-zinc-800 text-sm font-medium cursor-pointer"
          >
            <Tag className="w-4 h-4 text-purple-500" />
            Etiquetas ({labels.length})
          </button>
          <button
            type="button"
            onClick={openNewProject}
            className="inline-flex items-center gap-1.5 px-4 py-2 rounded-xl bg-purple-600 hover:bg-purple-700 text-white text-sm font-semibold cursor-pointer"
          >
            <Plus className="w-4 h-4" />
            Novo Projeto
          </button>
        </div>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-12 gap-6">
        {/* Left: Project List */}
        <div className="lg:col-span-4 rounded-2xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 p-4 space-y-3 shadow-sm h-fit">
          <div className="relative">
            <Search className="w-4 h-4 text-zinc-400 absolute left-3 top-2.5" />
            <input
              type="text"
              value={projectSearch}
              onChange={(e) => setProjectSearch(e.target.value)}
              placeholder="Buscar projeto..."
              className="w-full rounded-xl border border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-950 pl-9 pr-3 py-2 text-sm"
            />
          </div>

          <div className="flex items-center justify-between gap-2 text-xs">
            <select
              value={filterLabelId ?? ''}
              onChange={(e) => setFilterLabelId(e.target.value ? Number(e.target.value) : null)}
              className="flex-1 rounded-lg border border-zinc-200 dark:border-zinc-800 bg-zinc-50 dark:bg-zinc-950 px-2.5 py-1.5"
            >
              <option value="">Todas as etiquetas</option>
              {labels.map((l) => (
                <option key={l.id} value={l.id}>
                  {l.name}
                </option>
              ))}
            </select>

            <label className="inline-flex items-center gap-1.5 cursor-pointer text-zinc-500">
              <input
                type="checkbox"
                checked={showArchived}
                onChange={(e) => setShowArchived(e.target.checked)}
                className="rounded text-purple-600"
              />
              Arquivados
            </label>
          </div>

          <div className="space-y-1.5 max-h-[62vh] overflow-y-auto pr-1">
            {filteredProjects.length === 0 ? (
              <div className="text-center py-8 text-xs text-zinc-400 italic">Nenhum projeto encontrado.</div>
            ) : (
              filteredProjects.map((p) => {
                const isSelected = p.id === selectedProjectId;
                return (
                  <button
                    key={p.id}
                    type="button"
                    onClick={() => setSelectedProjectId(p.id)}
                    className={`w-full text-left rounded-xl p-3 border transition-all cursor-pointer ${
                      isSelected
                        ? 'border-purple-500 bg-purple-500/10'
                        : 'border-zinc-200 dark:border-zinc-800 hover:bg-zinc-50 dark:hover:bg-zinc-800/60'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="flex items-center gap-2 min-w-0">
                        <span className="w-3 h-3 rounded-full shrink-0" style={{ backgroundColor: p.color }} />
                        <span className="font-semibold text-sm truncate">{p.name}</span>
                      </span>
                      <span className="text-xs font-mono text-zinc-500 dark:text-zinc-400 shrink-0">
                        {formatDurationCompact(p.totalMinutes ?? 0)}
                      </span>
                    </div>
                    {p.labels.length > 0 && (
                      <div className="flex flex-wrap gap-1 mt-2">
                        {p.labels.map((l) => (
                          <span
                            key={l.id}
                            className="px-1.5 py-0.5 rounded text-[10px] font-semibold text-white"
                            style={{ backgroundColor: l.color }}
                          >
                            {l.name}
                          </span>
                        ))}
                      </div>
                    )}
                  </button>
                );
              })
            )}
          </div>
        </div>

        {/* Right: Project Details & Session History */}
        <div className="lg:col-span-8 space-y-4">
          {!selectedProject ? (
            <div className="rounded-2xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 p-12 text-center text-zinc-400">
              <FolderOpen className="w-12 h-12 mx-auto mb-3 opacity-30" />
              Selecione ou crie um projeto para visualizar seu histórico.
            </div>
          ) : (
            <>
              {/* Project Detail Header */}
              <div
                className="rounded-2xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 p-5 shadow-sm border-t-4 space-y-3"
                style={{ borderTopColor: selectedProject.color }}
              >
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <div className="flex items-center gap-2">
                      <h2 className="text-xl font-bold">{selectedProject.name}</h2>
                      {selectedProject.archived && (
                        <span className="px-2 py-0.5 rounded-md text-xs bg-zinc-500/20 text-zinc-400">
                          Arquivado
                        </span>
                      )}
                    </div>
                    <p className="text-xs text-zinc-500 dark:text-zinc-400 mt-1">
                      Total acumulado: <strong>{formatDurationCompact(selectedProject.totalMinutes ?? 0)}</strong> em{' '}
                      <strong>{selectedProject.sessionCount ?? 0}</strong> sessões
                    </p>
                  </div>

                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => openEditProject(selectedProject)}
                      className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl border border-zinc-200 dark:border-zinc-700 hover:bg-zinc-100 dark:hover:bg-zinc-800 text-xs font-semibold cursor-pointer"
                    >
                      <Edit3 className="w-3.5 h-3.5" />
                      Editar
                    </button>
                    <button
                      type="button"
                      onClick={() => void toggleProjectArchive(selectedProject.id)}
                      className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl border border-zinc-200 dark:border-zinc-700 hover:bg-zinc-100 dark:hover:bg-zinc-800 text-xs font-semibold cursor-pointer"
                    >
                      {selectedProject.archived ? (
                        <>
                          <ArchiveRestore className="w-3.5 h-3.5" /> Desarquivar
                        </>
                      ) : (
                        <>
                          <Archive className="w-3.5 h-3.5" /> Arquivar
                        </>
                      )}
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        if (window.confirm(`Excluir o projeto "${selectedProject.name}"? As sessões ficarão sem vínculo.`)) {
                          void deleteProject(selectedProject.id);
                        }
                      }}
                      className="p-1.5 rounded-xl text-zinc-400 hover:text-red-500 hover:bg-red-500/10 cursor-pointer"
                      title="Excluir projeto"
                    >
                      <Trash2 className="w-4 h-4" />
                    </button>
                  </div>
                </div>

                {selectedProject.labels.length > 0 && (
                  <div className="flex flex-wrap gap-1.5">
                    {selectedProject.labels.map((l) => (
                      <span
                        key={l.id}
                        className="px-2.5 py-0.5 rounded-md text-xs font-semibold text-white"
                        style={{ backgroundColor: l.color }}
                      >
                        {l.name}
                      </span>
                    ))}
                  </div>
                )}

                <p className="text-sm text-zinc-600 dark:text-zinc-300 whitespace-pre-wrap">
                  {selectedProject.description || <span className="italic text-zinc-400">Sem descrição.</span>}
                </p>
              </div>

              {/* Search inside project history */}
              <div className="relative">
                <Search className="w-4 h-4 text-zinc-400 absolute left-3.5 top-3" />
                <input
                  type="text"
                  value={sessionSearch}
                  onChange={(e) => setSessionSearch(e.target.value)}
                  placeholder="Pesquisar nas anotações e tarefas deste projeto..."
                  className="w-full rounded-xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 pl-10 pr-4 py-2.5 text-sm shadow-sm"
                />
              </div>

              {/* Sessions Timeline */}
              <div className="space-y-3">
                {sessions.length === 0 ? (
                  <div className="rounded-2xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 p-8 text-center text-sm text-zinc-400 italic">
                    Nenhuma sessão registrada para este projeto.
                  </div>
                ) : (
                  sessions.map((s) => (
                    <div
                      key={s.id}
                      className="rounded-2xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 p-4 border-l-4 shadow-sm space-y-2"
                      style={{ borderLeftColor: selectedProject.color }}
                    >
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex items-center gap-2.5">
                          <span className="text-lg font-bold">{formatDurationCompact(s.durationMin)}</span>
                          <span className="text-xs font-mono text-zinc-500 dark:text-zinc-400">
                            {formatDateTimeBR(s.startedAt)} → {formatDateTimeBR(s.endedAt)}
                          </span>
                          {s.recoveredFromCrash && (
                            <span className="px-2 py-0.5 rounded text-[10px] font-semibold bg-amber-500/15 text-amber-500">
                              Recuperado
                            </span>
                          )}
                        </div>
                        <div className="flex items-center gap-1">
                          <button
                            type="button"
                            onClick={() => setEditingSession(s)}
                            className="inline-flex items-center gap-1 px-2.5 py-1 rounded-lg border border-zinc-200 dark:border-zinc-700 hover:bg-zinc-100 dark:hover:bg-zinc-800 text-xs font-medium cursor-pointer"
                          >
                            <Edit3 className="w-3.5 h-3.5" />
                            Editar
                          </button>
                          <button
                            type="button"
                            onClick={() => void deleteSession(s.id)}
                            className="p-1.5 rounded-lg text-zinc-400 hover:text-red-500 hover:bg-red-500/10 cursor-pointer"
                          >
                            <Trash2 className="w-4 h-4" />
                          </button>
                        </div>
                      </div>

                      {s.tasks && s.tasks.length > 0 && (
                        <div className="flex flex-wrap gap-1.5">
                          {s.tasks.map((t) => (
                            <span
                              key={t.id}
                              className={`text-xs px-2 py-0.5 rounded-md border ${
                                t.done
                                  ? 'border-emerald-500/30 bg-emerald-500/10 text-emerald-600 dark:text-emerald-300'
                                  : 'border-zinc-300 dark:border-zinc-700 text-zinc-500'
                              }`}
                            >
                              {t.done ? '✓ ' : '○ '}
                              {t.text}
                            </span>
                          ))}
                        </div>
                      )}

                      <p className="text-sm text-zinc-700 dark:text-zinc-300 whitespace-pre-wrap">
                        {s.summary || <span className="italic text-zinc-400">Sem descrição.</span>}
                      </p>
                    </div>
                  ))
                )}
              </div>
            </>
          )}
        </div>
      </div>

      {/* Create / Edit Project Modal */}
      {projectModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 backdrop-blur-sm p-4">
          <div className="w-full max-w-lg rounded-2xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 shadow-2xl overflow-hidden">
            <div className="px-6 py-4 border-b border-zinc-200 dark:border-zinc-800 flex items-center justify-between">
              <h2 className="text-lg font-bold">{editingProject ? 'Editar Projeto' : 'Novo Projeto'}</h2>
              <button
                type="button"
                onClick={() => setProjectModalOpen(false)}
                className="p-1.5 rounded-lg hover:bg-zinc-100 dark:hover:bg-zinc-800 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <form onSubmit={(e) => void handleSaveProject(e)} className="p-6 space-y-4">
              <div>
                <label className="block text-xs font-semibold text-zinc-500 dark:text-zinc-400 mb-1">Nome</label>
                <input
                  type="text"
                  required
                  value={projName}
                  onChange={(e) => setProjName(e.target.value)}
                  className="w-full rounded-xl border border-zinc-300 dark:border-zinc-700 bg-zinc-50 dark:bg-zinc-950 px-3 py-2 text-sm"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-zinc-500 dark:text-zinc-400 mb-1">Descrição</label>
                <textarea
                  rows={3}
                  value={projDesc}
                  onChange={(e) => setProjDesc(e.target.value)}
                  className="w-full rounded-xl border border-zinc-300 dark:border-zinc-700 bg-zinc-50 dark:bg-zinc-950 px-3 py-2 text-sm"
                />
              </div>

              <div>
                <label className="block text-xs font-semibold text-zinc-500 dark:text-zinc-400 mb-1.5">Cor</label>
                <div className="flex flex-wrap gap-2">
                  {DEFAULT_PALETTE.map((c) => (
                    <button
                      key={c}
                      type="button"
                      onClick={() => setProjColor(c)}
                      className={`w-7 h-7 rounded-full cursor-pointer ${
                        projColor === c ? 'scale-110 ring-2 ring-offset-2 ring-purple-500 dark:ring-offset-zinc-900' : ''
                      }`}
                      style={{ backgroundColor: c }}
                    />
                  ))}
                </div>
              </div>

              <div className="space-y-2">
                <label className="block text-xs font-semibold text-zinc-500 dark:text-zinc-400">Etiquetas</label>
                <div className="flex flex-wrap gap-1.5">
                  {labels.map((l) => {
                    const selected = projLabelIds.includes(l.id);
                    return (
                      <button
                        key={l.id}
                        type="button"
                        onClick={() =>
                          setProjLabelIds((prev) =>
                            selected ? prev.filter((id) => id !== l.id) : [...prev, l.id]
                          )
                        }
                        className={`px-2.5 py-1 rounded-lg text-xs font-semibold border transition-all cursor-pointer ${
                          selected
                            ? 'text-white border-transparent shadow-sm'
                            : 'border-zinc-300 dark:border-zinc-700 text-zinc-600 dark:text-zinc-300'
                        }`}
                        style={selected ? { backgroundColor: l.color } : undefined}
                      >
                        {l.name}
                      </button>
                    );
                  })}
                </div>
                <div className="flex gap-2 pt-1">
                  <input
                    type="text"
                    value={newLabelName}
                    onChange={(e) => setNewLabelName(e.target.value)}
                    onKeyDown={(e) => {
                      if (e.key === 'Enter') {
                        e.preventDefault();
                        void handleAddLabelInline();
                      }
                    }}
                    placeholder="Criar nova etiqueta..."
                    className="flex-1 rounded-xl border border-zinc-300 dark:border-zinc-700 bg-zinc-50 dark:bg-zinc-950 px-3 py-1.5 text-xs"
                  />
                  <button
                    type="button"
                    onClick={() => void handleAddLabelInline()}
                    className="px-3 py-1.5 rounded-xl bg-zinc-200 dark:bg-zinc-800 hover:bg-zinc-300 dark:hover:bg-zinc-700 text-xs font-semibold cursor-pointer"
                  >
                    + Etiqueta
                  </button>
                </div>
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <button
                  type="button"
                  onClick={() => setProjectModalOpen(false)}
                  className="px-4 py-2 rounded-xl bg-zinc-200 dark:bg-zinc-800 text-sm cursor-pointer"
                >
                  Cancelar
                </button>
                <button
                  type="submit"
                  className="px-5 py-2 rounded-xl bg-purple-600 hover:bg-purple-700 text-white text-sm font-semibold cursor-pointer"
                >
                  Salvar Projeto
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Label Manager Modal */}
      {labelsModalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 backdrop-blur-sm p-4">
          <div className="w-full max-w-md rounded-2xl border border-zinc-200 dark:border-zinc-800 bg-white dark:bg-zinc-900 shadow-2xl p-6 space-y-4">
            <div className="flex items-center justify-between">
              <h2 className="text-lg font-bold">Gerenciar Etiquetas</h2>
              <button
                type="button"
                onClick={() => setLabelsModalOpen(false)}
                className="p-1.5 rounded-lg hover:bg-zinc-100 dark:hover:bg-zinc-800 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <div className="flex gap-2">
              <input
                type="text"
                value={lblInputName}
                onChange={(e) => setLblInputName(e.target.value)}
                placeholder="Nome da etiqueta..."
                className="flex-1 rounded-xl border border-zinc-300 dark:border-zinc-700 bg-zinc-50 dark:bg-zinc-950 px-3 py-2 text-sm"
              />
              <input
                type="color"
                value={lblInputColor}
                onChange={(e) => setLblInputColor(e.target.value)}
                className="w-10 h-10 rounded-xl cursor-pointer bg-transparent border-0"
              />
              <button
                type="button"
                onClick={async () => {
                  if (!lblInputName.trim()) return;
                  await createLabel(lblInputName.trim(), lblInputColor);
                  setLblInputName('');
                }}
                className="px-3 py-2 rounded-xl bg-purple-600 text-white text-sm font-semibold cursor-pointer"
              >
                Criar
              </button>
            </div>

            <div className="space-y-2 max-h-64 overflow-y-auto">
              {labels.map((l) => (
                <div
                  key={l.id}
                  className="flex items-center justify-between rounded-xl border border-zinc-200 dark:border-zinc-800 px-3 py-2"
                >
                  <span className="flex items-center gap-2 text-sm font-medium">
                    <span className="w-3 h-3 rounded-full" style={{ backgroundColor: l.color }} />
                    {l.name}
                  </span>
                  <button
                    type="button"
                    onClick={() => void deleteLabel(l.id)}
                    className="text-zinc-400 hover:text-red-500 cursor-pointer"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* Edit Session Modal */}
      {editingSession && (
        <SessionEditorModal
          isOpen={Boolean(editingSession)}
          mode="edit"
          projects={projects}
          {...sessionToEditorProps(editingSession)}
          onClose={() => setEditingSession(null)}
          onSave={async (payload) => {
            await updateSession({
              id: editingSession.id,
              projectId: payload.projectId,
              startedAt: payload.startedAt,
              endedAt: payload.endedAt,
              durationMin: payload.durationMin,
              activeSegments: payload.activeSegments,
              summary: payload.summary,
              tasks: payload.tasks,
            });
            pushToast('Sessão atualizada!', 'success');
          }}
        />
      )}
    </div>
  );
};

