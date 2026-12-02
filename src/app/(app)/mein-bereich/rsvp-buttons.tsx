import type { RsvpStatus } from "@prisma/client";
import { cn } from "@/lib/cn";
import { respondToEvent } from "./actions";

const OPTIONS: { value: RsvpStatus; label: string; active: string }[] = [
  { value: "YES", label: "Ich komme", active: "border-ok bg-ok-soft text-ok" },
  { value: "MAYBE", label: "Vielleicht", active: "border-brass bg-brass-soft text-brass" },
  { value: "NO", label: "Ich komme nicht", active: "border-danger bg-danger-soft text-danger" },
];

/** Accept / decline buttons of an event in the member area; the current answer is highlighted. */
export function RsvpButtons({ eventId, title, current, comment }: { eventId: string; title: string; current: RsvpStatus | null; comment: string }) {
  return (
    <form action={respondToEvent} className="mt-2 space-y-2" aria-label={`Antwort zu ${title}`}>
      <input type="hidden" name="eventId" value={eventId} />
      {/* Enter in the comment field submits with the first button: this one keeps the current answer instead of "Ich komme" */}
      {current && <button type="submit" name="status" value={current} hidden tabIndex={-1} aria-hidden />}
      <div className="flex flex-wrap gap-2">
        {OPTIONS.map((o) => (
          <button
            key={o.value}
            type="submit"
            name="status"
            value={o.value}
            aria-pressed={current === o.value}
            className={cn("rounded-full border px-3 py-1 text-sm transition-colors", current === o.value ? o.active : "border-line text-muted hover:text-ink")}
          >
            {o.label}
          </button>
        ))}
      </div>
      <input
        name="comment"
        defaultValue={comment}
        maxLength={200}
        placeholder="Kommentar (optional), z. B. „komme später“"
        aria-label="Kommentar"
        className="border-line bg-surface w-full rounded-md border px-3 py-1.5 text-sm"
      />
    </form>
  );
}
