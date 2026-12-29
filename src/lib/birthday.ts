import { anniversary } from "@/lib/jubilees";

/** The birthday template every club starts with; it is edited under "Nachrichten". Placeholders as in mailings. */
export const BIRTHDAY_TEMPLATE_NAME = "Geburtstagsgruß";
export const DEFAULT_BIRTHDAY_SUBJECT = "Alles Gute zum Geburtstag, {{vorname}}!";
export const DEFAULT_BIRTHDAY_TEXT =
  "Hallo {{vorname}},\n\nalles Gute zum Geburtstag! Wir wünschen dir einen schönen Tag und ein gesundes, glückliches neues Lebensjahr.\n\nHerzliche Grüße\n{{verein}}";

/** Birthday mails go out in the morning, not at midnight (hour of the day in Vienna). */
export const BIRTHDAY_SEND_FROM_HOUR = 7;

/** Whether `today` ("yyyy-mm-dd", Vienna's calendar) is this birthday. 29 February counts on the 28th in other years. */
export function isBirthday(birthday: Date, today: string) {
  return (
    anniversary(birthday, Number(today.slice(0, 4)))
      .toISOString()
      .slice(0, 10) === today
  );
}

/** The month-day values ("mm-dd") of birthdays celebrated on this day: the day itself, plus 29 February on 28 February of a year without one. */
export function birthdayKeys(today: string) {
  const year = Number(today.slice(0, 4));
  const key = today.slice(5);
  const leap = new Date(Date.UTC(year, 1, 29)).getUTCMonth() === 1;
  return key === "02-28" && !leap ? ["02-28", "02-29"] : [key];
}

export function viennaHour(date = new Date()) {
  return Number(new Intl.DateTimeFormat("en-GB", { timeZone: "Europe/Vienna", hour: "2-digit", hourCycle: "h23" }).format(date));
}
