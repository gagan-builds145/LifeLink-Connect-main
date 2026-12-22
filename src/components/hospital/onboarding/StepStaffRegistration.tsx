import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  createStaffDraft,
  formatMoney,
  getStaffCategory,
  missingStaffFields,
  salarySummary,
  STAFF_CATEGORIES,
  type StaffCategoryKey,
  type StaffDraft,
} from "@/lib/hospitalOnboarding";
import { cn } from "@/lib/utils";
import {
  AlertTriangle,
  BadgeCheck,
  Briefcase,
  CheckCircle2,
  Link2,
  Pencil,
  Plus,
  Search,
  Stethoscope,
  Trash2,
  UserRound,
} from "lucide-react";
import { useMemo, useState } from "react";
import { PreviewNotice, SectionHeading } from "./OnboardingShell";
import { StaffFormDialog } from "./StaffFormDialog";

type DialogState = {
  initial: StaffDraft;
  editing: boolean;
};

function initials(name: string) {
  return name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase() ?? "")
    .join("") || "?";
}

function StaffCard({
  member,
  onEdit,
  onRemove,
}: {
  member: StaffDraft;
  onEdit: () => void;
  onRemove: () => void;
}) {
  const meta = getStaffCategory(member.category);
  const missing = missingStaffFields(member);
  const summary = salarySummary(member.salary);
  const registrationLabel =
    member.category === "doctor" ? "MCR" : member.category === "nurse" ? "KSNC" : null;

  return (
    <article className="group flex flex-col rounded-2xl border border-border bg-white p-4 transition-shadow hover:shadow-[0_18px_40px_-30px_rgba(11,31,58,0.55)]">
      <div className="flex items-start gap-3">
        <span className="flex size-10 shrink-0 items-center justify-center rounded-full bg-gradient-to-br from-sky-100 to-teal-100 font-display text-[12px] font-extrabold text-sky-800">
          {initials(member.fullName) === "?" ? <UserRound className="size-4" /> : initials(member.fullName)}
        </span>
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-1.5">
            <span className={cn("rounded-full border px-1.5 py-0.5 text-[8.5px] font-bold uppercase tracking-[0.06em]", meta.accent)}>
              {meta.singular}
            </span>
            <Badge
              variant="outline"
              className={cn(
                "gap-1 text-[8.5px] font-bold",
                missing.length === 0
                  ? "border-teal-200 bg-teal-50 text-teal-700"
                  : "border-amber-200 bg-amber-50 text-amber-700",
              )}
            >
              {missing.length === 0 ? <CheckCircle2 className="size-2.5" /> : <AlertTriangle className="size-2.5" />}
              {missing.length === 0 ? "Complete" : "Missing info"}
            </Badge>
          </div>
          <h3 className="mt-1 truncate text-[13px] font-bold text-[#0b1f3a]">
            {member.fullName.trim() || "Unnamed staff member"}
          </h3>
          <p className="truncate text-[10.5px] text-muted-foreground">
            {[member.designation, member.department].filter(Boolean).join(" · ") || "Designation not added"}
          </p>
        </div>
      </div>

      <dl className="mt-3 grid grid-cols-2 gap-x-3 gap-y-2 border-t border-border/70 pt-3 text-[10px]">
        {member.category === "doctor" ? (
          <div className="col-span-2">
            <dt className="text-muted-foreground">Specialization</dt>
            <dd className="truncate font-semibold text-foreground">{member.specialization || "Not added"}</dd>
          </div>
        ) : null}
        {registrationLabel ? (
          <div className="col-span-2">
            <dt className="text-muted-foreground">{registrationLabel} registration</dt>
            <dd className="flex items-center gap-1 truncate font-mono font-semibold text-foreground">
              <BadgeCheck className="size-3 shrink-0 text-teal-600" />
              {member.credentialNumber || "Not added"}
            </dd>
          </div>
        ) : null}
        {member.category === "doctor" || member.category === "nurse" ? (
          <div>
            <dt className="text-muted-foreground">Experience</dt>
            <dd className="font-semibold text-foreground">
              {member.experienceYears ? `${member.experienceYears} years` : "Not added"}
            </dd>
          </div>
        ) : null}
        <div>
          <dt className="text-muted-foreground">Net salary</dt>
          <dd className="font-semibold tabular-nums text-foreground">{formatMoney(summary.net)}</dd>
        </div>
        <div className="col-span-2">
          <dt className="text-muted-foreground">LifeLink Member ID</dt>
          <dd className="flex flex-wrap items-center gap-1.5">
            <span className="inline-flex items-center gap-1 font-mono text-[10px] font-semibold text-sky-800">
              <Link2 className="size-3" />
              {member.donorId || "Not entered"}
            </span>
            <span className="rounded-full bg-amber-50 px-1.5 py-0.5 text-[8.5px] font-bold text-amber-700">
              Linked on finish
            </span>
          </dd>
        </div>
      </dl>

      {missing.length > 0 ? (
        <p className="mt-2.5 rounded-lg bg-amber-50 px-2 py-1.5 text-[9.5px] leading-4 text-amber-800">
          Missing: {missing.join(", ")}
        </p>
      ) : null}

      <div className="mt-3 flex items-center gap-1.5 border-t border-border/70 pt-2.5">
        <Button type="button" variant="ghost" size="sm" className="h-7 gap-1 px-2 text-[10px]" onClick={onEdit}>
          <Pencil className="size-3" />
          Edit
        </Button>
        <Button
          type="button"
          variant="ghost"
          size="sm"
          className="h-7 gap-1 px-2 text-[10px] text-muted-foreground hover:text-destructive"
          onClick={onRemove}
        >
          <Trash2 className="size-3" />
          Remove
        </Button>
        <span className="ml-auto text-[9px] font-medium text-muted-foreground">
          {member.employmentType || "Employment type missing"}
        </span>
      </div>
    </article>
  );
}

export function StepStaffRegistration({
  staff,
  onChange,
}: {
  staff: StaffDraft[];
  onChange: (next: StaffDraft[]) => void;
}) {
  const [activeCategory, setActiveCategory] = useState<StaffCategoryKey>("doctor");
  const [search, setSearch] = useState("");
  const [dialog, setDialog] = useState<DialogState | null>(null);

  const counts = useMemo(() => {
    const next: Record<StaffCategoryKey, number> = {
      doctor: 0,
      nurse: 0,
      ward_boy: 0,
      receptionist: 0,
      other: 0,
    };
    for (const member of staff) next[member.category] += 1;
    return next;
  }, [staff]);

  const query = search.trim().toLowerCase();
  const visible = staff.filter((member) => {
    if (query) {
      return [member.fullName, member.department, member.designation, member.donorId, member.email]
        .join(" ")
        .toLowerCase()
        .includes(query);
    }
    return member.category === activeCategory;
  });

  const meta = getStaffCategory(activeCategory);
  const incomplete = visible.filter((member) => missingStaffFields(member).length > 0).length;

  const upsert = (member: StaffDraft) => {
    const exists = staff.some((item) => item.id === member.id);
    onChange(exists ? staff.map((item) => (item.id === member.id ? member : item)) : [...staff, member]);
    setDialog(null);
  };

  const openAdd = () => setDialog({ initial: createStaffDraft(activeCategory), editing: false });

  return (
    <div className="space-y-5">
      <SectionHeading
        eyebrow="Stage 2 · People and payroll"
        title="Add your hospital staff"
        description="Add doctors, nurses, ward boys, administration and other staff. Salary, PF and DF details are entered inside each form."
        aside={
          <Button
            type="button"
            onClick={openAdd}
            className="h-10 gap-1.5 bg-sky-700 text-[11.5px] font-bold hover:bg-sky-600"
          >
            <Plus className="size-4" />
            Add {meta.singular.toLowerCase()}
          </Button>
        }
      />

      <PreviewNotice>
        Staff records are saved when you complete registration. Each Member ID must belong to an
        existing LifeLink donor account. Salary amounts entered here stay on this page only; use
        the hospital admin payroll tab after sign-up to set salary rules.
      </PreviewNotice>

      <div className="rounded-2xl border border-border bg-white">
        <div className="flex flex-col gap-2 border-b border-border p-3 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex flex-wrap gap-1.5" role="tablist" aria-label="Staff categories">
            {STAFF_CATEGORIES.map((category) => {
              const active = category.key === activeCategory;
              return (
                <button
                  key={category.key}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  onClick={() => { setActiveCategory(category.key); setSearch(""); }}
                  className={cn(
                    "inline-flex items-center gap-1.5 rounded-lg border px-2.5 py-1.5 text-[10.5px] font-semibold transition-colors",
                    active
                      ? "border-sky-600 bg-sky-600 text-white"
                      : "border-border bg-white text-muted-foreground hover:border-sky-300 hover:text-foreground",
                  )}
                >
                  {category.label}
                  <span
                    className={cn(
                      "rounded-full px-1.5 py-0.5 text-[9px] font-bold tabular-nums",
                      active ? "bg-white/20 text-white" : "bg-muted text-muted-foreground",
                    )}
                  >
                    {counts[category.key]}
                  </span>
                </button>
              );
            })}
          </div>
          <div className="relative sm:w-56">
            <Search className="pointer-events-none absolute left-2.5 top-1/2 size-3.5 -translate-y-1/2 text-muted-foreground" />
            <Input
              value={search}
              onChange={(event) => setSearch(event.target.value)}
              placeholder="Search all staff"
              className="h-8 pl-8 text-[11px]"
              aria-label="Search staff entries"
            />
          </div>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 px-3 pt-3">
          <div>
            <p className="flex items-center gap-1.5 text-[11.5px] font-bold text-[#0b1f3a]">
              {query ? `Search results · ${visible.length}` : `${meta.label} · ${counts[activeCategory]}`}
            </p>
            <p className="text-[10px] text-muted-foreground">
              {query
                ? "Showing matches from every staff category."
                : meta.description}
            </p>
          </div>
          {incomplete > 0 ? (
            <span className="flex items-center gap-1 rounded-full bg-amber-50 px-2 py-1 text-[9.5px] font-bold text-amber-700">
              <AlertTriangle className="size-3" />
              {incomplete} record{incomplete === 1 ? "" : "s"} missing information
            </span>
          ) : null}
        </div>

        <div className="p-3">
          {visible.length === 0 ? (
            <div className="rounded-xl border border-dashed border-border bg-muted/20 px-4 py-10 text-center">
              <span className="mx-auto flex size-10 items-center justify-center rounded-full bg-white text-sky-700">
                {activeCategory === "doctor" ? <Stethoscope className="size-5" /> : <Briefcase className="size-5" />}
              </span>
              <p className="mt-2 text-[12px] font-bold text-[#0b1f3a]">
                {query ? "No staff match this search" : `No ${meta.label.toLowerCase()} added yet`}
              </p>
              <p className="mx-auto mt-1 max-w-sm text-[10.5px] leading-5 text-muted-foreground">
                {query
                  ? "Try a name, department, designation or LifeLink Member ID."
                  : "Add a staff member to build this category. You can edit or remove the record before you continue."}
              </p>
              {!query ? (
                <Button type="button" size="sm" variant="outline" className="mt-3 h-8 gap-1 text-[10.5px]" onClick={openAdd}>
                  <Plus className="size-3" />
                  Add {meta.singular.toLowerCase()}
                </Button>
              ) : null}
            </div>
          ) : (
            <div className="grid gap-2.5 md:grid-cols-2 xl:grid-cols-3">
              {visible.map((member) => (
                <StaffCard
                  key={member.id}
                  member={member}
                  onEdit={() => setDialog({ initial: member, editing: true })}
                  onRemove={() => onChange(staff.filter((item) => item.id !== member.id))}
                />
              ))}
            </div>
          )}
        </div>
      </div>

      {dialog ? (
        <StaffFormDialog
          key={`${dialog.initial.id}-${dialog.editing ? "edit" : "new"}`}
          initial={dialog.initial}
          isEditing={dialog.editing}
          onClose={() => setDialog(null)}
          onSave={(member) => upsert(member)}
        />
      ) : null}
    </div>
  );
}
