import { notFound } from "next/navigation";
import { db } from "@/lib/db";
import { staff } from "@/lib/guard";
import { feeCategoryOptions } from "@/lib/fee-categories";
import { groupOptions } from "@/lib/groups";
import { PageHeader } from "@/components/ui/misc";
import { MemberForm } from "../../member-form";
import { saveMember } from "../../actions";

export const metadata = { title: "Mitglied bearbeiten" };

export default async function EditMemberPage({ params }: { params: Promise<{ id: string }> }) {
  const user = await staff("members:write", "MITGLIEDER");
  const { id } = await params;
  const member = await db.member.findFirst({ where: { id, clubId: user.clubId }, include: { groups: { select: { groupId: true } } } });
  if (!member) notFound();
  return (
    <>
      <PageHeader title={`${member.firstName} ${member.lastName} bearbeiten`} />
      <MemberForm
        action={saveMember.bind(null, member.id)}
        member={{ ...member, fee: member.fee.toString(), calendarToken: "" }}
        groups={await groupOptions(user.club)}
        memberGroups={member.groups.map((g) => g.groupId)}
        cancelHref={`/mitglieder/${member.id}`}
        categories={await feeCategoryOptions(user.clubId)}
        birthdayMailsOn={user.club.birthdayMails}
      />
    </>
  );
}
