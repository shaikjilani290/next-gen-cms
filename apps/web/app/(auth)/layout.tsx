import type { Metadata } from "next";

export const metadata: Metadata = { title: "Sign in" };

export default function AuthLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="grid min-h-dvh lg:grid-cols-[1.1fr_1fr]">
      <div className="relative hidden overflow-hidden bg-[oklch(0.22_0.06_255)] lg:block">
        <div
          className="absolute inset-0 opacity-40"
          style={{
            background:
              "radial-gradient(60% 50% at 20% 20%, oklch(0.45 0.15 255) 0%, transparent 60%), radial-gradient(50% 40% at 80% 70%, oklch(0.4 0.12 200) 0%, transparent 65%)",
          }}
        />
        <div className="relative flex h-full flex-col justify-between p-12 text-white">
          <div className="flex items-center gap-2.5">
            <div className="grid size-9 place-items-center rounded-lg bg-white/15 text-lg font-bold backdrop-blur">Y</div>
            <span className="text-lg font-semibold tracking-tight">YourCMS</span>
          </div>
          <div className="max-w-md">
            <h1 className="text-3xl font-semibold leading-tight tracking-tight">
              Build visual websites from structured JSON — not templates.
            </h1>
            <p className="mt-4 text-sm leading-relaxed text-white/70">
              A drag-and-drop builder, a semantic-HTML renderer, multi-tenant sites, themes, plugins and publishing —
              in one platform.
            </p>
          </div>
          <p className="text-xs text-white/40">© {new Date().getFullYear()} YourCMS</p>
        </div>
      </div>
      <div className="flex items-center justify-center px-6 py-12">
        <div className="w-full max-w-sm">{children}</div>
      </div>
    </div>
  );
}