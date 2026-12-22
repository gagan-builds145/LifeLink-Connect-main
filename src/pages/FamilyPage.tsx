import { SiteHeader } from "@/components/lifelink/SiteHeader";
import { FamilyBillsSection } from "@/pages/dashboards/community/FamilyBillsSection";

/** Standalone Family & bills page for any signed-in LifeLink account. */
export default function FamilyPage() {
  return (
    <div className="min-h-screen bg-background">
      <SiteHeader />
      <main className="mx-auto w-full max-w-4xl px-4 py-8 sm:px-6 lg:px-8">
        <p className="text-[10px] font-bold uppercase tracking-[0.2em] text-primary">Family</p>
        <h1 className="mt-1 font-display text-[26px] font-extrabold">Family, tree, bills & reports</h1>
        <p className="mt-1 max-w-2xl text-[12px] leading-6 text-muted-foreground">
          Connect your family by member ID or LifeLink ID and see everyone in your family tree.
          Grandparents and grandchildren link automatically through parents. Bills and reports stay
          private until you accept an info request. Pay bills by LifeLink Pay only; the hospital
          billing department records cash payments.
        </p>
        <div className="mt-5">
          <FamilyBillsSection />
        </div>
      </main>
    </div>
  );
}
