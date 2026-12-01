"use client";

import { ActionForm, Input, Select, SubmitButton, Textarea } from "@/components/ui/form";
import { answerQuestion, askQuestion, completeAudit } from "./actions";

export function QuestionForm({ year, transactionId, question }: { year: number; transactionId: string; question?: string | null }) {
  return (
    <ActionForm action={askQuestion} className="space-y-2">
      <input type="hidden" name="year" value={year} />
      <input type="hidden" name="transactionId" value={transactionId} />
      <Textarea
        label="Rückfrage an den Kassier"
        name="question"
        rows={2}
        defaultValue={question ?? ""}
        placeholder="z. B. Beleg fehlt, wofür war diese Ausgabe?"
      />
      <SubmitButton variant="secondary">Rückfrage speichern</SubmitButton>
    </ActionForm>
  );
}

export function AnswerForm({ checkId, answer }: { checkId: string; answer?: string | null }) {
  return (
    <ActionForm action={answerQuestion} className="space-y-2">
      <input type="hidden" name="checkId" value={checkId} />
      <Textarea label="Antwort" name="answer" rows={2} defaultValue={answer ?? ""} />
      <SubmitButton variant="secondary">Antwort speichern</SubmitButton>
    </ActionForm>
  );
}

export function ReportForm({ year, auditors, result }: { year: number; auditors: string; result: string }) {
  return (
    <ActionForm action={completeAudit}>
      <input type="hidden" name="year" value={year} />
      <Input label="Rechnungsprüfer" name="auditors" defaultValue={auditors} required hint="Namen, wie sie im Bericht stehen sollen" />
      <Textarea label="Prüfergebnis" name="result" defaultValue={result} rows={7} required />
      <Select
        label="Empfehlung an die Generalversammlung"
        name="discharge"
        defaultValue="ja"
        options={[
          { value: "ja", label: "Entlastung des Vorstands empfohlen" },
          { value: "nein", label: "Entlastung nicht empfohlen" },
        ]}
      />
      <SubmitButton>Prüfung abschließen</SubmitButton>
    </ActionForm>
  );
}
