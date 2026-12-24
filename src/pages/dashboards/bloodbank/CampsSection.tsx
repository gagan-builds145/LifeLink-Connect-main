import { api } from "@/convex/_generated/api";
import type { Id } from "@/convex/_generated/dataModel";
import { DemoBadge, DemoDataBanner, EmptyState } from "@/components/lifelink/ui-bits";
import { Button } from "@/components/ui/button";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { formatDate } from "@/lib/blood";
import { friendlyError } from "@/lib/utils";
import { useMutation, useQuery } from "convex/react";
import { CalendarHeart, Loader2, Plus } from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";
import { CampDialog, CampRegistrationsDialog, EditCampLocationDialog } from "./dialogs";

export function CampsSection() {
  const camps = useQuery(api.camps.listForOrg, {});
  const updateCampStatus = useMutation(api.camps.updateCampStatus);

  const [campOpen, setCampOpen] = useState(false);
  const [campRegs, setCampRegs] = useState<{ _id: Id<"bloodCamps">; title: string } | null>(null);
  const [campLocation, setCampLocation] = useState<{
    _id: Id<"bloodCamps">;
    title: string;
    city: string;
    pincode: string | null;
    latitude: number | null;
    longitude: number | null;
  } | null>(null);

  return (
    <div className="mt-4 space-y-4">
      {(camps ?? []).some((camp) => camp.isDemo) && <DemoDataBanner />}

      <div className="flex flex-col gap-3 rounded-2xl border border-border bg-card p-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h2 className="text-[14px] font-bold">Donation camp management</h2>
          <p className="mt-0.5 text-[11.5px] text-muted-foreground">
            Publish camps, monitor registrations and record verified donations on site.
          </p>
        </div>
        <Button size="sm" className="w-fit gap-1.5" onClick={() => setCampOpen(true)}>
          <Plus className="size-3.5" /> Create camp
        </Button>
      </div>
      {camps === undefined ? (
        <div className="flex items-center justify-center gap-2 py-14 text-[12px] text-muted-foreground">
          <Loader2 className="size-4 animate-spin" /> Loading camps…
        </div>
      ) : camps.length === 0 ? (
        <EmptyState
          icon={CalendarHeart}
          title="No camps created yet"
          description="Publish a camp to open public registration and staff-side donation recording."
          action={
            <Button size="sm" onClick={() => setCampOpen(true)}>
              Create camp
            </Button>
          }
        />
      ) : (
        <div className="grid gap-3 lg:grid-cols-2">
          {camps.map((camp) => (
            <div key={camp._id} className="rounded-2xl border border-border bg-card p-4">
              <div className="flex items-start justify-between gap-2">
                <div>
                  <div className="flex flex-wrap items-center gap-1.5">
                    <h3 className="text-[13px] font-bold">{camp.title}</h3>
                    {camp.isDemo && <DemoBadge />}
                  </div>
                  <p className="mt-0.5 text-[10.5px] text-muted-foreground">
                    {camp.venue}, {camp.city}
                    {camp.pincode ? ` · PIN ${camp.pincode}` : ""}
                    {camp.latitude != null && camp.longitude != null ? " · Map location set" : ""}
                  </p>
                </div>
                <span className="rounded-full border border-border bg-muted/50 px-2 py-0.5 text-[9px] font-bold uppercase text-muted-foreground">
                  {camp.status}
                </span>
              </div>
              <div className="mt-3 grid grid-cols-3 gap-2 text-center">
                <div className="rounded-lg bg-muted/30 p-2">
                  <p className="text-[13px] font-bold">{formatDate(camp.date)}</p>
                  <p className="text-[8.5px] uppercase tracking-[0.08em] text-muted-foreground">
                    Date
                  </p>
                </div>
                <div className="rounded-lg bg-muted/30 p-2">
                  <p className="text-[13px] font-bold">
                    {camp.registered}/{camp.capacity}
                  </p>
                  <p className="text-[8.5px] uppercase tracking-[0.08em] text-muted-foreground">
                    Registered
                  </p>
                </div>
                <div className="rounded-lg bg-muted/30 p-2">
                  <p className="text-[13px] font-bold">
                    {camp.startTime}–{camp.endTime}
                  </p>
                  <p className="text-[8.5px] uppercase tracking-[0.08em] text-muted-foreground">
                    Time
                  </p>
                </div>
              </div>
              <div className="mt-3 flex flex-wrap items-center gap-1.5 border-t border-border pt-3">
                <Button
                  size="sm"
                  variant="outline"
                  className="h-8 text-[10.5px]"
                  onClick={() => setCampRegs({ _id: camp._id, title: camp.title })}
                >
                  Registrations
                </Button>
                <Button
                  size="sm"
                  variant="outline"
                  className="h-8 text-[10.5px]"
                  onClick={() =>
                    setCampLocation({
                      _id: camp._id,
                      title: camp.title,
                      city: camp.city,
                      pincode: camp.pincode ?? null,
                      latitude: camp.latitude ?? null,
                      longitude: camp.longitude ?? null,
                    })
                  }
                >
                  Edit location
                </Button>
                <Select
                  value={camp.status}
                  onValueChange={async (v) => {
                    try {
                      await updateCampStatus({
                        campId: camp._id,
                        status: v as "upcoming" | "ongoing" | "completed" | "cancelled",
                      });
                      toast.success("Camp status updated");
                    } catch (err) {
                      toast.error("Could not update camp", { description: friendlyError(err) });
                    }
                  }}
                >
                  <SelectTrigger className="h-8 w-[130px] text-[10.5px]">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="upcoming">Upcoming</SelectItem>
                    <SelectItem value="ongoing">Ongoing</SelectItem>
                    <SelectItem value="completed">Completed</SelectItem>
                    <SelectItem value="cancelled">Cancelled</SelectItem>
                  </SelectContent>
                </Select>
              </div>
            </div>
          ))}
        </div>
      )}

      <CampDialog open={campOpen} onOpenChange={setCampOpen} />
      {campLocation && (
        <EditCampLocationDialog
          key={campLocation._id}
          camp={campLocation}
          onClose={() => setCampLocation(null)}
        />
      )}
      <CampRegistrationsDialog camp={campRegs} onClose={() => setCampRegs(null)} />
    </div>
  );
}
