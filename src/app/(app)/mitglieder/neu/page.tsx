import { staff } from "@/lib/guard";
import { feeCategoryOptions } from "@/lib/fee-categories";
import { groupOptions } from "@/lib/groups";
import { PageHeader } from "@/components/ui/misc";
import { MemberForm } from "../member-form";
import { saveMember } from "../actions";

export const metadata = { title: "Mitglied anlegen" };

export default async function NewMemberPage() {
  const user = await staff("members:write", "MITGLIEDER");
  return (
    <>
      <PageHeader title="Mitglied anlegen" />
      <MemberForm
        action={saveMember.bind(null, null)}
        cancelHref="/mitglieder"
        categories={await feeCategoryOptions(user.clubId)}
        groups={await groupOptions(user.club)}
        birthdayMailsOn={user.club.birthdayMails}
      />
    </>
  );
}
