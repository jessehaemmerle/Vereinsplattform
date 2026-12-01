import { Checkbox } from "@/components/ui/form";

const GROUPS = [
  ["AKTIV", "Aktive Mitglieder"],
  ["PASSIV", "Passive Mitglieder"],
  ["EHRENMITGLIED", "Ehrenmitglieder"],
] as const;

export function RecipientGroups({
  counts,
  groups = [],
  selectedGroup,
}: {
  counts: Record<string, number>;
  /** club groups (Abteilungen); ticking some limits the recipients to their members */
  groups?: { id: string; name: string; _count: { members: number } }[];
  selectedGroup?: string;
}) {
  return (
    <>
      <fieldset className="space-y-2">
        <legend className="mb-2 text-sm font-medium">Empfänger</legend>
        {GROUPS.map(([value, label]) => (
          <Checkbox
            key={value}
            name="statuses"
            value={value}
            label={`${label} (${counts[value] ?? 0})`}
            defaultChecked={value === "AKTIV" || (!!selectedGroup && value !== "EHRENMITGLIED")}
          />
        ))}
      </fieldset>
      {groups.length > 0 && (
        <fieldset className="space-y-2">
          <legend className="mb-1 text-sm font-medium">Nur an diese Gruppen (optional)</legend>
          <p className="text-muted text-sm">Ohne Auswahl geht die Nachricht an alle mit dem gewählten Status.</p>
          {groups.map((g) => (
            <Checkbox key={g.id} name="groups" value={g.id} label={`${g.name} (${g._count.members})`} defaultChecked={g.id === selectedGroup} />
          ))}
        </fieldset>
      )}
    </>
  );
}
