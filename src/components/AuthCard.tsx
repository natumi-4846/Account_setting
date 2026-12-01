import { type ReactNode } from "react";

/**
 * 認証系画面で共通利用する中央寄せのカードレイアウト。
 * スマートフォン・PC 両対応（画面中央・最大幅制限・余白）。
 */
export function AuthCard({
  title,
  description,
  children,
  footer,
}: {
  title: string;
  description?: ReactNode;
  children: ReactNode;
  footer?: ReactNode;
}) {
  return (
    <main className="flex min-h-full items-center justify-center px-4 py-10">
      <div className="w-full max-w-md">
        <div className="rounded-2xl border border-slate-200 bg-white p-6 shadow-sm sm:p-8">
          <header className="mb-6 text-center">
            <h1 className="text-xl font-semibold tracking-tight text-slate-900">
              {title}
            </h1>
            {description ? (
              <p className="mt-2 text-sm leading-relaxed text-slate-500">
                {description}
              </p>
            ) : null}
          </header>
          {children}
        </div>
        {footer ? (
          <div className="mt-4 text-center text-sm text-slate-500">
            {footer}
          </div>
        ) : null}
      </div>
    </main>
  );
}
