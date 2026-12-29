export function FormError({ message }: { message: string }) {
  if (!message) return null;
  return (
    <p role="alert" className="rounded-lg border border-brand-danger/25 bg-brand-danger/10 p-3 text-sm text-brand-danger">
      {message}
    </p>
  );
}
