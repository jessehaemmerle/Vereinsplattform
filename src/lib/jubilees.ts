/** Round birthdays worth a card or a visit; from 100 on every birthday counts. */
export const BIRTHDAY_MILESTONES = [30, 40, 50, 60, 65, 70, 75, 80, 85, 90, 95];
/** Membership anniversaries usually honoured by clubs (Ehrennadel, Urkunde). */
export const MEMBERSHIP_MILESTONES = [10, 15, 20, 25, 30, 40, 50, 60, 65, 70, 75];

export const isRoundBirthday = (age: number) => age >= 100 || BIRTHDAY_MILESTONES.includes(age);
export const isMembershipJubilee = (years: number) => MEMBERSHIP_MILESTONES.includes(years);

type Person = { id: string; firstName: string; lastName: string; birthday: Date | null; joinedAt: Date | null };
export type Jubilee<P extends Person> = { member: P; kind: "birthday" | "membership"; years: number; date: Date };

/** The anniversary of a date in a given year (29 February falls on 28 February in other years). */
export function anniversary(date: Date, year: number) {
  const month = date.getUTCMonth();
  const day = date.getUTCDate();
  const last = new Date(Date.UTC(year, month + 1, 0)).getUTCDate();
  return new Date(Date.UTC(year, month, Math.min(day, last)));
}

/** All round birthdays and membership jubilees falling in a calendar year, by date. */
export function jubileesInYear<P extends Person>(members: P[], year: number): Jubilee<P>[] {
  const out: Jubilee<P>[] = [];
  for (const m of members) {
    if (m.birthday) {
      const age = year - m.birthday.getUTCFullYear();
      if (isRoundBirthday(age)) out.push({ member: m, kind: "birthday", years: age, date: anniversary(m.birthday, year) });
    }
    if (m.joinedAt) {
      const years = year - m.joinedAt.getUTCFullYear();
      if (isMembershipJubilee(years)) out.push({ member: m, kind: "membership", years, date: anniversary(m.joinedAt, year) });
    }
  }
  return out.sort((a, b) => a.date.getTime() - b.date.getTime() || a.member.lastName.localeCompare(b.member.lastName, "de"));
}

/** Jubilees from today (a UTC midnight date) on within the given number of days, across the turn of the year. */
export function upcomingJubilees<P extends Person>(members: P[], today: Date, days: number): Jubilee<P>[] {
  const end = today.getTime() + days * 86_400_000;
  const year = today.getUTCFullYear();
  return [...jubileesInYear(members, year), ...jubileesInYear(members, year + 1)].filter((j) => j.date.getTime() >= today.getTime() && j.date.getTime() <= end);
}

export function jubileeLabel(j: { kind: "birthday" | "membership"; years: number }) {
  return j.kind === "birthday" ? `${j.years}. Geburtstag` : `${j.years} Jahre Mitglied`;
}
