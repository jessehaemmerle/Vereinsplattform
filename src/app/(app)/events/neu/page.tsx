import { staff } from "@/lib/guard";
import { can } from "@/lib/permissions";
import { groupOptions } from "@/lib/groups";
import { PageHeader } from "@/components/ui/misc";
import { EventForm } from "../event-form";
import { saveEvent } from "../actions";

export const metadata = { title: "Termin anlegen" };

export default async function NewEventPage() {
  const user = await staff("events:write", "EVENTS");
  return (
    <>
      <PageHeader title="Termin anlegen" />
      <EventForm
        action={saveEvent.bind(null, null)}
        groups={await groupOptions(user.club)}
        canCost={can(user.role, "finance:write") && user.club.modules.includes("FINANZEN")}
      />
    </>
  );
}
