import { CalendarPlus } from "lucide-react";
import { CopyField } from "@/components/copy-field";
import { buttonClass } from "@/components/ui/button";

/** One-click subscription (webcal://) for phones and desktop calendars, plus the plain link to copy. */
export function CalendarSubscribe({ url }: { url: string }) {
  const webcal = url.replace(/^https?:\/\//, "webcal://");
  return (
    <div className="space-y-3">
      <div className="flex flex-wrap gap-2">
        <a href={webcal} className={buttonClass("secondary", "sm")}>
          <CalendarPlus className="size-4" /> Im Kalender abonnieren
        </a>
        <a
          href={`https://calendar.google.com/calendar/render?cid=${encodeURIComponent(webcal)}`}
          target="_blank"
          rel="noreferrer"
          className={buttonClass("ghost", "sm")}
        >
          Google Kalender
        </a>
      </div>
      <p className="text-muted text-sm">Oder den Link kopieren und im Kalender als Abo hinzufügen:</p>
      <CopyField value={url} />
    </div>
  );
}
