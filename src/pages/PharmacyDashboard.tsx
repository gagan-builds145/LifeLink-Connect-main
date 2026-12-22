import { api } from "@/convex/_generated/api";
import { SiteHeader } from "@/components/lifelink/SiteHeader";
import { PhotoUpload } from "@/components/lifelink/PhotoUpload";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { formatDateTime } from "@/lib/blood";
import { useQuery } from "convex/react";
import { ClipboardList, Loader2, Pill, Search, ShieldCheck, Stethoscope, Wallet } from "lucide-react";
import { useState } from "react";
import { Link } from "react-router";

/**
 * Pharmacy workspace. The only record this role can read is the medicine
 * receipt a hospital doctor sent, looked up by the donor's LifeLink ID.
 */
export default function PharmacyDashboard() {
  const [donorId, setDonorId] = useState("");
  const profile = useQuery(api.pharmacy.myProfile);
  const avatarUrl = useQuery(api.profiles.myAvatar);
  const lookup = useQuery(
    api.pharmacy.lookupReceipts,
    donorId.trim().length >= 3 ? { donorId: donorId.trim() } : "skip",
  );

  return (
    <div className="min-h-screen bg-background">
      <SiteHeader />
      <main className="mx-auto w-full max-w-4xl px-4 py-8 sm:px-6 lg:px-8">
        <p className="text-[10px] font-bold uppercase tracking-[0.2em] text-primary">Pharmacy</p>
        <h1 className="mt-1 font-display text-[26px] font-extrabold">Medicine receipt lookup</h1>
        <p className="mt-1 max-w-2xl text-[12px] leading-6 text-muted-foreground">
          Type the donor's LifeLink ID. You see only the medicine receipt a hospital doctor sent for
          that donor — no blood group, phone number or medical history.
        </p>

        {profile && (
          <p className="mt-2 inline-flex items-center gap-1.5 rounded-full border border-border bg-muted/30 px-2.5 py-1 text-[10.5px] text-muted-foreground">
            <ShieldCheck className="size-3 text-teal-600" />
            {profile.name} · licence {profile.licenceNumber} · {profile.city}
          </p>
        )}

        <div className="mt-3">
          <Button asChild size="sm" variant="outline" className="h-8 gap-1.5 text-[11px]" >
            <Link to="/payroll">
              <Wallet className="size-3.5" />
              LifeLink Payroll
            </Link>
          </Button>
        </div>

        <section className="mt-4 rounded-2xl border border-border bg-card p-4">
          <h2 className="text-[13px] font-bold">Profile photo</h2>
          <PhotoUpload
            kind="user"
            currentUrl={avatarUrl}
            name={profile?.name ?? "Pharmacy"}
            label="Upload profile photo"
            className="mt-2"
          />
        </section>

        <section className="mt-5 rounded-2xl border border-border bg-card p-5">
          <div className="max-w-sm space-y-1.5">
            <Label htmlFor="pharmacy-donor-id">Donor LifeLink ID</Label>
            <div className="relative">
              <Search className="pointer-events-none absolute left-2.5 top-2.5 size-3.5 text-muted-foreground" />
              <Input
                id="pharmacy-donor-id"
                className="pl-8 uppercase"
                placeholder="LL-D-0001"
                value={donorId}
                onChange={(event) => setDonorId(event.target.value.toUpperCase())}
              />
            </div>
          </div>

          <div className="mt-4 space-y-3">
            {lookup === undefined ? (
              <div className="flex items-center justify-center gap-2 py-8 text-[12px] text-muted-foreground">
                <Loader2 className="size-4 animate-spin" /> Loading receipts…
              </div>
            ) : lookup.receipts.length === 0 ? (
              <p className="rounded-xl border border-dashed border-border bg-muted/20 px-3 py-8 text-center text-[11.5px] text-muted-foreground">
                No medicine receipt for {lookup.donorId}. Ask the doctor to send a prescription first.
              </p>
            ) : (
              lookup.receipts.map((receipt) => (
                <article key={receipt._id} className="rounded-xl border border-border bg-background p-4">
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div>
                      <p className="flex items-center gap-1.5 text-[12.5px] font-bold">
                        <Stethoscope className="size-3.5 text-primary" /> {receipt.doctorName}
                      </p>
                      <p className="text-[10.5px] text-muted-foreground">
                        {receipt.hospitalName}
                        {receipt.hospitalCity ? ` · ${receipt.hospitalCity}` : ""} ·{" "}
                        {formatDateTime(receipt.createdAt)}
                      </p>
                    </div>
                    <Badge variant="secondary">
                      {receipt.items.length} medicine{receipt.items.length === 1 ? "" : "s"}
                    </Badge>
                  </div>

                  <div className="mt-3 overflow-x-auto">
                    <table className="w-full min-w-[420px] text-left text-[11px]">
                      <thead>
                        <tr className="border-b border-border text-[9px] uppercase tracking-[0.1em] text-muted-foreground">
                          <th className="pb-1.5 pr-3">Medicine</th>
                          <th className="pb-1.5 pr-3">Dose</th>
                          <th className="pb-1.5 pr-3">Quantity</th>
                          <th className="pb-1.5">Instructions</th>
                        </tr>
                      </thead>
                      <tbody>
                        {receipt.items.map((item, index) => (
                          <tr key={`${receipt._id}-${index}`} className="border-b border-border/60">
                            <td className="py-1.5 pr-3 font-semibold">{item.name}</td>
                            <td className="py-1.5 pr-3">{item.dose}</td>
                            <td className="py-1.5 pr-3">{item.quantity}</td>
                            <td className="py-1.5 text-muted-foreground">
                              {item.instructions ?? "—"}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>

                </article>
              ))
            )}
          </div>
        </section>

        <section className="mt-4 flex flex-wrap items-center gap-2 rounded-xl border border-border bg-muted/20 px-3 py-2 text-[10px] text-muted-foreground">
          <Pill className="size-3 text-primary" />
          Dispense only what the receipt lists. This page does not change stock, price or the donor
          record.
          <ClipboardList className="ml-auto size-3" />
        </section>
      </main>
    </div>
  );
}
