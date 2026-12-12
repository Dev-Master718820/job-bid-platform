import { BriefcaseBusiness } from "lucide-react";

export function Brand({ compact = false }: { compact?: boolean }) {
  return (
    <div className="brand" aria-label="Job Bid">
      <span className="brand-mark">
        <BriefcaseBusiness size={19} strokeWidth={2.2} />
      </span>
      {!compact && (
        <span>
          Job<span className="brand-gap"> </span>Bid
        </span>
      )}
    </div>
  );
}
