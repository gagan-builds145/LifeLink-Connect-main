import { api } from "@/convex/_generated/api";
import { Button } from "@/components/ui/button";
import { useQuery } from "convex/react";
import {
  ArrowLeft,
  ChevronDown,
  Loader2,
  Printer,
  ReceiptText,
} from "lucide-react";
import { Link } from "react-router";

function money(value: number) {
  return new Intl.NumberFormat("en-IN", {
    style: "currency",
    currency: "INR",
    maximumFractionDigits: 2,
  }).format(value);
}

function formatDate(timestamp: number) {
  return new Date(timestamp).toLocaleDateString("en-IN", {
    day: "numeric",
    month: "short",
    year: "numeric",
  });
}

export default function MemberBillsPage() {
  const bills = useQuery(api.memberRecords.myHospitalBills);

  return (
    <main className="min-h-screen bg-[linear-gradient(180deg,#ffffff_0%,#f5fafc_45%,#edf7fa_100%)]">
      <div className="mx-auto w-full max-w-4xl px-4 py-6 sm:px-6 sm:py-8">
        <Button asChild variant="ghost" size="sm" className="mb-4 h-9 gap-1.5 text-muted-foreground">
          <Link to="/community/dashboard">
            <ArrowLeft className="size-3.5" /> Back to home
          </Link>
        </Button>
        <p className="text-[10px] font-bold uppercase tracking-[0.18em] text-sky-700">History</p>
        <h1 className="mt-1 font-display text-2xl font-extrabold tracking-tight text-slate-900">
          Hospital Bills
        </h1>
        <p className="mt-1 text-[12px] leading-5 text-slate-600">
          Bills linked to your Member ID. Each bill shows its payment status and line items.
        </p>

        {bills === undefined ? (
          <div className="mt-6 flex items-center gap-2 rounded-2xl border border-sky-100 bg-white p-5 text-[12px] text-slate-500">
            <Loader2 className="size-4 animate-spin" /> Loading your hospital bills…
          </div>
        ) : bills.length === 0 ? (
          <div className="mt-6 rounded-3xl border border-dashed border-sky-200 bg-white p-8 text-center">
            <ReceiptText className="mx-auto size-8 text-slate-400" />
            <h2 className="mt-3 font-display text-lg font-bold text-slate-900">
              No hospital bills yet
            </h2>
            <p className="mx-auto mt-1 max-w-md text-[12px] leading-5 text-slate-500">
              When a hospital sends a bill to your Member ID, it appears here with its payment status.
            </p>
          </div>
        ) : (
          <div className="mt-6 space-y-4">
            {bills.map((bill) => {
              const statusTone =
                bill.status === "paid"
                  ? "bg-emerald-50 text-emerald-700 ring-emerald-200"
                  : bill.status === "partial"
                    ? "bg-amber-50 text-amber-700 ring-amber-200"
                    : "bg-rose-50 text-rose-700 ring-rose-200";
              return (
                <article
                  key={String(bill._id)}
                  className="rounded-2xl border border-sky-100 bg-white p-4 shadow-[0_2px_10px_rgba(15,23,42,0.04)] sm:p-5"
                >
                  <div className="flex flex-wrap items-start justify-between gap-3">
                    <div className="min-w-0">
                      <h2 className="font-display text-[16px] font-extrabold text-slate-900">
                        {bill.hospitalName}
                      </h2>
                      <p className="mt-0.5 text-[11px] text-slate-500">
                        {bill.billNumber} · {formatDate(bill.createdAt)}
                      </p>
                    </div>
                    <span
                      className={`rounded-full px-2.5 py-1 text-[10px] font-bold ring-1 ${statusTone}`}
                    >
                      {bill.statusLabel}
                    </span>
                  </div>

                  <div className="mt-4 grid grid-cols-2 gap-3 rounded-xl bg-sky-50/60 p-3 text-[11.5px] sm:grid-cols-3">
                    <div>
                      <p className="text-slate-500">Bill amount</p>
                      <p className="mt-0.5 text-[14px] font-extrabold text-slate-900">
                        {money(bill.total)}
                      </p>
                    </div>
                    <div>
                      <p className="text-slate-500">Paid</p>
                      <p className="mt-0.5 font-bold text-slate-800">{money(bill.paidTotal)}</p>
                    </div>
                    <div>
                      <p className="text-slate-500">Remaining</p>
                      <p className="mt-0.5 font-bold text-slate-800">{money(bill.remaining)}</p>
                    </div>
                  </div>

                  <details className="group mt-3 rounded-xl border border-sky-100">
                    <summary className="flex cursor-pointer list-none items-center justify-between gap-2 px-3 py-2.5 text-[12px] font-semibold text-slate-700">
                      Bill details and payment history
                      <ChevronDown className="size-4 transition-transform group-open:rotate-180" />
                    </summary>
                    <div className="border-t border-sky-100 p-3 text-[11.5px]">
                      <div className="overflow-x-auto">
                        <table className="w-full min-w-[420px] text-left">
                          <thead className="text-[10px] uppercase tracking-wide text-slate-500">
                            <tr>
                              <th className="pb-1.5">Service</th>
                              <th className="pb-1.5 text-right">Qty</th>
                              <th className="pb-1.5 text-right">Rate</th>
                              <th className="pb-1.5 text-right">Amount</th>
                            </tr>
                          </thead>
                          <tbody className="divide-y divide-sky-50">
                            {bill.items.map((item, index) => (
                              <tr key={`${item.service}-${index}`}>
                                <td className="py-1.5 pr-2 font-medium text-slate-800">{item.service}</td>
                                <td className="py-1.5 text-right text-slate-600">{item.quantity}</td>
                                <td className="py-1.5 text-right text-slate-600">{money(item.rate)}</td>
                                <td className="py-1.5 text-right font-semibold text-slate-800">
                                  {money(item.amount)}
                                </td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                      <dl className="mt-3 space-y-1 border-t border-sky-100 pt-2 text-slate-600">
                        <div className="flex justify-between gap-3">
                          <dt>Subtotal</dt>
                          <dd>{money(bill.subtotal)}</dd>
                        </div>
                        {bill.discount > 0 && (
                          <div className="flex justify-between gap-3">
                            <dt>Discount</dt>
                            <dd>−{money(bill.discount)}</dd>
                          </div>
                        )}
                        {bill.tax > 0 && (
                          <div className="flex justify-between gap-3">
                            <dt>Tax ({bill.taxPercent}%)</dt>
                            <dd>{money(bill.tax)}</dd>
                          </div>
                        )}
                        <div className="flex justify-between gap-3 font-bold text-slate-900">
                          <dt>Total</dt>
                          <dd>{money(bill.total)}</dd>
                        </div>
                      </dl>
                      {bill.notes && (
                        <p className="mt-2 rounded-lg bg-slate-50 p-2 text-[11px] text-slate-600">
                          Note: {bill.notes}
                        </p>
                      )}
                      <p className="mt-3 text-[11px] font-semibold text-slate-700">Payments</p>
                      {bill.payments.length === 0 ? (
                        <p className="mt-1 text-[11px] text-slate-500">No payment recorded yet.</p>
                      ) : (
                        <ul className="mt-1 space-y-1">
                          {bill.payments.map((payment) => (
                            <li
                              key={String(payment._id)}
                              className="flex flex-wrap justify-between gap-2 rounded-lg bg-slate-50 px-2 py-1.5 text-[11px]"
                            >
                              <span>
                                {payment.methodLabel} · {formatDate(payment.createdAt)}
                              </span>
                              <span className="font-semibold">{money(payment.amount)}</span>
                            </li>
                          ))}
                        </ul>
                      )}
                    </div>
                  </details>

                  <div className="mt-3 flex justify-end">
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      className="h-8 gap-1.5 text-[11px]"
                      onClick={() => window.print()}
                    >
                      <Printer className="size-3.5" /> Print / save PDF
                    </Button>
                  </div>
                </article>
              );
            })}
          </div>
        )}
      </div>
    </main>
  );
}
