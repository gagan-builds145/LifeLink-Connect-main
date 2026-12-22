import { Button } from "@/components/ui/button";
import { ArrowLeft } from "lucide-react";
import { Link } from "react-router";

export default function MemberAboutLifeLinkPage() {
  return (
    <main className="min-h-screen bg-[linear-gradient(180deg,#ffffff_0%,#f3f9fd_45%,#eaf5f9_100%)]">
      <div className="mx-auto w-full max-w-2xl px-4 pb-14 pt-6 sm:px-6 sm:pt-8">
        <div className="flex items-center justify-between gap-3">
          <h1 className="font-display text-2xl font-extrabold tracking-tight sm:text-3xl">
            About LifeLink
          </h1>
          <Button asChild variant="ghost" size="sm" className="h-9 gap-1.5 text-muted-foreground">
            <Link to="/settings">
              <ArrowLeft className="size-3.5" /> Back to settings
            </Link>
          </Button>
        </div>

        <section className="mt-5 rounded-3xl border border-sky-100 bg-card p-5 shadow-[0_1px_3px_rgba(15,23,42,0.05)] sm:p-6">
          <div className="space-y-3 text-[12px] leading-6 text-muted-foreground">
            <p className="font-semibold text-foreground">LifeLink</p>
            <p>
              LifeLink connects Members with verified hospitals, blood donation services,
              ambulance providers, pharmacies and diagnostic services through one permanent
              Member ID.
            </p>
            <p>
              Member IDs use the format STATE-DISTRICT-XXXXX and never include your PIN code.
              Clinical eligibility and treatment decisions always stay with qualified staff.
            </p>
          </div>
        </section>
      </div>
    </main>
  );
}
