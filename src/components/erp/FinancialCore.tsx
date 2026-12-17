import { useState } from "react";
import { Plus, Trash2 } from "lucide-react";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import {
  hasNonZeroAmount,
  statements,
  sumMoney,
  trialBalance,
  validateEntry,
  type Entry,
  type Line,
} from "@/lib/ledger/engine";
import { demoAccounts as accounts, demoEntries } from "@/lib/ledger/demo-books";
import { t, type Key, type Lang } from "@/lib/i18n";

const formatMoney = (amount: string) => {
  const [signedWhole = "0", fraction = ""] = amount.split(".");
  const negative = signedWhole.startsWith("-");
  const whole = negative ? signedWhole.slice(1) : signedWhole;
  const groupedWhole = BigInt(whole).toLocaleString("en-US");
  return `${negative ? "-" : ""}${groupedWhole}.${fraction.padEnd(2, "0")}`;
};
const Money = ({ value }: { value: string }) => (
  <bdi dir="ltr" className="font-mono tabular-nums">
    {formatMoney(value)}
  </bdi>
);
const blank = (): Line => ({ account: "", debit: "", credit: "" });

export function FinancialCore({ lang, scopeKey }: { lang: Lang; scopeKey: string }) {
  const L = (key: Key) => t(key, lang);
  const [books, setBooks] = useState<Record<string, Entry[]>>({});
  const entries = books[scopeKey] ?? demoEntries;
  const [memo, setMemo] = useState("");
  const [lines, setLines] = useState<Line[]>([blank(), blank()]);
  const [error, setError] = useState<string | null>(null);
  const name = (code: string) =>
    accounts.find((account) => account.code === code)?.name[lang] ?? code;
  const tb = trialBalance(entries, accounts);
  const fs = statements(entries, accounts);
  const totD = sumMoney(lines.map((line) => line.debit));
  const totC = sumMoney(lines.map((line) => line.credit));
  const totalsBalanced =
    totD !== null &&
    totC !== null &&
    totD === totC &&
    totD !== "0.00" &&
    validateEntry(lines, accounts) === null;
  const setLine = (index: number, patch: Partial<Line>) =>
    setLines(lines.map((line, lineIndex) => (lineIndex === index ? { ...line, ...patch } : line)));

  const post = () => {
    const validationError = validateEntry(lines, accounts);
    if (validationError) return setError(validationError);
    const used = lines.filter(
      (line) => hasNonZeroAmount(line.debit) || hasNonZeroAmount(line.credit),
    );
    setBooks({
      ...books,
      [scopeKey]: [
        ...entries,
        {
          no: entries.length + 1,
          date: new Date().toISOString().slice(0, 10),
          memo: memo || "—",
          lines: used,
        },
      ],
    });
    setLines([blank(), blank()]);
    setMemo("");
    setError(null);
  };

  return (
    <Card className="p-5">
      <h2 className="font-semibold">{L("finCore")}</h2>
      <p className="mt-1 text-sm text-muted-foreground">{L("finCoreSub")}</p>
      <Tabs defaultValue="je" className="mt-4">
        <TabsList className="flex h-auto flex-wrap">
          <TabsTrigger value="je">{L("journal")}</TabsTrigger>
          <TabsTrigger value="coa">{L("coa")}</TabsTrigger>
          <TabsTrigger value="tb">{L("trialBalance")}</TabsTrigger>
          <TabsTrigger value="fs">{L("statementsTab")}</TabsTrigger>
        </TabsList>

        <TabsContent value="je" className="space-y-4">
          <div className="space-y-2 rounded-md border p-3">
            <Input
              aria-label={L("memo")}
              placeholder={L("memo")}
              value={memo}
              onChange={(event) => setMemo(event.target.value)}
            />
            {lines.map((line, index) => (
              <div
                key={index}
                className="grid grid-cols-[minmax(0,2fr)_minmax(0,1fr)_minmax(0,1fr)_auto] gap-2"
              >
                <select
                  aria-label={`${L("account")} ${index + 1}`}
                  className="h-9 min-w-0 rounded-md border bg-background px-2 text-sm"
                  value={line.account}
                  onChange={(event) => setLine(index, { account: event.target.value })}
                >
                  <option value="">{L("account")}</option>
                  {accounts.map((account) => (
                    <option key={account.code} value={account.code}>
                      {account.code} · {account.name[lang]}
                    </option>
                  ))}
                </select>
                <Input
                  aria-label={`${L("debit")} ${index + 1}`}
                  type="text"
                  inputMode="decimal"
                  dir="ltr"
                  placeholder={L("debit")}
                  value={line.debit}
                  onChange={(event) => setLine(index, { debit: event.target.value })}
                />
                <Input
                  aria-label={`${L("credit")} ${index + 1}`}
                  type="text"
                  inputMode="decimal"
                  dir="ltr"
                  placeholder={L("credit")}
                  value={line.credit}
                  onChange={(event) => setLine(index, { credit: event.target.value })}
                />
                <Button
                  variant="ghost"
                  size="icon"
                  aria-label={L("removeLine")}
                  disabled={lines.length <= 2}
                  onClick={() => setLines(lines.filter((_, lineIndex) => lineIndex !== index))}
                >
                  <Trash2 />
                </Button>
              </div>
            ))}
            <div className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-2 text-sm sm:flex sm:justify-between">
              <Button variant="outline" size="sm" onClick={() => setLines([...lines, blank()])}>
                <Plus /> {L("addLine")}
              </Button>
              <span className={totalsBalanced ? "text-success" : "text-muted-foreground"}>
                {totD === null ? "—" : <Money value={totD} />} /{" "}
                {totC === null ? "—" : <Money value={totC} />}
              </span>
            </div>
            {error && (
              <p role="alert" className="text-sm text-destructive">
                {L(`err_${error}` as Key)}
              </p>
            )}
            <Button onClick={post}>{L("post")}</Button>
          </div>
          <ul className="space-y-2 text-sm">
            {[...entries].reverse().map((entry) => (
              <li key={entry.no} className="rounded-md border p-3">
                <p className="font-medium">
                  <bdi dir="ltr">
                    JE-{String(entry.no).padStart(4, "0")} · {entry.date}
                  </bdi>{" "}
                  — {entry.memo}
                </p>
                {entry.lines.map((line, index) => (
                  <p
                    key={index}
                    className="grid grid-cols-[minmax(0,1fr)_auto] gap-2 text-muted-foreground"
                  >
                    <span className="truncate">{name(line.account)}</span>
                    <span>
                      {hasNonZeroAmount(line.debit) ? (
                        <Money value={line.debit} />
                      ) : (
                        <>
                          (<Money value={line.credit} />)
                        </>
                      )}
                    </span>
                  </p>
                ))}
              </li>
            ))}
          </ul>
        </TabsContent>

        <TabsContent value="coa">
          <ul className="divide-y text-sm">
            {accounts.map((account) => (
              <li
                key={account.code}
                className="grid grid-cols-[4rem_minmax(0,1fr)_auto] gap-2 py-2"
              >
                <bdi dir="ltr" className="font-mono">
                  {account.code}
                </bdi>
                <span>{account.name[lang]}</span>
                <span className="text-muted-foreground">{L(`type_${account.type}` as Key)}</span>
              </li>
            ))}
          </ul>
        </TabsContent>

        <TabsContent value="tb" className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="text-muted-foreground">
                <th className="py-2 text-start">{L("account")}</th>
                <th className="text-end">{L("debit")}</th>
                <th className="text-end">{L("credit")}</th>
              </tr>
            </thead>
            <tbody>
              {tb
                .filter((row) => row.debit !== "0.00" || row.credit !== "0.00")
                .map((row) => (
                  <tr key={row.code} className="border-t">
                    <td className="py-2">{name(row.code)}</td>
                    <td className="text-end">
                      <Money value={row.debit} />
                    </td>
                    <td className="text-end">
                      <Money value={row.credit} />
                    </td>
                  </tr>
                ))}
              <tr className="border-t font-semibold">
                <td className="py-2">{L("total")}</td>
                <td className="text-end">
                  <Money
                    value={sumMoney(tb.map((row) => row.debit)) ?? "0.00"}
                  />
                </td>
                <td className="text-end">
                  <Money
                    value={sumMoney(tb.map((row) => row.credit)) ?? "0.00"}
                  />
                </td>
              </tr>
            </tbody>
          </table>
        </TabsContent>

        <TabsContent value="fs" className="grid gap-4 sm:grid-cols-2">
          {[
            {
              heading: L("incomeStatement"),
              rows: [
                ["revenue", fs.revenue],
                ["expenses", fs.expenses],
                ["netIncome", fs.netIncome],
              ],
            },
            {
              heading: L("financialPosition"),
              rows: [
                ["assets", fs.assets],
                ["liabilities", fs.liabilities],
                ["equity", fs.equity],
              ],
            },
          ].map((block) => (
            <div key={block.heading} className="rounded-md border p-3 text-sm">
              <h3 className="font-semibold">{block.heading}</h3>
              {block.rows.map(([key, value]) => (
                <p key={key} className="mt-2 flex justify-between gap-2">
                  <span>{L(key as Key)}</span>
                  <Money value={value} />
                </p>
              ))}
            </div>
          ))}
          <p className="text-sm text-muted-foreground sm:col-span-2">
            {fs.balanced ? L("bsBalanced") : L("bsNotBalanced")}
          </p>
        </TabsContent>
      </Tabs>
    </Card>
  );
}
