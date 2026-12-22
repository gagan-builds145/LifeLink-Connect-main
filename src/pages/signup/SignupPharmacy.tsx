import { useState, type FormEvent } from "react";
import { useMutation } from "convex/react";
import { useNavigate } from "react-router";
import { toast } from "sonner";
import { ArrowRight, Loader2, Pill, ShieldCheck } from "lucide-react";
import { api } from "@/convex/_generated/api";
import { SignupFrame } from "@/components/lifelink/SignupFrame";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { CITIES } from "@/lib/blood";

/**
 * Pharmacy sign-up. A pharmacy account has one job: open the medicine receipt
 * a hospital doctor sent, using the donor's LifeLink ID.
 */
export default function SignupPharmacy() {
  const navigate = useNavigate();
  const register = useMutation(api.pharmacy.registerPharmacy);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [form, setForm] = useState({
    name: "",
    licenceNumber: "",
    phone: "",
    city: "Pune",
    address: "",
  });

  const set = (key: keyof typeof form, value: string) =>
    setForm((current) => ({ ...current, [key]: value }));

  const onSubmit = async (event: FormEvent) => {
    event.preventDefault();
    setError(null);
    if (form.name.trim().length < 2) {
      setError("Enter the pharmacy name.");
      return;
    }
    if (form.licenceNumber.trim().length < 3) {
      setError("Enter the pharmacy licence number.");
      return;
    }
    if (!/^\+?\d{10,15}$/.test(form.phone.replace(/[\s()-]/g, ""))) {
      setError("Enter a valid phone number (10–15 digits).");
      return;
    }
    if (form.address.trim().length < 5) {
      setError("Enter the pharmacy address.");
      return;
    }
    setBusy(true);
    try {
      await register({
        name: form.name,
        licenceNumber: form.licenceNumber,
        phone: form.phone,
        city: form.city,
        address: form.address,
      });
      toast.success("Pharmacy account created", {
        description: "Open the dashboard and type a member ID to see the medicine receipt.",
      });
      navigate("/pharmacy/dashboard", { replace: true });
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not register the pharmacy.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <SignupFrame
      eyebrow="Pharmacy registration"
      title="Register your pharmacy"
      description="A pharmacy account opens the medicine receipt a hospital doctor sent for a donor. It shows the medicine list only, never the donor's other records."
      asideTitle="One lookup, the right receipt"
      asideBody="Type the donor's LifeLink ID at the counter. You see the medicines, dose, quantity, the doctor and the hospital that sent it."
      asideNote="Pharmacy accounts cannot see donor contact details, blood group or medical history."
    >
      <form className="space-y-4" onSubmit={(event) => void onSubmit(event)}>
        {error && (
          <p role="alert" className="text-[11px] leading-5 text-destructive">
            {error}
          </p>
        )}
        <div className="space-y-1.5">
          <Label htmlFor="pharmacy-name">Pharmacy name</Label>
          <Input
            id="pharmacy-name"
            value={form.name}
            onChange={(event) => set("name", event.target.value)}
            placeholder="City Care Pharmacy"
            required
          />
        </div>
        <div className="grid gap-3 sm:grid-cols-2">
          <div className="space-y-1.5">
            <Label htmlFor="pharmacy-licence">Licence number</Label>
            <Input
              id="pharmacy-licence"
              value={form.licenceNumber}
              onChange={(event) => set("licenceNumber", event.target.value)}
              required
            />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="pharmacy-phone">Phone</Label>
            <Input
              id="pharmacy-phone"
              type="tel"
              value={form.phone}
              onChange={(event) => set("phone", event.target.value)}
              placeholder="+91 98765 43210"
              required
            />
          </div>
        </div>
        <div className="grid gap-3 sm:grid-cols-2">
          <div className="space-y-1.5">
            <Label htmlFor="pharmacy-city">City</Label>
            <select
              id="pharmacy-city"
              value={form.city}
              onChange={(event) => set("city", event.target.value)}
              className="h-9 w-full rounded-md border border-border bg-background px-2 text-[12px]"
            >
              {CITIES.map((city) => (
                <option key={city} value={city}>
                  {city}
                </option>
              ))}
            </select>
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="pharmacy-address">Address</Label>
            <Input
              id="pharmacy-address"
              value={form.address}
              onChange={(event) => set("address", event.target.value)}
              required
            />
          </div>
        </div>
        <div className="rounded-xl border border-primary/20 bg-primary/[0.04] p-3 text-[10.5px] leading-5">
          <span className="flex items-center gap-1.5 font-bold">
            <ShieldCheck className="size-3.5" /> Server-verified pharmacy role
          </span>
          <p className="mt-1 text-muted-foreground">
            The medicine receipt is the only record this account can read.
          </p>
        </div>
        <Button type="submit" className="w-full gap-1.5" disabled={busy}>
          {busy ? <Loader2 className="size-4 animate-spin" /> : <Pill className="size-4" />}
          Create pharmacy account
          {!busy && <ArrowRight className="size-3.5" />}
        </Button>
      </form>
    </SignupFrame>
  );
}
