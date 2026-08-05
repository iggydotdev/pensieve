import React, { useState } from 'react';
import { DragDropContext, Droppable, Draggable, DropResult } from '@hello-pangea/dnd';
import { NoteMetadata } from '../types';
import { CheckSquare, Plus, Calendar, Tag, AlertCircle, Link2, Clock, CheckCircle2, Mic, MicOff, Volume2 } from 'lucide-react';
import { useDictation } from '../hooks/useDictation';

interface KanbanBoardProps {
  tasks: NoteMetadata[];
  onUpdateTaskStatus: (filename: string, newStatus: string) => Promise<void>;
  onNavigateToNote: (filename: string) => void;
  onQuickCreateTask: () => void;
}

const COLUMNS = [
  { id: 'backlog', title: 'Backlog', color: 'border-slate-700 bg-slate-900/40 text-slate-400' },
  { id: 'todo', title: 'To Do', color: 'border-purple-500/40 bg-purple-950/20 text-purple-300' },
  { id: 'in_progress', title: 'In Progress', color: 'border-cyan-500/40 bg-cyan-950/20 text-cyan-300' },
  { id: 'done', title: 'Done', color: 'border-emerald-500/40 bg-emerald-950/20 text-emerald-300' },
];

export const KanbanBoard: React.FC<KanbanBoardProps> = ({
  tasks,
  onUpdateTaskStatus,
  onNavigateToNote,
  onQuickCreateTask,
}) => {
  const [updatingTaskId, setUpdatingTaskId] = useState<string | null>(null);
  const [isDictatingTask, setIsDictatingTask] = useState(false);
  const [dictatedTaskTitle, setDictatedTaskTitle] = useState('');

  const {
    isListening,
    interimTranscript,
    error: dictationError,
    isSupported: isDictationSupported,
    toggleListening,
    stopListening,
  } = useDictation({
    onResult: (text, isFinal) => {
      if (isFinal && text && isDictatingTask) {
        setDictatedTaskTitle((prev) => (prev ? `${prev} ${text}` : text));
      }
    },
  });

  const handleStartDictateTask = () => {
    setIsDictatingTask(true);
    setDictatedTaskTitle('');
    toggleListening();
  };

  const handleStopDictateTask = () => {
    stopListening();
    setIsDictatingTask(false);
  };

  const handleCancelDictateTask = () => {
    stopListening();
    setIsDictatingTask(false);
    setDictatedTaskTitle('');
  };

  const handleDragEnd = async (result: DropResult) => {
    const { destination, source, draggableId } = result;

    if (!destination) return;
    if (destination.droppableId === source.droppableId && destination.index === source.index) {
      return;
    }

    const newStatus = destination.droppableId;
    setUpdatingTaskId(draggableId);

    try {
      await onUpdateTaskStatus(draggableId, newStatus);
    } catch (err) {
      console.error('Failed to update status:', err);
    } finally {
      setUpdatingTaskId(null);
    }
  };

  const getPriorityBadge = (priority?: string) => {
    switch (priority?.toLowerCase()) {
      case 'urgent':
      case 'high':
        return <span className="px-2 py-0.5 rounded bg-red-500/20 text-red-300 border border-red-500/30 text-[10px] font-semibold">High</span>;
      case 'medium':
        return <span className="px-2 py-0.5 rounded bg-amber-500/20 text-amber-300 border border-amber-500/30 text-[10px]">Medium</span>;
      case 'low':
        return <span className="px-2 py-0.5 rounded bg-slate-800 text-slate-400 text-[10px]">Low</span>;
      default:
        return null;
    }
  };

  return (
    <div className="flex-1 flex flex-col h-full bg-slate-950/90 overflow-hidden p-6">
      {/* Kanban Header */}
      <div className="flex items-center justify-between mb-6">
        <div>
          <h2 className="text-xl font-bold text-white flex items-center gap-2">
            <CheckSquare className="w-5 h-5 text-cyan-400" />
            Task Kanban Board
          </h2>
          <p className="text-xs text-slate-400 mt-1">
            Drag cards between columns to update frontmatter <code className="text-cyan-300">status</code> and auto-commit to Git.
          </p>
        </div>

        <div className="flex items-center gap-2">
          {/* Dictate Task Button */}
          {isDictationSupported && !isDictatingTask && (
            <button
              onClick={handleStartDictateTask}
              className="flex items-center gap-2 px-4 py-2 bg-slate-900 hover:bg-slate-800 text-slate-200 border border-slate-700 font-medium text-xs rounded-xl shadow transition-all"
              title="Dictate a new task title"
            >
              <Mic className="w-4 h-4 text-purple-400" />
              Dictate Task
            </button>
          )}

          <button
            onClick={onQuickCreateTask}
            className="flex items-center gap-2 px-4 py-2 bg-gradient-to-r from-cyan-600 to-teal-600 hover:from-cyan-500 hover:to-teal-500 text-white font-medium text-xs rounded-xl shadow-lg transition-all active:scale-95"
          >
            <Plus className="w-4 h-4" />
            Create Task File
          </button>
        </div>
      </div>

      {/* Dictation Recording Banner */}
      {isDictatingTask && (
        <div className="mb-4 p-3 rounded-xl border border-red-500/30 bg-red-950/30 flex items-center gap-3 animate-fade-in">
          <Volume2 className="w-4 h-4 text-red-400 animate-pulse shrink-0" />
          <div className="flex-1 min-w-0">
            <div className="flex items-center gap-2 mb-1">
              <span className="text-xs font-semibold text-red-300">DICTATING TASK</span>
              {isListening && <span className="w-2 h-2 rounded-full bg-red-500 animate-pulse"></span>}
            </div>
            <p className="text-sm text-white truncate">
              {dictatedTaskTitle || interimTranscript || <span className="text-slate-400 italic">Speak your task title...</span>}
            </p>
            {interimTranscript && dictatedTaskTitle && (
              <p className="text-xs text-slate-400 italic mt-0.5 truncate">{interimTranscript}</p>
            )}
            {dictationError && (
              <p className="text-xs text-amber-400 mt-0.5">⚠ {dictationError}</p>
            )}
          </div>
          <div className="flex items-center gap-2 shrink-0">
            {isListening ? (
              <button
                onClick={handleStopDictateTask}
                className="flex items-center gap-1 px-3 py-1.5 bg-red-500/20 text-red-300 rounded-lg border border-red-500/30 hover:bg-red-500/30 text-xs font-semibold transition-colors"
              >
                <MicOff className="w-3.5 h-3.5" />
                Done
              </button>
            ) : (
              <button
                onClick={() => toggleListening()}
                className="flex items-center gap-1 px-3 py-1.5 bg-purple-500/20 text-purple-300 rounded-lg border border-purple-500/30 hover:bg-purple-500/30 text-xs font-semibold transition-colors"
              >
                <Mic className="w-3.5 h-3.5" />
                Resume
              </button>
            )}
            <button
              onClick={handleCancelDictateTask}
              className="px-2 py-1.5 text-slate-400 hover:text-white text-xs rounded-lg hover:bg-slate-800 transition-colors"
            >
              Cancel
            </button>
          </div>
        </div>
      )}

      {/* Columns Grid */}
      <DragDropContext onDragEnd={handleDragEnd}>
        <div className="flex-1 grid grid-cols-4 gap-4 min-h-0 overflow-x-auto">
          {COLUMNS.map((col) => {
            const columnTasks = tasks.filter((t) => (t.status || 'todo') === col.id);

            return (
              <div
                key={col.id}
                className={`flex flex-col h-full rounded-2xl border ${col.color} p-4 glass-panel overflow-hidden`}
              >
                {/* Column Title */}
                <div className="flex items-center justify-between pb-3 mb-3 border-b border-slate-800/80">
                  <h3 className="font-semibold text-sm flex items-center gap-2">
                    {col.id === 'done' ? (
                      <CheckCircle2 className="w-4 h-4 text-emerald-400" />
                    ) : col.id === 'in_progress' ? (
                      <Clock className="w-4 h-4 text-cyan-400" />
                    ) : (
                      <AlertCircle className="w-4 h-4 text-purple-400" />
                    )}
                    {col.title}
                  </h3>
                  <span className="px-2 py-0.5 rounded-full bg-slate-900 border border-slate-800 text-xs font-mono font-bold text-slate-300">
                    {columnTasks.length}
                  </span>
                </div>

                {/* Droppable Card Area */}
                <Droppable droppableId={col.id}>
                  {(provided, snapshot) => (
                    <div
                      ref={provided.innerRef}
                      {...provided.droppableProps}
                      className={`flex-1 overflow-y-auto space-y-3 pr-1 rounded-xl transition-colors ${
                        snapshot.isDraggingOver ? 'bg-slate-900/60 ring-2 ring-purple-500/30' : ''
                      }`}
                    >
                      {columnTasks.map((task, index) => (
                        <Draggable key={task.filename} draggableId={task.filename} index={index}>
                          {(provided, snapshot) => (
                            <div
                              ref={provided.innerRef}
                              {...provided.draggableProps}
                              {...provided.dragHandleProps}
                              onClick={() => onNavigateToNote(task.filename)}
                              className={`p-4 rounded-xl border bg-slate-900/90 hover:bg-slate-800/90 transition-all cursor-pointer space-y-3 shadow-md ${
                                snapshot.isDragging ? 'ring-2 ring-cyan-400 shadow-2xl rotate-1 scale-105' : 'border-slate-800'
                              } ${updatingTaskId === task.filename ? 'opacity-50 animate-pulse' : ''}`}
                            >
                              <div className="flex items-start justify-between gap-2">
                                <h4 className="font-semibold text-xs text-slate-100 leading-snug hover:text-cyan-300 transition-colors">
                                  {task.title}
                                </h4>
                                {getPriorityBadge(task.priority)}
                              </div>

                              {/* Tags */}
                              {task.tags.length > 0 && (
                                <div className="flex flex-wrap gap-1">
                                  {task.tags.map((t) => (
                                    <span key={t} className="px-1.5 py-0.5 rounded bg-slate-950 text-[10px] text-slate-400 border border-slate-800">
                                      #{t}
                                    </span>
                                  ))}
                                </div>
                              )}

                              {/* Footer Metadata & Links */}
                              <div className="pt-2 border-t border-slate-800/60 flex items-center justify-between text-[10px] text-slate-400">
                                {task.due ? (
                                  <span className="flex items-center gap-1 font-mono text-cyan-400">
                                    <Calendar className="w-3 h-3" />
                                    {task.due}
                                  </span>
                                ) : (
                                  <span className="font-mono text-slate-600">{task.filename}</span>
                                )}

                                {task.links.length > 0 && (
                                  <span
                                    onClick={(e) => {
                                      e.stopPropagation();
                                      onNavigateToNote(task.links[0]);
                                    }}
                                    className="flex items-center gap-1 text-purple-400 hover:underline font-mono"
                                    title={`Linked to ${task.links[0]}`}
                                  >
                                    <Link2 className="w-3 h-3" />
                                    {task.links.length} link
                                  </span>
                                )}
                              </div>
                            </div>
                          )}
                        </Draggable>
                      ))}
                      {provided.placeholder}
                    </div>
                  )}
                </Droppable>
              </div>
            );
          })}
        </div>
      </DragDropContext>
    </div>
  );
};
