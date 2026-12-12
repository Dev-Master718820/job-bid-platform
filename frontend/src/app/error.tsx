"use client";

import { Button } from "@/components/ui/primitives";

export default function AppError({ reset }: { reset: () => void }) {
  return (
    <main className="route-error" role="alert">
      <h1>Could not load Job Bid</h1>
      <p className="muted">Check your connection and try again.</p>
      <Button onClick={reset}>Try again</Button>
    </main>
  );
}
