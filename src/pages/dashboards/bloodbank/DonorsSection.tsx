import { api } from "@/convex/_generated/api";
import type { Id } from "@/convex/_generated/dataModel";
import { BloodGroupChip, EmptyState } from "@/components/lifelink/ui-bits";
import { Button } from "@/components/ui/button";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import { BLOOD_GROUPS } from "@/lib/blood";
import { useQuery } from "convex/react";
import { Loader2, Users } from "lucide-react";
import { useState } from "react";
import { RecordDonationDialog } from "./dialogs";

type DonationDonor = {
  _id: Id<"donorProfiles">;
  donorId: string;
  fullName: string;
  bloodGroup: string;
} | null;

export function DonorsSection({ isBloodBank }: { isBloodBank: boolean }) {
  const [donorGroup, setDonorGroup] = useState("all");
  const [donationDonor, setDonationDonor] = useState<DonationDonor>(null);

  const donors = useQuery(api.donors.directory, {
    bloodGroup:
      donorGroup === "all" ? undefined : (donorGroup as (typeof BLOOD_GROUPS)[number]),
  });

  return (
    <div className="mt-4 space-y-4">
      <div className="flex flex-col gap-3 rounded-2xl border border-border bg-card p-4 sm:flex-row sm:items-center sm:justify-between">
        <div>
          <h2 className="text-[14px] font-bold">Registered donors</h2>
          <p className="mt-0.5 text-[11.5px] text-muted-foreground">
            {isBloodBank
              ? "Only donors your blood bank has recorded a donation for. Contact details are visible only when the donor opted in."
              : "Contact details are visible only when the donor opted in. The address is never shown."}
          </p>
        </div>
        <Select value={donorGroup} onValueChange={setDonorGroup}>
          <SelectTrigger className="h-9 w-[150px] text-[11px]">
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value="all">All blood groups</SelectItem>
            {BLOOD_GROUPS.map((g) => (
              <SelectItem key={g} value={g}>
                {g}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>

      <div className="overflow-hidden rounded-2xl border border-border bg-card">
        {donors === undefined ? (
          <div className="flex items-center justify-center gap-2 py-14 text-[12px] text-muted-foreground">
            <Loader2 className="size-4 animate-spin" /> Loading donors…
          </div>
        ) : donors.length === 0 ? (
          <EmptyState
            icon={Users}
            title="No donor profiles yet"
            description={
              isBloodBank
                ? "Donors appear here once your blood bank records a donation for them."
                : "Donors appear here after registration. They control availability and contact sharing."
            }
          />
        ) : (
          <div className="overflow-x-auto">
            <Table>
              <TableHeader>
                <TableRow>
                  <TableHead>Donor</TableHead>
                  <TableHead>Group</TableHead>
                  <TableHead>City</TableHead>
                  <TableHead>Availability</TableHead>
                  <TableHead>Interval guidance</TableHead>
                  <TableHead>Contact</TableHead>
                  <TableHead className="text-right">Record</TableHead>
                </TableRow>
              </TableHeader>
              <TableBody>
                {donors.map((donor) => (
                  <TableRow key={donor._id}>
                    <TableCell>
                      <p className="text-[11.5px] font-semibold">{donor.fullName}</p>
                      <p className="text-[9.5px] text-muted-foreground">{donor.donorId}</p>
                    </TableCell>
                    <TableCell>
                      <BloodGroupChip group={donor.bloodGroup} size="sm" />
                    </TableCell>
                    <TableCell className="text-[11px]">{donor.city}</TableCell>
                    <TableCell>
                      <span
                        className={`rounded-full px-2 py-0.5 text-[9.5px] font-bold ${
                          donor.available
                            ? "bg-teal-50 text-teal-800"
                            : "bg-muted text-muted-foreground"
                        }`}
                      >
                        {donor.available ? "Available" : "Paused"}
                      </span>
                    </TableCell>
                    <TableCell>
                      <p className="text-[10.5px]">{donor.guidance.label}</p>
                      <p className="text-[9px] text-muted-foreground">
                        {donor.guidance.detail.slice(0, 52)}…
                      </p>
                    </TableCell>
                    <TableCell className="text-[10px] text-muted-foreground">
                      {donor.phone ?? "Protected"}
                    </TableCell>
                    <TableCell className="text-right">
                      <Button
                        size="sm"
                        variant="outline"
                        className="h-7 text-[10px]"
                        onClick={() => setDonationDonor(donor)}
                      >
                        Donation
                      </Button>
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          </div>
        )}
      </div>

      <RecordDonationDialog donor={donationDonor} onClose={() => setDonationDonor(null)} />
    </div>
  );
}
