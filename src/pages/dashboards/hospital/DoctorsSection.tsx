import { api } from "@/convex/_generated/api";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { formatDateTime } from "@/lib/blood";
import { friendlyError } from "@/lib/utils";
import { useMutation, useQuery } from "convex/react";
import { Loader2, Stethoscope, UserPlus } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";
import { SectionHeading } from "@/components/lifelink/community/shared";

/**
 * Hospital-side doctor list. The hospital adds an existing account by email and
 * donor ID, and the doctor ID starts with the hospital's first three letters.
 * Doctors never appear in the sign-up role list.
 */
export function DoctorsSection() {
  const doctors = useQuery(api.doctors.hospitalDoctors);
  const addDoctor = useMutation(api.doctors.addDoctor);
  const [email, setEmail] = useState("");
  const [donorId, setDonorId] = useState("");
  const [busy, setBusy] = useState(false);

  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    setBusy(true);
    try {
      const result = await addDoctor({ email: email.trim(), donorId: donorId.trim() });
      toast.success(
        result.alreadyAdded
          ? `Doctor ID ${result.doctorId} is already at this hospital`
          : `Doctor added with ID ${result.doctorId}`,
        { description: "The doctor can now open the Doctor workspace." },
      );
      setEmail("");
      setDonorId("");
    } catch (error) {
      toast.error("Could not add the doctor", { description: friendlyError(error) });
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-4">
      <SectionHeading
        eyebrow="Doctors"
        title="Doctors at this hospital"
        description="Add a doctor who already has a LifeLink account. The doctor ID starts with the first three letters of this hospital's name. A doctor who works at another hospital too can switch between them in the Doctor workspace."
      />

      <form className="rounded-2xl border border-border bg-card p-5" onSubmit={(event) => void submit(event)}>
        <h2 className="flex items-center gap-2 text-[14px] font-bold">
          <UserPlus className="size-4 text-primary" /> Add a doctor
        </h2>
        <div className="mt-3 grid gap-3 sm:grid-cols-2">
          <div className="space-y-1.5">
            <Label htmlFor="doctor-email">Doctor's email</Label>
            <Input
              id="doctor-email"
              type="email"
              placeholder="doctor@example.com"
              value={email}
              onChange={(event) => setEmail(event.target.value)}
            />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="doctor-donor-id">Doctor's donor ID</Label>
            <Input
              id="doctor-donor-id"
              className="uppercase"
              placeholder="LL-D-0001"
              value={donorId}
              onChange={(event) => setDonorId(event.target.value.toUpperCase())}
            />
          </div>
        </div>
        <Button
          type="submit"
          size="sm"
          className="mt-3 gap-1.5"
          disabled={busy || !email.trim() || !donorId.trim()}
        >
          {busy ? <Loader2 className="size-3.5 animate-spin" /> : <UserPlus className="size-3.5" />}
          Add doctor and create ID
        </Button>
      </form>

      <section className="rounded-2xl border border-border bg-card p-5">
        <h2 className="flex items-center gap-2 text-[14px] font-bold">
          <Stethoscope className="size-4 text-primary" /> Doctors added here
        </h2>
        <div className="mt-3 space-y-2">
          {doctors === undefined ? (
            <div className="flex items-center justify-center gap-2 py-8 text-[12px] text-muted-foreground">
              <Loader2 className="size-4 animate-spin" /> Loading doctors…
            </div>
          ) : doctors.length === 0 ? (
            <p className="rounded-xl border border-dashed border-border bg-muted/20 px-3 py-8 text-center text-[11.5px] text-muted-foreground">
              No doctor has been added yet.
            </p>
          ) : (
            doctors.map((doctor) => (
              <div
                key={doctor._id}
                className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-border bg-background p-3"
              >
                <div>
                  <p className="text-[12.5px] font-semibold">{doctor.fullName}</p>
                  <p className="text-[10.5px] text-muted-foreground">
                    {doctor.email} · donor {doctor.donorId} · added{" "}
                    {formatDateTime(doctor.createdAt)}
                  </p>
                </div>
                <Badge variant="secondary" className="font-mono">
                  {doctor.doctorId}
                </Badge>
              </div>
            ))
          )}
        </div>
      </section>
    </div>
  );
}
