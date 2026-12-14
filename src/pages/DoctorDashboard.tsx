import { api } from "@/convex/_generated/api";
import { SiteHeader } from "@/components/lifelink/SiteHeader";
import { formatDateTime } from "@/lib/blood";
import { RoleSwitcher } from "@/components/lifelink/RoleSwitcher";
import { Badge } from "@/components/ui/badge";
import { friendlyError } from "@/lib/utils";
import { useMutation, useQuery } from "convex/react";
import { Hospital, Loader2, Stethoscope } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";

/**
 * Doctor workspace. A doctor is added by a hospital, never at sign-up. The page
 * shows the doctor ID and lets a doctor who works at more than one hospital
 * switch between them.
 */
export default function DoctorDashboard() {
  const data = useQuery(api.doctors.myDoctors);
  const receipts = useQuery(api.pharmacy.myIssuedReceipts);
  const switchHospital = useMutation(api.doctors.switchHospital);
  const [busy, setBusy] = useState<string | null>(null);

  const choose = async (doctorProfileId: string, hospitalName: string) => {
    setBusy(doctorProfileId);
    try {
      await switchHospital({
        doctorProfileId: doctorProfileId as Parameters<typeof switchHospital>[0]["doctorProfileId"],
      });
      toast.success(`Now working at ${hospitalName}`);
    } catch (error) {
      toast.error("Could not switch hospital", { description: friendlyError(error) });
    } finally {
      setBusy(null);
    }
  };

  return (
    <div className="min-h-screen bg-background">
      <SiteHeader />
      <main className="mx-auto w-full max-w-3xl px-4 py-8 sm:px-6 lg:px-8">
        <p className="text-[10px] font-bold uppercase tracking-[0.2em] text-primary">Doctor</p>
        <h1 className="mt-1 font-display text-[26px] font-extrabold">Doctor workspace</h1>
        <p className="mt-1 max-w-2xl text-[12px] leading-6 text-muted-foreground">
          A hospital adds you with your email and donor ID. Your doctor ID starts with the first
          three letters of the hospital name.
        </p>

        {data === undefined ? (
          <div className="mt-6 flex items-center gap-2 text-[12px] text-muted-foreground">
            <Loader2 className="size-4 animate-spin" /> Loading your hospitals…
          </div>
        ) : data.hospitals.length === 0 ? (
          <p className="mt-6 rounded-xl border border-dashed border-border bg-muted/20 px-3 py-8 text-center text-[11.5px] text-muted-foreground">
            No hospital has added you as a doctor yet.
          </p>
        ) : (
          <>
            <section className="mt-5 rounded-2xl border border-border bg-card p-5">
              <p className="text-[10px] uppercase tracking-[0.12em] text-muted-foreground">
                Your doctor ID
              </p>
              <p className="mt-1 flex items-center gap-2 font-mono text-[20px] font-bold">
                <Stethoscope className="size-4 text-primary" /> {data.activeDoctorId}
              </p>
            </section>

            <section className="mt-4 rounded-2xl border border-border bg-card p-5">
              <h2 className="flex items-center gap-2 text-[14px] font-bold">
                <Hospital className="size-4 text-primary" /> Your hospitals
              </h2>
              <p className="mt-1 text-[11.5px] leading-5 text-muted-foreground">
                Switch to the hospital you are working in now.
              </p>
              <div className="mt-3 space-y-2">
                {data.hospitals.map((row) => (
                  <div
                    key={row._id}
                    className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-border bg-background p-3"
                  >
                    <div>
                      <p className="text-[12.5px] font-semibold">{row.hospitalName}</p>
                      <p className="font-mono text-[10.5px] text-muted-foreground">{row.doctorId}</p>
                    </div>
                    {row.active ? (
                      <Badge variant="secondary">Working here now</Badge>
                    ) : (
                      <button
                        type="button"
                        disabled={busy != null}
                        onClick={() => void choose(row._id, row.hospitalName)}
                        className="inline-flex items-center gap-1.5 rounded-lg border border-border px-2.5 py-1.5 text-[11px] font-semibold transition-colors hover:bg-muted disabled:opacity-60"
                      >
                        {busy === row._id && <Loader2 className="size-3 animate-spin" />}
                        Switch to this hospital
                      </button>
                    )}
                  </div>
                ))}
              </div>
            </section>
          </>
        )}

        {receipts && receipts.length > 0 && (
          <section className="mt-4 rounded-2xl border border-border bg-card p-5">
            <h2 className="text-[14px] font-bold">Receipts you issued</h2>
            <div className="mt-3 space-y-2">
              {receipts.map((receipt) => (
                <div key={receipt._id} className="rounded-xl border border-border bg-background p-3 text-[11.5px]">
                  <p className="font-semibold">
                    {receipt.donorId} · {receipt.doctorId ?? "—"}
                  </p>
                  <p className="text-muted-foreground">
                    {receipt.hospitalName}
                    {receipt.hospitalCity ? ` · ${receipt.hospitalCity}` : ""} ·{" "}
                    {formatDateTime(receipt.createdAt)} · {receipt.items.length} medicine(s)
                  </p>
                </div>
              ))}
            </div>
          </section>
        )}

        <RoleSwitcher className="mt-4 rounded-2xl border border-border bg-card p-4" />
      </main>
    </div>
  );
}
