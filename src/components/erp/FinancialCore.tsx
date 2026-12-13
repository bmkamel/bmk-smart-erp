import { useState } from "react";
import { Plus, Trash2 } from "lucide-react";
import { Card } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import {
  statements,
  trialBalance,
  validateEntry,
  type Entry,
  type Line,
} from "@/lib/ledger/engine";
import { demoAccounts as accounts, demoEntries } from "@/lib/ledger/demo-books";
import { t, type Key, type Lang } from "@/lib/i18n";

const fmt = (n: number) =>
  n.toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const Num = ({ v }: { v: number }) => (
  <bdi dir="ltr" className="font-mono tabular-nums">
    {fmt(v)}
  </bdi>
);
const blank = (): Line => ({ account: "", debit: 0, credit: 0 });

export function FinancialCore({ lang, scopeKey }: { lang: Lang; scopeKey: string }) {
  const L = (k: Key) => t(k, lang);
  const [books, setBooks] = useState<Record<string, Entry[]>>({});
  const entries = books[scopeKey] ?? demoEntries;
  const [memo, setMemo] = useState("");
  const [lines, setLines] = useState<Line[]>([blank(), blank()]);
  const [error, setError] = useState<string | null>(null);
  const name = (code: string) => accounts.find((a) => a.code === code)?.name[lang] ?? code;
  const tb = trialBalance(entries, accounts);
  const fs = statements(entries, accounts);
  const totD = lines.reduce((s, l) => s + (l.debit || 0), 0),
    totC = lines.reduce((s, l) => s + (l.credit || 0), 0);
  const setLine = (i: number, p: Partial<Line>) =>
    setLines(lines.map((l, j) => (j === i ? { ...l, ...p } : l)));

  const post = () => {
    const err = validateEntry(lines, accounts);
    if (err) return setError(err);
    const used = lines.filter((l) => l.debit || l.credit);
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
              onChange={(e) => setMemo(e.target.value)}
            />
            {lines.map((l, i) => (
              <div
                key={i}
                className="grid grid-cols-[minmax(0,2fr)_minmax(0,1fr)_minmax(0,1fr)_auto] gap-2"
              >
                <select
                  aria-label={`${L("account")} ${i + 1}`}
                  className="h-9 min-w-0 rounded-md border bg-background px-2 text-sm"
                  value={l.account}
                  onChange={(e) => setLine(i, { account: e.target.value })}
                >
                  <option value="">{L("account")}</option>
                  {accounts.map((a) => (
                    <option key={a.code} value={a.code}>
                      {a.code} · {a.name[lang]}
                    </option>
                  ))}
                </select>
                <Input
                  aria-label={`${L("debit")} ${i + 1}`}
                  type="number"
                  min={0}
                  step="0.01"
                  dir="ltr"
                  placeholder={L("debit")}
                  value={l.debit || ""}
                  onChange={(e) => setLine(i, { debit: Number(e.target.value) })}
                />
                <Input
                  aria-label={`${L("credit")} ${i + 1}`}
                  type="number"
                  min={0}
                  step="0.01"
                  dir="ltr"
                  placeholder={L("credit")}
                  value={l.credit || ""}
                  onChange={(e) => setLine(i, { credit: Number(e.target.value) })}
                />
                <Button
                  variant="ghost"
                  size="icon"
                  aria-label={L("removeLine")}
                  disabled={lines.length <= 2}
                  onClick={() => setLines(lines.filter((_, j) => j !== i))}
                >
                  <Trash2 />
                </Button>
              </div>
            ))}
            <div className="grid grid-cols-[minmax(0,1fr)_auto] items-center gap-2 text-sm sm:flex sm:justify-between">
              <Button variant="outline" size="sm" onClick={() => setLines([...lines, blank()])}>
                <Plus /> {L("addLine")}
              </Button>
              <span
                className={totD === totC && totD > 0 ? "text-success" : "text-muted-foreground"}
              >
                <Num v={totD} /> / <Num v={totC} />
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
            {[...entries].reverse().map((e) => (
              <li key={e.no} className="rounded-md border p-3">
                <p className="font-medium">
                  <bdi dir="ltr">
                    JE-{String(e.no).padStart(4, "0")} · {e.date}
                  </bdi>{" "}
                  — {e.memo}
                </p>
                {e.lines.map((l, i) => (
                  <p
                    key={i}
                    className="grid grid-cols-[minmax(0,1fr)_auto] gap-2 text-muted-foreground"
                  >
                    <span className="truncate">{name(l.account)}</span>
                    <span>
                      {l.debit ? (
                        <Num v={l.debit} />
                      ) : (
                        <>
                          (<Num v={l.credit} />)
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
            {accounts.map((a) => (
              <li key={a.code} className="grid grid-cols-[4rem_minmax(0,1fr)_auto] gap-2 py-2">
                <bdi dir="ltr" className="font-mono">
                  {a.code}
                </bdi>
                <span>{a.name[lang]}</span>
                <span className="text-muted-foreground">{L(`type_${a.type}` as Key)}</span>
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
                .filter((r) => r.debit || r.credit)
                .map((r) => (
                  <tr key={r.code} className="border-t">
                    <td className="py-2">{name(r.code)}</td>
                    <td className="text-end">
                      <Num v={r.debit} />
                    </td>
                    <td className="text-end">
                      <Num v={r.credit} />
                    </td>
                  </tr>
                ))}
              <tr className="border-t font-semibold">
                <td className="py-2">{L("total")}</td>
                <td className="text-end">
                  <Num v={tb.reduce((s, r) => s + r.debit, 0)} />
                </td>
                <td className="text-end">
                  <Num v={tb.reduce((s, r) => s + r.credit, 0)} />
                </td>
              </tr>
            </tbody>
          </table>
        </TabsContent>

        <TabsContent value="fs" className="grid gap-4 sm:grid-cols-2">
          {[
            {
              h: L("incomeStatement"),
              rows: [
                ["revenue", fs.revenue],
                ["expenses", fs.expenses],
                ["netIncome", fs.netIncome],
              ],
            },
            {
              h: L("financialPosition"),
              rows: [
                ["assets", fs.assets],
                ["liabilities", fs.liabilities],
                ["equity", fs.equity],
              ],
            },
          ].map((b) => (
            <div key={b.h} className="rounded-md border p-3 text-sm">
              <h3 className="font-semibold">{b.h}</h3>
              {b.rows.map(([k, v]) => (
                <p key={k as string} className="mt-2 flex justify-between gap-2">
                  <span>{L(k as Key)}</span>
                  <Num v={v as number} />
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
