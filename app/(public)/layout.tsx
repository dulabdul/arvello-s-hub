export default function PublicLayout({ children }: { children: React.ReactNode }) {
  return <div className="@container min-h-dvh bg-brand-bg text-brand-text">{children}</div>;
}
