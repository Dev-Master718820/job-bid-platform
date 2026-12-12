import type { ReactNode } from "react";
import { Brand } from "@/components/layout/brand";

export default function AuthLayout({ children }: { children: ReactNode }) {
  return (
    <main className="auth-layout">
      <div className="auth-panel" aria-hidden="true">
        <Brand />
        <div className="auth-motif">
          <span />
          <span />
          <span />
          <span />
        </div>
      </div>
      <section className="auth-main">
        <div className="auth-mobile-brand">
          <Brand />
        </div>
        {children}
      </section>
    </main>
  );
}
