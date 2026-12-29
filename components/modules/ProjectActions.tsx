"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Globe, Pencil, Receipt } from "lucide-react";
import { toast } from "sonner";
import { ActionMenu } from "@/components/ui/ActionMenu";
import { LinkButton } from "@/components/ui/Button";
import { Select } from "@/components/ui/Input";
import { errorText, sendJson } from "@/lib/client/api";
import { invalidateCache } from "@/lib/client/queryCache";
import { PROJECT_STATUS_MAP } from "@/types/status";
import { ProjectFormModal, type EditableProject } from "./ProjectFormModal";
import { ProjectPublicationModal, type PublishableProject } from "./ProjectPublicationModal";

type Project = EditableProject & PublishableProject;

export function ProjectActions({ project }: { project: Project }) {
  const router = useRouter();
  const invoiceHref = `/invoices?projectId=${project.id}&clientId=${project.clientId}`;
  const [dialog, setDialog] = useState<"edit" | "publish" | null>(null);
  return (
    <>
      <LinkButton href={invoiceHref} size="sm" className="max-md:hidden">
        Buat invoice
      </LinkButton>
      <ActionMenu
        label={`Aksi untuk ${project.name}`}
        items={[
          { label: "Buat invoice", icon: Receipt, href: invoiceHref },
          { label: "Ubah proyek", icon: Pencil, onSelect: () => setDialog("edit") },
          { label: "Atur portofolio", icon: Globe, onSelect: () => setDialog("publish") },
        ]}
      />
      {dialog === "edit" && <ProjectFormModal project={project} onClose={() => setDialog(null)} onSaved={() => router.refresh()} />}
      {dialog === "publish" && (
        <ProjectPublicationModal project={project} onClose={() => setDialog(null)} onSaved={() => router.refresh()} />
      )}
    </>
  );
}

export function ProjectStatusSelect({ project }: { project: Pick<Project, "id" | "status"> }) {
  const router = useRouter();
  const [saving, setSaving] = useState(false);
  const change = async (status: string) => {
    setSaving(true);
    try {
      await sendJson(`/api/projects/${project.id}`, "PUT", { status });
      invalidateCache("/api/projects");
      router.refresh();
    } catch (error) {
      toast.error(errorText(error, "Status belum berubah. Periksa koneksi, lalu coba lagi."));
    } finally {
      setSaving(false);
    }
  };
  return (
    <Select
      label="Status"
      value={project.status}
      disabled={saving}
      onChange={(e) => void change(e.target.value)}
      options={Object.entries(PROJECT_STATUS_MAP).map(([value, { label }]) => ({ value, label }))}
    />
  );
}
