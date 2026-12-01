import { Spinner } from "@/components/Spinner";

export default function Loading() {
  return (
    <main className="flex min-h-full items-center justify-center px-4 py-10">
      <div className="flex items-center gap-3 text-slate-500">
        <Spinner />
        <span className="text-sm">読み込み中…</span>
      </div>
    </main>
  );
}
