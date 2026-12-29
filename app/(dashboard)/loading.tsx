import { LoadingState } from "@/components/ui/States";

export default function DashboardLoading() {
  return (
    <div className="flex min-h-dvh items-center justify-center">
      <LoadingState label="Memuat halaman..." />
    </div>
  );
}
