"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { FileSignature, FolderPlus, Pencil, Receipt } from "lucide-react";
import { ActionMenu } from "@/components/ui/ActionMenu";
import { ClientFormModal, type EditableClient } from "./ClientFormModal";

export function ClientActions({ client }: { client: EditableClient }) {
  const router = useRouter();
  const [editing, setEditing] = useState(false);
  return (
    <>
      <ActionMenu
        label={`Aksi untuk ${client.name}`}
        items={[
          { label: "Ubah klien", icon: Pencil, onSelect: () => setEditing(true) },
          { label: "Buat proyek", icon: FolderPlus, href: `/projects?action=new&clientId=${client.id}` },
          { label: "Buat proposal", icon: FileSignature, href: `/proposals/new?clientId=${client.id}` },
          { label: "Buat invoice", icon: Receipt, href: `/invoices?action=new&clientId=${client.id}` },
        ]}
      />
      {editing && <ClientFormModal client={client} onClose={() => setEditing(false)} onSaved={() => router.refresh()} />}
    </>
  );
}
