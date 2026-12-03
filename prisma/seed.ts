/* Demo data: npm run db:seed  (only for development / demos) */
import bcrypt from "bcryptjs";
import { createPrismaClient } from "../src/lib/prisma-client";

// Prisma does not read .env by itself any more; variables already set (CI, Docker) win over the file.
try {
  process.loadEnvFile();
} catch {
  // no .env file: everything comes from the environment
}

const db = createPrismaClient();

async function main() {
  const password = await bcrypt.hash("demo-passwort-123", 12);
  const year = new Date().getFullYear();
  const soon = (days: number, hour: number) => {
    const d = new Date(Date.now() + days * 86_400_000);
    d.setUTCHours(hour - 2, 0, 0, 0);
    return d;
  };
  await db.club.deleteMany({ where: { OR: [{ slug: "musikverein-gruenbach" }, { name: "Musikverein Grünbach" }] } });
  await db.license.deleteMany({ where: { key: "VP-DEMO-DEMO-DEMO-DEMO" } });
  await db.user.deleteMany({ where: { email: { in: ["obfrau@demo.at", "kassier@demo.at", "mitglied@demo.at", "pruefer@demo.at"] } } });

  const plans = [
    {
      name: "Basis",
      description: "Für kleine Vereine",
      priceCents: 9900,
      publicListed: true,
      highlighted: false,
      sortOrder: 1,
      maxMembers: 100,
      maxUsers: 3,
      durationMonths: 12,
      modules: ["MITGLIEDER", "FINANZEN", "EVENTS", "DOKUMENTE"] as const,
    },
    {
      name: "Plus",
      description: "Alle Module, auch Rundschreiben",
      priceCents: 19900,
      publicListed: true,
      highlighted: true,
      sortOrder: 2,
      maxMembers: 300,
      maxUsers: 10,
      durationMonths: 12,
      modules: ["MITGLIEDER", "FINANZEN", "EVENTS", "NOTIZEN", "DOKUMENTE", "KOMMUNIKATION"] as const,
    },
    {
      name: "Premium",
      description: "Für Dachverbände und große Vereine",
      priceCents: null,
      publicListed: true,
      highlighted: false,
      sortOrder: 3,
      maxMembers: null,
      maxUsers: null,
      durationMonths: 12,
      modules: ["MITGLIEDER", "FINANZEN", "EVENTS", "NOTIZEN", "DOKUMENTE", "KOMMUNIKATION"] as const,
    },
  ];
  for (const p of plans)
    await db.licensePlan.upsert({ where: { name: p.name }, update: { ...p, modules: [...p.modules] }, create: { ...p, modules: [...p.modules] } });
  const plus = await db.licensePlan.findUniqueOrThrow({ where: { name: "Plus" } });

  const club = await db.club.create({
    data: {
      name: "Musikverein Grünbach",
      slug: "musikverein-gruenbach",
      primaryColor: "#7a1f2b",
      accentColor: "#b8860b",
      fontKey: "literata",
      loginTitle: "Willkommen beim Musikverein Grünbach",
      loginText: "Proben, Auftritte und Beiträge – alles an einem Ort.",
      emailFooter: "Musikverein Grünbach · Hauptplatz 1 · 4264 Grünbach",
      email: "obfrau@demo.at",
      address: "Hauptplatz 1, 4264 Grünbach",
      iban: "AT611904300234573201",
      bankName: "Raiffeisenbank Grünbach",
      bic: "RZOOAT2L",
      taxMode: "NICHT_STEUERBAR",
      invoiceFooter: "ZVR-Zahl 123456789",
      openingBalance: 1250,
    },
  });
  const until = new Date(Date.now() + 20 * 86_400_000);
  const license = await db.license.create({
    data: {
      key: "VP-DEMO-DEMO-DEMO-DEMO",
      name: "Plus – Musikverein Grünbach",
      planId: plus.id,
      status: "ACTIVE",
      maxMembers: 300,
      maxUsers: 10,
      clubId: club.id,
      validUntil: new Date(until.toISOString().slice(0, 10)),
    },
  });
  await db.licenseEvent.create({ data: { licenseId: license.id, action: "erstellt", detail: "Demo-Daten" } });

  // second club to demonstrate tenant isolation and a different look
  await db.club.deleteMany({ where: { OR: [{ slug: "sportunion-tal" }, { name: "Sportunion Tal" }, { previousSlug: "sportunion-tal" }] } });
  await db.user.deleteMany({ where: { email: "obmann@demo.at" } });
  const second = await db.club.create({
    data: {
      name: "Sportunion Tal",
      slug: "sportunion-tal",
      primaryColor: "#0b5cad",
      accentColor: "#e07a00",
      fontKey: "lexend",
      users: { create: { email: "obmann@demo.at", name: "Otto Obmann", passwordHash: password, role: "ADMIN" } },
    },
  });
  await db.license.deleteMany({ where: { key: "VP-DEMO-SPORT-UNIO-NTAL" } });
  await db.license.create({
    data: { key: "VP-DEMO-SPORT-UNIO-NTAL", name: "Basis – Sportunion Tal", status: "TRIAL", maxMembers: 100, maxUsers: 3, clubId: second.id },
  });
  const athletes = [
    ["Sarah", "Sprinter", "Leichtathletik"],
    ["Jonas", "Huber", "Fußball"],
    ["Mira", "Kogler", "Turnen"],
    ["Felix", "Brandl", "Fußball"],
    ["Emma", "Riegler", "Volleyball"],
    ["Paul", "Eder", "Tischtennis"],
    ["Lea", "Mayr", "Turnen"],
    ["Tobias", "Wimmer", "Fußball"],
  ] as const;
  for (const [i, [first, last, section]] of athletes.entries()) {
    const fee = i % 4 === 0 ? 0 : 60;
    const paid = i % 3 !== 1 && fee > 0;
    const m = await db.member.create({
      data: {
        clubId: second.id,
        firstName: first,
        lastName: last,
        email: `${first}.${last}@demo.at`.toLowerCase(),
        function: section,
        fee,
        feePaidYear: paid ? year : null,
        birthday: new Date(Date.UTC(1995 + i, (new Date().getMonth() + i + 1) % 12, 3 + i)),
        joinedAt: new Date(Date.UTC(2015 + i, 8, 1)),
      },
    });
    if (paid)
      await db.transaction.create({
        data: {
          clubId: second.id,
          memberId: m.id,
          feeYear: year,
          type: "EINNAHME",
          category: "Mitgliedsbeitrag",
          amount: fee,
          date: new Date(Date.UTC(year, 2, 1 + i)),
          description: `Beitrag ${year} – ${first} ${last}`,
        },
      });
  }
  await db.club.update({ where: { id: second.id }, data: { openingBalance: 3420 } });
  await db.transaction.createMany({
    data: [
      {
        clubId: second.id,
        type: "EINNAHME",
        category: "Sponsoring",
        amount: 1200,
        date: new Date(Date.UTC(year, 1, 12)),
        description: "Trikotsponsor Autohaus Tal",
      },
      { clubId: second.id, type: "AUSGABE", category: "Material", amount: 645.8, date: new Date(Date.UTC(year, 3, 8)), description: "Bälle und Netze" },
      { clubId: second.id, type: "EINNAHME", category: "Veranstaltung", amount: 1980, date: new Date(Date.UTC(year, 5, 22)), description: "Sommerturnier" },
    ],
  });
  await db.event.createMany({
    data: [
      { clubId: second.id, title: "Training U12", location: "Sportplatz Tal", startsAt: soon(2, 17) },
      { clubId: second.id, title: "Heimspiel gegen SV Berg", location: "Sportplatz Tal", startsAt: soon(6, 15) },
      { clubId: second.id, title: "Weihnachtsfeier", location: "Vereinsheim", startsAt: soon(24, 18) },
    ],
  });
  await db.user.createMany({
    data: [
      { email: "obfrau@demo.at", name: "Maria Huber", passwordHash: password, role: "ADMIN", clubId: club.id },
      { email: "kassier@demo.at", name: "Franz Leitner", passwordHash: password, role: "KASSIER", clubId: club.id },
    ],
  });

  const people = [
    ["Maria", "Huber", "Obfrau", 40],
    ["Franz", "Leitner", "Kassier", 40],
    ["Anna", "Gruber", "Schriftführerin", 40],
    ["Josef", "Pichler", "Kapellmeister", 0],
    ["Lena", "Wagner", "Klarinette", 25],
    ["Lukas", "Moser", "Trompete", 25],
    ["Sophie", "Bauer", "Querflöte", 25],
    ["Michael", "Hofer", "Tuba", 40],
    ["Julia", "Steiner", "Saxophon", 25],
    ["Thomas", "Berger", "Schlagwerk", 40],
  ] as const;
  for (const [i, [first, last, fn, fee]] of people.entries()) {
    const email = i === 4 ? "mitglied@demo.at" : i < 2 ? (i === 0 ? "obfrau@demo.at" : "kassier@demo.at") : `${first}.${last}@demo.at`.toLowerCase();
    const paid = i % 3 !== 0 && fee > 0;
    const member = await db.member.create({
      data: {
        clubId: club.id,
        firstName: first,
        lastName: last,
        email,
        function: fn,
        fee,
        status: i === 3 ? "EHRENMITGLIED" : i === 9 ? "PASSIV" : "AKTIV",
        joinedAt: new Date(Date.UTC(2010 + i, 2, 1)),
        birthday: new Date(Date.UTC(1965 + i * 3, (new Date().getMonth() + i) % 12, 5 + i)),
        city: "Grünbach",
        zip: "4264",
        street: `Dorfstraße ${i + 3}`,
        phone: `0664 55${String(i).padStart(4, "0")}`,
        feePaidYear: paid ? year : null,
      },
    });
    if (paid) {
      await db.transaction.create({
        data: {
          clubId: club.id,
          memberId: member.id,
          feeYear: year,
          type: "EINNAHME",
          category: "Mitgliedsbeitrag",
          amount: fee,
          date: new Date(Date.UTC(year, 1, 1 + i)),
          description: `Beitrag ${year} – ${first} ${last}`,
        },
      });
    }
  }
  const users = await db.user.findMany({ where: { clubId: club.id } });
  for (const u of users) await db.member.updateMany({ where: { clubId: club.id, email: u.email }, data: { userId: u.id } });
  const memberUser = await db.user.create({
    data: { email: "mitglied@demo.at", name: "Lena Wagner", passwordHash: password, role: "MITGLIED", clubId: club.id },
  });
  await db.member.updateMany({ where: { clubId: club.id, email: "mitglied@demo.at" }, data: { userId: memberUser.id } });

  await db.transaction.createMany({
    data: [
      { clubId: club.id, type: "EINNAHME", category: "Förderung", amount: 1500, date: new Date(Date.UTC(year, 2, 10)), description: "Kulturförderung Land OÖ" },
      {
        clubId: club.id,
        type: "AUSGABE",
        category: "Material",
        amount: 389.9,
        date: new Date(Date.UTC(year, 3, 2)),
        description: "Notenmaterial Frühjahrskonzert",
      },
      {
        clubId: club.id,
        type: "AUSGABE",
        category: "Versicherung",
        amount: 214.5,
        date: new Date(Date.UTC(year, 0, 15)),
        description: "Instrumentenversicherung",
      },
      {
        clubId: club.id,
        type: "EINNAHME",
        category: "Veranstaltung",
        amount: 2840,
        date: new Date(Date.UTC(year, 4, 20)),
        description: "Frühjahrskonzert Eintritt und Buffet",
      },
      { clubId: club.id, type: "EINNAHME", category: "Spende", amount: 300, date: new Date(Date.UTC(year - 1, 10, 3)), description: "Spende Raiffeisenbank" },
      { clubId: club.id, type: "AUSGABE", category: "Miete", amount: 600, date: new Date(Date.UTC(year - 1, 11, 1)), description: "Probelokal 2. Halbjahr" },
    ],
  });
  const concert = await db.event.create({
    data: {
      clubId: club.id,
      title: "Herbstkonzert",
      description: "Mit Gastkapelle aus Freistadt.",
      location: "Turnsaal Volksschule",
      startsAt: soon(12, 19),
      cost: 450,
    },
  });
  await db.transaction.create({
    data: {
      clubId: club.id,
      eventId: concert.id,
      type: "AUSGABE",
      category: "Eventkosten",
      amount: 450,
      date: new Date(concert.startsAt.toISOString().slice(0, 10)),
      description: "Kosten für Termin: Herbstkonzert",
    },
  });
  await db.event.createMany({
    data: [{ clubId: club.id, title: "Vorstandssitzung", location: "Gasthaus Lindner", startsAt: soon(8, 19), public: false }],
  });
  const members = await db.member.findMany({ where: { clubId: club.id } });
  const byLast = (last: string) => members.find((m) => m.lastName === last)!;

  // Zu-/Absagen: an upcoming rehearsal with answers, a past one with recorded attendance
  const rehearsal = await db.event.create({
    data: { clubId: club.id, title: "Gesamtprobe", location: "Probelokal", startsAt: soon(3, 20), rsvp: true },
  });
  await db.eventResponse.createMany({
    data: [
      { eventId: rehearsal.id, memberId: byLast("Gruber").id, status: "YES" },
      { eventId: rehearsal.id, memberId: byLast("Moser").id, status: "YES", comment: "komme etwas später" },
      { eventId: rehearsal.id, memberId: byLast("Hofer").id, status: "NO" },
    ],
  });
  const pastRehearsal = await db.event.create({
    data: { clubId: club.id, title: "Probe Frühjahrskonzert", location: "Probelokal", startsAt: soon(-10, 20), rsvp: true, attendanceRecordedAt: new Date() },
  });
  await db.eventResponse.createMany({
    data: members
      .filter((m) => m.status !== "AUSGETRETEN")
      .map((m, i) => ({ eventId: pastRehearsal.id, memberId: m.id, status: i % 4 === 3 ? ("NO" as const) : ("YES" as const), attended: i % 4 !== 3 })),
  });

  // Generalversammlung with its calendar entry
  const assembly = await db.event.create({
    data: {
      clubId: club.id,
      title: "Generalversammlung",
      description: "Tagesordnung im Einladungsschreiben",
      location: "Gasthaus Lindner",
      startsAt: soon(40, 19),
    },
  });
  const lastYear = await db.meeting.create({
    data: {
      clubId: club.id,
      title: `Generalversammlung ${year - 1}`,
      startsAt: new Date(Date.UTC(year - 1, 2, 15, 18)),
      location: "Gasthaus Lindner",
      agenda: "Begrüßung\nBerichte\nEntlastung des Vorstands\nFestsetzung der Mitgliedsbeiträge\nAllfälliges",
      minutes: "Anwesend: 32 Mitglieder. Die Versammlung ist beschlussfähig.\n\nDer Kassier berichtet über ein ausgeglichenes Jahr.",
      invitationSentAt: new Date(Date.UTC(year - 1, 1, 20)),
      invitationCount: 58,
    },
  });
  await db.resolution.createMany({
    data: [
      {
        clubId: club.id,
        meetingId: lastYear.id,
        position: 1,
        text: "Der Vorstand wird einstimmig entlastet.",
        result: "ANGENOMMEN",
        votesYes: 32,
        votesNo: 0,
        votesAbstain: 0,
      },
      {
        clubId: club.id,
        meetingId: lastYear.id,
        position: 2,
        text: "Der Jahresbeitrag beträgt € 40, für Jugendliche € 25.",
        result: "ANGENOMMEN",
        votesYes: 29,
        votesNo: 1,
        votesAbstain: 2,
      },
    ],
  });
  await db.meeting.create({
    data: {
      clubId: club.id,
      title: `Generalversammlung ${year}`,
      startsAt: assembly.startsAt,
      location: "Gasthaus Lindner",
      agenda:
        "Begrüßung und Feststellung der Beschlussfähigkeit\nBericht der Obfrau\nBericht des Kassiers\nBericht der Rechnungsprüfer\nNeuwahl des Vorstands\nAllfälliges",
      eventId: assembly.id,
    },
  });

  // fee categories (members with these amounts are in them)
  const adults = await db.feeCategory.create({ data: { clubId: club.id, name: "Erwachsene", amount: 40, sortOrder: 1 } });
  const youth = await db.feeCategory.create({ data: { clubId: club.id, name: "Jugend", amount: 25, sortOrder: 2 } });
  await db.member.updateMany({ where: { clubId: club.id, fee: 40 }, data: { feeCategoryId: adults.id } });
  await db.member.updateMany({ where: { clubId: club.id, fee: 25 }, data: { feeCategoryId: youth.id } });

  // SEPA: creditor ID and a few mandates
  await db.club.update({ where: { id: club.id }, data: { creditorId: "AT14ZZZ00000123456" } });
  const mandates: [string, string][] = [
    ["Bauer", "AT242011182221219800"],
    ["Berger", "AT483200000012345864"],
    ["Gruber", "AT611420020010999999"],
  ];
  for (const [last, iban] of mandates) {
    const m = byLast(last);
    await db.member.update({
      where: { id: m.id },
      data: { sepaIban: iban, sepaMandateRef: `MITGL-${m.id.slice(-10).toUpperCase()}-DEMO`, sepaMandateDate: new Date(Date.UTC(year, 0, 10)) },
    });
  }

  // inventory with two loans
  const horn = await db.inventoryItem.create({
    data: { clubId: club.id, name: "Tenorhorn", category: "Instrumente", identifier: "4", condition: "gut", value: 2400, location: "Probelokal" },
  });
  await db.inventoryItem.create({ data: { clubId: club.id, name: "Klarinette B", category: "Instrumente", identifier: "11", condition: "neu", value: 1800 } });
  await db.inventoryItem.create({ data: { clubId: club.id, name: "Tracht Damen", category: "Trachten", identifier: "Gr. 38" } });
  const key = await db.inventoryItem.create({ data: { clubId: club.id, name: "Schlüssel Probelokal", category: "Schlüssel", identifier: "S2" } });
  await db.loan.createMany({
    data: [
      { clubId: club.id, itemId: horn.id, memberId: byLast("Wagner").id, borrowerName: "Lena Wagner", lentAt: new Date(Date.UTC(year, 1, 1)) },
      { clubId: club.id, itemId: key.id, memberId: byLast("Gruber").id, borrowerName: "Anna Gruber", lentAt: new Date(Date.UTC(year - 1, 8, 1)) },
    ],
  });
  await db.contact.create({ data: { clubId: club.id, name: "Marktgemeinde Grünbach", address: "Marktplatz 1\n4264 Grünbach", email: "gemeinde@demo.at" } });
  await db.contact.create({
    data: { clubId: club.id, name: "Raiffeisenbank Grünbach", address: "Hauptstraße 5\n4264 Grünbach", email: "sponsoring@demo.at", vatId: "ATU12345678" },
  });
  await db.note.create({
    data: {
      clubId: club.id,
      title: "Vorstandssitzung März",
      content: "– Neue Uniformen: Angebote einholen (Anna)\n– Jugendförderung beantragen (Franz)\n– Termin Frühjahrskonzert fixiert",
      pinned: true,
    },
  });
  await db.emailTemplate.create({
    data: {
      clubId: club.id,
      name: "Zahlungserinnerung",
      subject: "Mitgliedsbeitrag {{verein}}",
      body: "Hallo {{vorname}},\n\nbitte denk an deinen Mitgliedsbeitrag von {{beitrag}}.\nIBAN: {{iban}}\n\nDanke und liebe Grüße\nDer Vorstand",
    },
  });
  // Zusatzfunktionen: Online-Beitritt, Gruppen, Dienstpläne, Ehrungen
  await db.club.update({
    where: { id: club.id },
    data: {
      features: ["BEITRITT", "GRUPPEN", "DIENSTPLAENE", "EHRUNGEN"],
      joinIntro: "Du spielst ein Instrument oder willst es lernen? Wir freuen uns auf dich! Proben sind jeden Freitag um 20 Uhr.",
    },
  });
  await db.user.create({ data: { email: "pruefer@demo.at", name: "Karl Wimmer", passwordHash: password, role: "RECHNUNGSPRUEFER", clubId: club.id } });
  const jugend = await db.group.create({ data: { clubId: club.id, name: "Jugend", description: "Jugendorchester" } });
  const blech = await db.group.create({ data: { clubId: club.id, name: "Blech" } });
  await db.groupMember.createMany({
    data: [
      ...["Wagner", "Moser", "Bauer", "Steiner"].map((last) => ({ groupId: jugend.id, memberId: byLast(last).id, leader: last === "Steiner" })),
      { groupId: blech.id, memberId: byLast("Moser").id },
      { groupId: blech.id, memberId: byLast("Hofer").id, leader: true },
    ],
  });
  await db.event.create({ data: { clubId: club.id, title: "Jugendprobe", location: "Probelokal", startsAt: soon(5, 17), groupId: jugend.id } });
  const fest = await db.event.create({
    data: {
      clubId: club.id,
      title: "Frühschoppen beim Feuerwehrfest",
      location: "Festzelt Grünbach",
      startsAt: soon(12, 10),
      description: "Wir spielen und schenken aus.",
    },
  });
  const shiftAt = (h: number) => new Date(fest.startsAt.getTime() + h * 3_600_000);
  const ausschank = await db.shift.create({
    data: { clubId: club.id, eventId: fest.id, title: "Ausschank", startsAt: shiftAt(0), endsAt: shiftAt(4), slots: 3, notes: "Treffpunkt beim Zelt" },
  });
  const kassa = await db.shift.create({ data: { clubId: club.id, eventId: fest.id, title: "Kassa", startsAt: shiftAt(0), endsAt: shiftAt(4), slots: 2 } });
  await db.shift.create({ data: { clubId: club.id, eventId: fest.id, title: "Abbau", startsAt: shiftAt(4), endsAt: shiftAt(6), slots: 4 } });
  await db.shiftSignup.createMany({
    data: [
      { shiftId: ausschank.id, memberId: byLast("Huber").id },
      { shiftId: ausschank.id, memberId: byLast("Gruber").id },
      { shiftId: kassa.id, memberId: byLast("Leitner").id },
    ],
  });
  await db.honor.create({
    data: {
      clubId: club.id,
      memberId: byLast("Pichler").id,
      title: "Ehrennadel in Gold",
      awardedOn: new Date(Date.UTC(2020, 3, 18)),
      note: "Generalversammlung 2020",
    },
  });
  await db.budgetLine.createMany({
    data: [
      { type: "EINNAHME" as const, category: "Mitgliedsbeitrag", amount: 350 },
      { type: "EINNAHME" as const, category: "Förderung", amount: 1500 },
      { type: "EINNAHME" as const, category: "Veranstaltung", amount: 3000 },
      { type: "EINNAHME" as const, category: "Spende", amount: 500 },
      { type: "AUSGABE" as const, category: "Material", amount: 800 },
      { type: "AUSGABE" as const, category: "Miete", amount: 1200 },
      { type: "AUSGABE" as const, category: "Versicherung", amount: 400 },
      { type: "AUSGABE" as const, category: "Eventkosten", amount: 1500 },
    ].map((l) => ({ ...l, clubId: club.id, year })),
  });
  await db.membershipApplication.create({
    data: {
      clubId: club.id,
      firstName: "Paul",
      lastName: "Neumann",
      email: "paul.neumann@demo.at",
      city: "Grünbach",
      zip: "4264",
      message: "Ich spiele seit drei Jahren Posaune.",
    },
  });

  console.log(
    "Demo-Vereine angelegt (Passwort demo-passwort-123):\n  musikverein-gruenbach: obfrau@demo.at, kassier@demo.at, pruefer@demo.at, mitglied@demo.at\n  sportunion-tal: obmann@demo.at",
  );
}

main().finally(() => db.$disconnect());
