import { notFound } from "next/navigation";
import { db } from "@/lib/db";
import { staff } from "@/lib/guard";
import { Notice, PageHeader } from "@/components/ui/misc";
import { ActionButton } from "@/components/ui/confirm-form";
import { TemplateForm } from "./template-form";
import { deleteTemplate, saveTemplate } from "../../actions";

export const metadata = { title: "Vorlage" };

export default async function TemplatePage({ params }: { params: Promise<{ id: string }> }) {
  const user = await staff("mail:send", "KOMMUNIKATION");
  const { id } = await params;
  if (id === "neu") {
    return (
      <>
        <PageHeader title="Neue Vorlage" />
        <TemplateForm action={saveTemplate.bind(null, null)} />
      </>
    );
  }
  const template = await db.emailTemplate.findFirst({ where: { id, clubId: user.clubId } });
  if (!template) notFound();
  const birthday = template.purpose === "BIRTHDAY";
  return (
    <>
      <PageHeader
        title={birthday ? "Geburtstagsgruß bearbeiten" : "Vorlage bearbeiten"}
        actions={
          // the birthday greeting has a job: it can be changed, not removed
          birthday ? undefined : (
            <ActionButton action={deleteTemplate} fields={{ id }} variant="danger" size="md" confirm="Vorlage löschen?">
              Löschen
            </ActionButton>
          )
        }
      />
      {birthday && (
        <div className="mb-6 max-w-3xl">
          <Notice tone={user.club.birthdayMails ? "info" : "warn"}>
            Diese Nachricht geht automatisch am Morgen des Geburtstags an alle Mitglieder, bei denen <strong>Geburtstagsmail versenden</strong> angehakt ist.{" "}
            {user.club.birthdayMails
              ? "Die Geburtstagsgrüße sind eingeschaltet."
              : "Die Geburtstagsgrüße sind derzeit ausgeschaltet; ein Vereins-Admin schaltet sie unter Einstellungen → Verein ein."}
          </Notice>
        </div>
      )}
      <TemplateForm
        action={saveTemplate.bind(null, id)}
        template={template}
        fixedName={birthday}
        placeholders={birthday ? "{{vorname}}, {{nachname}}, {{verein}}" : undefined}
      />
    </>
  );
}
