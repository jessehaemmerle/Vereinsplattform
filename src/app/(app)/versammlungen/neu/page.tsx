import { staff } from "@/lib/guard";
import { viennaYear } from "@/lib/format";
import { DEFAULT_AGENDA } from "@/lib/meetings";
import { PageHeader } from "@/components/ui/misc";
import { MeetingForm } from "../forms";
import { saveMeeting } from "../actions";

export const metadata = { title: "Versammlung anlegen" };

export default async function NewMeetingPage() {
  const user = await staff("notes:write", "NOTIZEN");
  return (
    <>
      <PageHeader title="Versammlung anlegen" />
      <MeetingForm
        action={saveMeeting.bind(null, null)}
        meeting={{ title: `Generalversammlung ${viennaYear()}`, startsAt: "", location: "", agenda: DEFAULT_AGENDA, calendar: true }}
        canCalendar={user.club.modules.includes("EVENTS")}
      />
    </>
  );
}
