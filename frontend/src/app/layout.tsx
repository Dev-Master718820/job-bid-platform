import type { Metadata } from "next";
import type { ReactNode } from "react";
import { AppearanceProvider } from "@/providers/appearance-provider";
import { QueryProvider } from "@/providers/query-provider";
import "./globals.css";

export const metadata: Metadata = {
  title: { default: "Job Bid", template: "%s · Job Bid" },
  description: "Profiles and job applications.",
};
export default function RootLayout({ children }: { children: ReactNode }) {
  return (
    <html lang="en" suppressHydrationWarning>
      <body>
        <AppearanceProvider>
          <QueryProvider>{children}</QueryProvider>
        </AppearanceProvider>
      </body>
    </html>
  );
}
