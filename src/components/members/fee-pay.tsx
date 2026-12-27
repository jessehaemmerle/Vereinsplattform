"use client";

import { useFormStatus } from "react-dom";
import { Button } from "@/components/ui/button";

const dateInput = "border-line bg-surface focus:border-loden h-9 rounded-md border px-2 text-sm focus:outline-none";

function Submit() {
  const { pending } = useFormStatus();
  return (
    <Button type="submit" variant="primary" size="md" disabled={pending}>
      Als bezahlt buchen
    </Button>
  );
}

/**
 * Books the fee of one member as paid, on a day the board can choose: the money often came in days before
 * someone looks at the account.
 */
export function FeePayForm({
  action,
  memberId,
  today,
  earliest,
}: {
  action: (formData: FormData) => Promise<void>;
  memberId: string;
  today: string;
  earliest: string;
}) {
  return (
    <form action={action} className="flex flex-wrap items-end gap-3">
      <input type="hidden" name="id" value={memberId} />
      <input type="hidden" name="want" value="pay" />
      <label className="text-sm">
        <span className="text-muted mb-1 block">Buchungsdatum</span>
        <input type="date" name="date" defaultValue={today} min={earliest} max={today} required className={dateInput} />
      </label>
      <Submit />
    </form>
  );
}

/**
 * The booking day for the "Zahlung buchen" buttons of the member list. It lives in the address (?datum=…), so it
 * stays while the board works through the list; changing it reloads the list with the same search and filter.
 */
export function BookingDateField({ value, today, earliest, keep }: { value: string; today: string; earliest: string; keep: Record<string, string> }) {
  return (
    <form method="get" className="mb-4 flex flex-wrap items-center gap-x-3 gap-y-1 text-sm" data-testid="booking-date">
      {Object.entries(keep).map(([k, v]) => v && <input key={k} type="hidden" name={k} value={v} />)}
      <label className="flex items-center gap-2">
        <span>Buchungsdatum für „Zahlung buchen“</span>
        <input
          type="date"
          name="datum"
          defaultValue={value}
          min={earliest}
          max={today}
          required
          className={dateInput}
          onChange={(e) => {
            // only a complete, allowed date reloads the list (typing a year passes through "0002")
            if (e.currentTarget.value && e.currentTarget.checkValidity()) e.currentTarget.form?.requestSubmit();
          }}
        />
      </label>
      <noscript>
        <button className="underline">Übernehmen</button>
      </noscript>
      {value !== today && <span className="text-brass font-medium">Nicht heute: jede Zahlung, die du jetzt buchst, bekommt dieses Datum.</span>}
    </form>
  );
}
