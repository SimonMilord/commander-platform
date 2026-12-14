export function PlaceholderPage({ title, milestone }: { title: string; milestone: string }) {
  return (
    <div className="rounded-xl border border-dashed border-ink-700 p-10 text-center">
      <h1 className="text-xl font-semibold">{title}</h1>
      <p className="mt-2 text-sm text-ink-400">Coming in {milestone}.</p>
    </div>
  );
}
