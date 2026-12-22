import {
  Activity,
  CalendarHeart,
  CheckCircle2,
  Droplets,
  HeartHandshake,
  MapPin,
  PackageCheck,
  Settings2,
  ShieldCheck,
  Sparkles,
  Truck,
  UserRound,
  type LucideIcon,
} from "lucide-react";

/** Icon, tone and label for each community activity kind. */
const ACTIVITY_META: Record<string, { icon: LucideIcon; tone: string; label: string }> = {
  donation: { icon: Droplets, tone: "bg-rose-50 text-rose-700", label: "Donation" },
  invitation: { icon: HeartHandshake, tone: "bg-amber-50 text-amber-700", label: "Invitation" },
  offer: { icon: Sparkles, tone: "bg-teal-50 text-teal-700", label: "Offer" },
  request: { icon: Activity, tone: "bg-sky-50 text-sky-700", label: "Request" },
  allocation: { icon: PackageCheck, tone: "bg-indigo-50 text-indigo-700", label: "Allocation" },
  transfer: { icon: Truck, tone: "bg-cyan-50 text-cyan-700", label: "Transfer" },
  receipt: { icon: CheckCircle2, tone: "bg-emerald-50 text-emerald-700", label: "Receipt" },
  availability: { icon: Settings2, tone: "bg-slate-100 text-slate-700", label: "Availability" },
  consent: { icon: ShieldCheck, tone: "bg-slate-100 text-slate-700", label: "Consent" },
  donor_profile: { icon: UserRound, tone: "bg-slate-100 text-slate-700", label: "Member profile" },
  requestor_profile: {
    icon: UserRound,
    tone: "bg-slate-100 text-slate-700",
    label: "Requestor profile",
  },
  camp: { icon: CalendarHeart, tone: "bg-amber-50 text-amber-700", label: "Camp" },
  location: { icon: MapPin, tone: "bg-slate-100 text-slate-700", label: "Location" },
};

export function activityMeta(kind: string) {
  return (
    ACTIVITY_META[kind] ?? {
      icon: Activity,
      tone: "bg-muted text-muted-foreground",
      label: kind.replace(/_/g, " "),
    }
  );
}
