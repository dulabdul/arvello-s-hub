"use client";

import React, { useCallback, useEffect, useRef, useState } from "react";
import { Modal } from "@/components/ui/Modal";
import { Button } from "@/components/ui/Button";
import { Input } from "@/components/ui/Input";
import { ProjectData } from "@/lib/db/store";
import { CheckCircle2, Circle, Flag, MessageSquare, Plus, Trash2 } from "lucide-react";
import { toast } from "sonner";

type TaskItem = {
  id: string;
  title: string;
  milestone: boolean;
  done: boolean;
  dueDate: string | null;
};

type ActivityItem = {
  id: string;
  message: string;
  createdAt: string;
};

interface ProjectDetailModalProps {
  project: ProjectData | null;
  onClose: () => void;
}

export function ProjectDetailModal({ project, onClose }: ProjectDetailModalProps) {
  const [tasks, setTasks] = useState<TaskItem[]>([]);
  const [progress, setProgress] = useState({ total: 0, completed: 0, percent: 0, nextDueDate: null as string | null });
  const [activities, setActivities] = useState<ActivityItem[]>([]);
  const [loading, setLoading] = useState(false);

  const [newTitle, setNewTitle] = useState("");
  const [newMilestone, setNewMilestone] = useState(true);
  const [newDueDate, setNewDueDate] = useState("");
  const [newNote, setNewNote] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const abortRef = useRef<AbortController | null>(null);

  const loadDetails = useCallback(async (projectId: string) => {
    abortRef.current?.abort();
    const controller = new AbortController();
    abortRef.current = controller;
    setLoading(true);
    try {
      const [tasksRes, actRes] = await Promise.all([
        fetch(`/api/projects/${projectId}/tasks`, { signal: controller.signal }),
        fetch(`/api/projects/${projectId}/activities`, { signal: controller.signal }),
      ]);
      if (controller.signal.aborted) return;
      if (tasksRes.ok) {
        const data = await tasksRes.json();
        if (!controller.signal.aborted) {
          setTasks(data.tasks ?? []);
          setProgress(data.progress ?? { total: 0, completed: 0, percent: 0, nextDueDate: null });
        }
      }
      if (actRes.ok) {
        const data = await actRes.json();
        if (!controller.signal.aborted) {
          setActivities(data.activities ?? []);
        }
      }
    } catch (err) {
      if (err instanceof Error && err.name === "AbortError") return;
    } finally {
      if (!controller.signal.aborted) {
        setLoading(false);
      }
    }
  }, []);

  useEffect(() => {
    if (!project) {
      abortRef.current?.abort();
      setTasks([]);
      setActivities([]);
      setProgress({ total: 0, completed: 0, percent: 0, nextDueDate: null });
      return;
    }
    setTasks([]);
    setActivities([]);
    setProgress({ total: 0, completed: 0, percent: 0, nextDueDate: null });
    void loadDetails(project.id);
    return () => {
      abortRef.current?.abort();
    };
  }, [project, loadDetails]);

  if (!project) return null;

  const handleAddTask = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newTitle.trim()) return;
    setSubmitting(true);
    try {
      const res = await fetch(`/api/projects/${project.id}/tasks`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          title: newTitle.trim(),
          milestone: newMilestone,
          dueDate: newDueDate || null,
        }),
      });
      if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        toast.error(err.error || "Gagal menambah tugas.");
        return;
      }
      setNewTitle("");
      setNewDueDate("");
      await loadDetails(project.id);
    } finally {
      setSubmitting(false);
    }
  };

  const handleToggleTask = async (task: TaskItem) => {
    const previous = tasks;
    setTasks(tasks.map((t) => (t.id === task.id ? { ...t, done: !t.done } : t)));
    const res = await fetch(`/api/projects/${project.id}/tasks`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ taskId: task.id, done: !task.done }),
    });
    if (!res.ok) {
      setTasks(previous);
      toast.error("Gagal memperbarui status tugas.");
      return;
    }
    await loadDetails(project.id);
  };

  const handleDeleteTask = async (taskId: string) => {
    const res = await fetch(`/api/projects/${project.id}/tasks?taskId=${encodeURIComponent(taskId)}`, {
      method: "DELETE",
    });
    if (!res.ok) {
      toast.error("Gagal menghapus tugas.");
      return;
    }
    await loadDetails(project.id);
  };

  const handleAddNote = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!newNote.trim()) return;
    setSubmitting(true);
    try {
      const res = await fetch(`/api/projects/${project.id}/activities`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ message: newNote.trim() }),
      });
      if (!res.ok) {
        const err = await res.json().catch(() => ({}));
        toast.error(err.error || "Gagal menyimpan catatan.");
        return;
      }
      setNewNote("");
      await loadDetails(project.id);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <Modal
      isOpen={!!project}
      onClose={onClose}
      title={`Detail Proyek: ${project.name}`}
    >
      <div className="space-y-6">
        {/* Progress Summary */}
        <div className="p-3 rounded-lg border border-brand-border bg-brand-bg/40 space-y-2">
          <div className="flex items-center justify-between text-xs">
            <span className="font-semibold text-brand-text">
              Progres Checklist ({progress.completed}/{progress.total})
            </span>
            <span className="font-bold text-brand-primary">{progress.percent}%</span>
          </div>
          <div className="w-full h-2 bg-brand-border/50 rounded-full overflow-hidden">
            <div
              className="h-full bg-brand-primary transition-all"
              style={{ width: `${progress.percent}%` }}
            />
          </div>
          {progress.nextDueDate && (
            <p className="text-xs text-brand-muted">
              Tenggat terdekat: {new Date(progress.nextDueDate).toLocaleDateString("id-ID")}
            </p>
          )}
        </div>

        {/* Tasks & Milestones */}
        <div className="space-y-3">
          <h4 className="text-sm font-semibold text-brand-text">Milestone & Tugas</h4>
          <form onSubmit={handleAddTask} className="space-y-2">
            <div className="flex gap-2">
              <Input
                placeholder="Tambah milestone atau tugas..."
                value={newTitle}
                onChange={(e) => setNewTitle(e.target.value)}
              />
              <Button type="submit" size="sm" disabled={submitting || !newTitle.trim()}>
                <Plus className="w-4 h-4" />
              </Button>
            </div>
            <div className="flex flex-wrap items-center gap-4 text-xs text-brand-muted">
              <label className="flex items-center gap-1.5 cursor-pointer">
                <input
                  type="checkbox"
                  checked={newMilestone}
                  onChange={(e) => setNewMilestone(e.target.checked)}
                />
                <Flag className="w-3.5 h-3.5" /> Tandai sebagai Milestone
              </label>
              <input
                type="date"
                value={newDueDate}
                onChange={(e) => setNewDueDate(e.target.value)}
                className="rounded border border-brand-border bg-brand-surface px-2 py-1 text-xs text-brand-text"
              />
            </div>
          </form>

          {loading ? (
            <p className="text-xs text-brand-muted">Memuat checklist...</p>
          ) : tasks.length === 0 ? (
            <p className="text-xs text-brand-muted">Belum ada tugas atau milestone.</p>
          ) : (
            <ul className="divide-y divide-brand-border rounded-lg border border-brand-border">
              {tasks.map((task) => (
                <li key={task.id} className="px-3 py-2 flex items-center justify-between gap-2 text-sm">
                  <button
                    type="button"
                    onClick={() => handleToggleTask(task)}
                    className="flex items-center gap-2 text-left flex-1 min-w-0"
                  >
                    {task.done ? (
                      <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" />
                    ) : (
                      <Circle className="w-4 h-4 text-brand-muted shrink-0" />
                    )}
                    <span className={`truncate ${task.done ? "line-through text-brand-muted" : "text-brand-text"}`}>
                      {task.title}
                    </span>
                    {task.milestone && (
                      <span className="px-1.5 py-0.5 rounded bg-amber-100 dark:bg-amber-950 text-amber-800 dark:text-amber-200 text-[10px] font-semibold shrink-0">
                        Milestone
                      </span>
                    )}
                  </button>
                  <button
                    type="button"
                    onClick={() => handleDeleteTask(task.id)}
                    className="p-1 text-brand-muted hover:text-rose-600"
                    aria-label="Hapus tugas"
                  >
                    <Trash2 className="w-3.5 h-3.5" />
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>

        {/* Activity & Communication History */}
        <div className="space-y-3">
          <h4 className="text-sm font-semibold text-brand-text flex items-center gap-1.5">
            <MessageSquare className="w-4 h-4" /> Histori & Catatan Komunikasi
          </h4>
          <form onSubmit={handleAddNote} className="flex gap-2">
            <Input
              placeholder="Catat hasil diskusi atau progres..."
              value={newNote}
              onChange={(e) => setNewNote(e.target.value)}
            />
            <Button type="submit" size="sm" disabled={submitting || !newNote.trim()}>
              Simpan
            </Button>
          </form>

          {activities.length === 0 ? (
            <p className="text-xs text-brand-muted">Belum ada catatan aktivitas.</p>
          ) : (
            <ul className="max-h-44 overflow-y-auto divide-y divide-brand-border rounded-lg border border-brand-border text-xs">
              {activities.map((a) => (
                <li key={a.id} className="px-3 py-2 space-y-0.5">
                  <p className="text-brand-text">{a.message}</p>
                  <p className="text-[11px] text-brand-muted">
                    {new Date(a.createdAt).toLocaleString("id-ID")}
                  </p>
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>
    </Modal>
  );
}
