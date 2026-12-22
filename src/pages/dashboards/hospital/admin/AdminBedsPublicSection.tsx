import { api } from "@/convex/_generated/api";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { BED_FIELDS, type BedKey } from "@/lib/hospitalBeds";
import { friendlyError } from "@/lib/utils";
import type { FunctionReturnType } from "convex/server";
import { useMutation, useQuery } from "convex/react";
import { Eye, EyeOff, Loader2, Save } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";
import { AdminCard, StatTile } from "./shared";

type BedDraft = Record<BedKey, { total: string; occupied: string }>;

function buildDraft(
  beds?: Partial<Record<BedKey, number>> | null,
  occupied?: Partial<Record<BedKey, number>> | null,
): BedDraft {
  const draft = {} as BedDraft;
  for (const field of BED_FIELDS) {
    const total = beds?.[field.key];
    const used = occupied?.[field.key];
    draft[field.key] = {
      total: typeof total === "number" ? String(total) : "",
      occupied: typeof used === "number" ? String(used) : "",
    };
  }
  return draft;
}

type PublicSettings = NonNullable<
  FunctionReturnType<typeof api.hospitalAdmin.getPublicSettings>
>;

function PublicSettingsForm({ settings }: { settings: PublicSettings }) {
  const saveSettings = useMutation(api.hospitalAdmin.savePublicSettings);
  const setDoctorVisibility = useMutation(api.hospitalAdmin.setDoctorVisibility);
  const [listed, setListed] = useState(settings.listed);
  const [showBeds, setShowBeds] = useState(settings.showBeds);
  const [showDoctors, setShowDoctors] = useState(settings.showDoctors);
  const [showPhone, setShowPhone] = useState(settings.showPhone);
  const [showAddress, setShowAddress] = useState(settings.showAddress);
  const [description, setDescription] = useState(settings.description);
  const [departments, setDepartments] = useState(settings.departments.join(", "));
  const [busy, setBusy] = useState(false);
  const [busyDoctor, setBusyDoctor] = useState<string | null>(null);

  const save = async (event: React.FormEvent) => {
    event.preventDefault();
    setBusy(true);
    try {
      await saveSettings({
        listed,
        showBeds,
        showDoctors,
        showPhone,
        showAddress,
        description: description.trim(),
        departments: departments
          .split(",")
          .map((value) => value.trim())
          .filter(Boolean),
      });
      toast.success("Donor search display saved");
    } catch (error) {
      toast.error("Could not save", { description: friendlyError(error) });
    } finally {
      setBusy(false);
    }
  };

  const toggleDoctor = async (doctorProfileId: string, visible: boolean, name: string) => {
    setBusyDoctor(doctorProfileId);
    try {
      await setDoctorVisibility({
        doctorProfileId: doctorProfileId as Parameters<typeof setDoctorVisibility>[0]["doctorProfileId"],
        visible,
      });
      toast.success(`${name} is now ${visible ? "shown" : "hidden"} to donors`);
    } catch (error) {
      toast.error("Could not change visibility", { description: friendlyError(error) });
    } finally {
      setBusyDoctor(null);
    }
  };

  const toggles: Array<{
    label: string;
    hint: string;
    value: boolean;
    set: (value: boolean) => void;
  }> = [
    {
      label: "List this hospital in donor search",
      hint: "Turn off to hide the hospital from search, care finder and appointment booking.",
      value: listed,
      set: setListed,
    },
    {
      label: "Show beds to donors",
      hint: "Total beds for each category are shown.",
      value: showBeds,
      set: setShowBeds,
    },
    {
      label: "Show doctor names to donors",
      hint: "Doctor count is still shown. Names and types are hidden when this is off.",
      value: showDoctors,
      set: setShowDoctors,
    },
    {
      label: "Show phone number to donors",
      hint: "",
      value: showPhone,
      set: setShowPhone,
    },
    {
      label: "Show address to donors",
      hint: "",
      value: showAddress,
      set: setShowAddress,
    },
  ];

  return (
    <form className="space-y-3" onSubmit={(event) => void save(event)}>
      <div className="space-y-2">
        {toggles.map((toggle) => (
          <label
            key={toggle.label}
            className="flex items-start gap-2 rounded-lg border border-border bg-background px-2.5 py-2 text-[11.5px]"
          >
            <input
              type="checkbox"
              className="mt-0.5"
              checked={toggle.value}
              onChange={(event) => toggle.set(event.target.checked)}
            />
            <span>
              <span className="font-medium">{toggle.label}</span>
              {toggle.hint && (
                <span className="block text-[10.5px] text-muted-foreground">{toggle.hint}</span>
              )}
            </span>
          </label>
        ))}
      </div>
      <div className="space-y-1.5">
        <Label htmlFor="public-description">Short description for donors</Label>
        <Textarea
          id="public-description"
          rows={2}
          maxLength={400}
          placeholder="Multi-speciality hospital with 24x7 emergency care…"
          value={description}
          onChange={(event) => setDescription(event.target.value)}
        />
      </div>
      <div className="space-y-1.5">
        <Label htmlFor="public-departments">Departments / conditions treated</Label>
        <Input
          id="public-departments"
          placeholder="Cardiology, Orthopaedics, Paediatrics"
          value={departments}
          onChange={(event) => setDepartments(event.target.value)}
        />
        <p className="text-[10px] text-muted-foreground">
          Separate with commas. Used by the donor care finder.
        </p>
      </div>
      <Button type="submit" size="sm" className="h-9 gap-1.5" disabled={busy}>
        {busy ? <Loader2 className="size-3.5 animate-spin" /> : <Save className="size-3.5" />}
        Save donor view
      </Button>

      <div className="border-t border-border pt-3">
        <p className="text-[12px] font-semibold">Doctors shown to donors</p>
        <div className="mt-1.5 space-y-1.5">
          {settings.doctors.length === 0 ? (
            <p className="text-[11px] text-muted-foreground">No doctors added yet.</p>
          ) : (
            settings.doctors.map((doctor) => (
              <div
                key={doctor.doctorProfileId}
                className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-border bg-background px-2.5 py-1.5 text-[11px]"
              >
                <span>
                  <span className="font-semibold">{doctor.fullName}</span>{" "}
                  <span className="font-mono text-muted-foreground">{doctor.doctorId}</span>
                </span>
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  className="h-8 gap-1.5 text-[10.5px]"
                  disabled={busyDoctor === doctor.doctorProfileId}
                  onClick={() =>
                    void toggleDoctor(
                      doctor.doctorProfileId,
                      !doctor.publicVisible,
                      doctor.fullName,
                    )
                  }
                >
                  {busyDoctor === doctor.doctorProfileId ? (
                    <Loader2 className="size-3 animate-spin" />
                  ) : doctor.publicVisible ? (
                    <Eye className="size-3" />
                  ) : (
                    <EyeOff className="size-3" />
                  )}
                  {doctor.publicVisible ? "Shown to donors" : "Hidden from donors"}
                </Button>
              </div>
            ))
          )}
        </div>
      </div>
    </form>
  );
}

export function AdminBedsPublicSection() {
  const me = useQuery(api.profiles.me);
  const org = me?.organization;
  const settings = useQuery(api.hospitalAdmin.getPublicSettings);
  const updateBeds = useMutation(api.hospitalBeds.updateHospitalBeds);
  const [draft, setDraft] = useState<BedDraft | null>(null);
  const [busy, setBusy] = useState(false);

  const stored = buildDraft(org?.beds, org?.bedsOccupied);
  const values = draft ?? stored;

  const setValue = (key: BedKey, field: "total" | "occupied", raw: string) => {
    const digits = raw.replace(/[^\d]/g, "");
    setDraft((current) => ({
      ...(current ?? stored),
      [key]: { ...(current ?? stored)[key], [field]: digits },
    }));
  };

  const totals = BED_FIELDS.reduce(
    (sum, field) => sum + (Number(values[field.key].total) || 0),
    0,
  );
  const occupied = BED_FIELDS.reduce(
    (sum, field) => sum + (Number(values[field.key].occupied) || 0),
    0,
  );

  const save = async (event: React.FormEvent) => {
    event.preventDefault();
    setBusy(true);
    try {
      const beds: Partial<Record<BedKey, number>> = {};
      const occupiedMap: Partial<Record<BedKey, number>> = {};
      for (const field of BED_FIELDS) {
        const totalRaw = values[field.key].total.trim();
        const usedRaw = values[field.key].occupied.trim();
        if (totalRaw !== "") beds[field.key] = Number(totalRaw);
        if (usedRaw !== "") occupiedMap[field.key] = Number(usedRaw);
      }
      await updateBeds({ beds, occupied: occupiedMap });
      setDraft(null);
      toast.success("Beds updated");
    } catch (error) {
      toast.error("Could not save beds", { description: friendlyError(error) });
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-4">
      <AdminCard
        title="Beds in this hospital"
        description="Enter total beds and how many are occupied for each category. Donors see only the total bed counts (when enabled), never the occupied count."
      >
        <form onSubmit={(event) => void save(event)}>
          <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-3">
            <StatTile label="Total beds" value={totals} />
            <StatTile label="Occupied" value={occupied} />
            <StatTile label="Remaining" value={Math.max(0, totals - occupied)} />
          </div>
          <div className="mt-3 hidden overflow-x-auto sm:block">
            <table className="w-full min-w-[460px] text-left text-[11.5px]">
              <thead>
                <tr className="border-b border-border text-[10px] uppercase tracking-[0.06em] text-muted-foreground">
                  <th className="py-1.5 pr-2 font-semibold">Bed type</th>
                  <th className="py-1.5 pr-2 font-semibold">Total beds</th>
                  <th className="py-1.5 pr-2 font-semibold">Occupied</th>
                  <th className="py-1.5 text-right font-semibold">Remaining</th>
                </tr>
              </thead>
              <tbody>
                {BED_FIELDS.map((field) => {
                  const total = Number(values[field.key].total) || 0;
                  const used = Number(values[field.key].occupied) || 0;
                  return (
                    <tr key={field.key} className="border-b border-border/60 last:border-0">
                      <td className="py-1.5 pr-2 font-medium">{field.label}</td>
                      <td className="py-1.5 pr-2">
                        <Input
                          type="number"
                          min={0}
                          max={100000}
                          className="h-8 w-[96px] text-[11.5px]"
                          placeholder="0"
                          aria-label={`${field.label} total beds`}
                          value={values[field.key].total}
                          onChange={(event) => setValue(field.key, "total", event.target.value)}
                        />
                      </td>
                      <td className="py-1.5 pr-2">
                        <Input
                          type="number"
                          min={0}
                          max={100000}
                          className="h-8 w-[96px] text-[11.5px]"
                          placeholder="0"
                          aria-label={`${field.label} occupied beds`}
                          value={values[field.key].occupied}
                          onChange={(event) => setValue(field.key, "occupied", event.target.value)}
                        />
                      </td>
                      <td className="py-1.5 text-right font-semibold tabular-nums">
                        {Math.max(0, total - used)}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
          <div className="mt-3 space-y-2 sm:hidden">
            {BED_FIELDS.map((field) => {
              const total = Number(values[field.key].total) || 0;
              const used = Number(values[field.key].occupied) || 0;
              return (
                <div key={field.key} className="rounded-xl border border-border bg-background p-2.5">
                  <div className="flex items-center justify-between gap-2">
                    <p className="text-[11.5px] font-semibold">{field.label}</p>
                    <p className="text-[11px] text-muted-foreground">
                      {Math.max(0, total - used)} left
                    </p>
                  </div>
                  <div className="mt-2 grid grid-cols-2 gap-2">
                    <div className="space-y-1">
                      <Label className="text-[10px]">Total beds</Label>
                      <Input
                        type="number"
                        min={0}
                        max={100000}
                        className="h-8 w-full text-[11.5px]"
                        placeholder="0"
                        aria-label={`${field.label} total beds mobile`}
                        value={values[field.key].total}
                        onChange={(event) => setValue(field.key, "total", event.target.value)}
                      />
                    </div>
                    <div className="space-y-1">
                      <Label className="text-[10px]">Occupied</Label>
                      <Input
                        type="number"
                        min={0}
                        max={100000}
                        className="h-8 w-full text-[11.5px]"
                        placeholder="0"
                        aria-label={`${field.label} occupied beds mobile`}
                        value={values[field.key].occupied}
                        onChange={(event) => setValue(field.key, "occupied", event.target.value)}
                      />
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
          <Button type="submit" size="sm" className="mt-3 h-9 gap-1.5" disabled={busy}>
            {busy ? <Loader2 className="size-3.5 animate-spin" /> : <Save className="size-3.5" />}
            Save beds
          </Button>
        </form>
      </AdminCard>

      <AdminCard
        title="How donors see this hospital"
        description="These controls change only this hospital. Other hospitals keep their own settings."
      >
        {settings === undefined ? (
          <div className="flex items-center gap-2 text-[11.5px] text-muted-foreground">
            <Loader2 className="size-3.5 animate-spin" /> Loading donor view settings…
          </div>
        ) : (
          <PublicSettingsForm settings={settings} />
        )}
      </AdminCard>

      {(org?.bedTypes?.length || org?.oxygen) && (
        <AdminCard
          title="Bed types and oxygen supply from registration"
          description="These details were filled in the hospital sign-up wizard. Standard bed counts above stay in sync with matching bed types."
        >
          {org?.bedTypes?.length ? (
            <div className="overflow-x-auto">
              <table className="w-full min-w-[360px] text-left text-[11.5px]">
                <thead>
                  <tr className="border-b border-border text-[10px] uppercase tracking-[0.06em] text-muted-foreground">
                    <th className="py-1.5 pr-2 font-semibold">Bed type</th>
                    <th className="py-1.5 pr-2 font-semibold">Number of beds</th>
                    <th className="py-1.5 text-right font-semibold">Cost per day</th>
                  </tr>
                </thead>
                <tbody>
                  {org.bedTypes.map((row, index) => (
                    <tr key={`${row.name}-${index}`} className="border-b border-border/60 last:border-0">
                      <td className="py-1.5 pr-2 font-medium">{row.name}</td>
                      <td className="py-1.5 pr-2 tabular-nums">{row.count}</td>
                      <td className="py-1.5 text-right tabular-nums">
                        ₹{row.costPerDay.toLocaleString("en-IN")}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          ) : (
            <p className="text-[11px] text-muted-foreground">No bed types recorded.</p>
          )}
          {org?.oxygen && (
            <div className="mt-3 border-t border-border pt-3 text-[11.5px] leading-5">
              <p className="font-semibold">
                Oxygen supply: {org.oxygen.available ? "Available" : "Not available"}
              </p>
              <p className="text-muted-foreground">
                {[
                  org.oxygen.cylinders != null ? `${org.oxygen.cylinders} cylinders` : null,
                  org.oxygen.concentrators != null
                    ? `${org.oxygen.concentrators} concentrators`
                    : null,
                ]
                  .filter(Boolean)
                  .join(" · ") || "No cylinder or concentrator count recorded."}
              </p>
              {org.oxygen.notes && (
                <p className="mt-1 text-muted-foreground">{org.oxygen.notes}</p>
              )}
            </div>
          )}
        </AdminCard>
      )}
    </div>
  );
}
