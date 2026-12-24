import { api } from "@/convex/_generated/api";
import type { Id } from "@/convex/_generated/dataModel";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { formatDateTime } from "@/lib/blood";
import { friendlyError } from "@/lib/utils";
import type { FunctionReturnType } from "convex/server";
import { useMutation, useQuery } from "convex/react";
import { FileText, FolderOpen, Loader2, Upload } from "lucide-react";
import { useRef, useState } from "react";
import { toast } from "sonner";
import { AdminCard } from "./shared";
import { selectClass } from "./sharedUtils";

type AdmissionRow = NonNullable<
  FunctionReturnType<typeof api.hospitalOps.listAdmissions>
>[number];

function PatientDetail({ admission }: { admission: AdmissionRow }) {
  const documents = useQuery(api.hospitalOps.listPatientDocuments, {
    donorId: admission.donorId,
  });
  const uploadDocument = useMutation(api.hospitalOps.uploadPatientDocument);
  const generateUploadUrl = useMutation(api.documents.generateUploadUrl);
  const inputRef = useRef<HTMLInputElement>(null);
  const [kind, setKind] = useState<"general" | "medical">("general");
  const [uploading, setUploading] = useState(false);

  const upload = async (file: File) => {
    if (!["application/pdf", "image/jpeg", "image/png"].includes(file.type)) {
      toast.error("Upload a PDF, JPEG or PNG file.");
      return;
    }
    if (file.size > 5 * 1024 * 1024) {
      toast.error("The file must be under 5 MB.");
      return;
    }
    setUploading(true);
    try {
      const uploadUrl = await generateUploadUrl({});
      const response = await fetch(uploadUrl, {
        method: "POST",
        headers: { "Content-Type": file.type },
        body: file,
      });
      if (!response.ok) throw new Error("Upload failed.");
      const result = (await response.json()) as { storageId: Id<"_storage"> };
      await uploadDocument({
        donorId: admission.donorId,
        admissionId: admission._id,
        storageId: result.storageId,
        fileName: file.name,
        contentType: file.type,
        kind,
      });
      toast.success("Document uploaded");
    } catch (error) {
      toast.error("Could not upload the document", { description: friendlyError(error) });
    } finally {
      setUploading(false);
      if (inputRef.current) inputRef.current.value = "";
    }
  };

  return (
    <div className="mt-2 rounded-xl border border-border bg-card p-3 text-[11.5px]">
      <div className="grid gap-3 lg:grid-cols-2">
        <div className="space-y-1.5 rounded-lg bg-background p-2.5">
          <p className="text-[10px] font-bold uppercase tracking-[0.08em] text-muted-foreground">
            Patient details
          </p>
          {[
            ["Name", admission.patientName],
            ["Member ID", admission.donorId],
            ["Blood group", admission.bloodGroup],
            ["Gender / DOB", `${admission.gender ?? "—"} / ${admission.dateOfBirth}`],
            ["Phone", admission.phone],
            ["Email", admission.email ?? "—"],
            ["Address", `${admission.address}, ${admission.city}`],
            ["Room", `${admission.roomNumber}${admission.ward ? ` · ${admission.ward}` : ""}`],
            ["Disease", admission.disease],
            ["Doctor", admission.doctorName ?? "Not assigned"],
            [
              "Insurance",
              admission.hasInsurance
                ? admission.insurerName
                  ? `Yes · ${admission.insurerName}`
                  : "Yes"
                : "No",
            ],
            ["Admitted", formatDateTime(admission.admittedAt)],
            [
              "Status",
              admission.status === "discharged"
                ? `Discharged (${admission.outcome ?? "—"})${admission.dischargedAt ? ` · ${formatDateTime(admission.dischargedAt)}` : ""}`
                : "Admitted",
            ],
            ...(admission.notes ? ([["Notes", admission.notes]] as [string, string][]) : []),
          ].map(([label, value]) => (
            <div key={label} className="flex justify-between gap-3 border-b border-border/60 pb-1 last:border-0">
              <span className="text-muted-foreground">{label}</span>
              <span className="max-w-[62%] text-right font-medium">{value}</span>
            </div>
          ))}
        </div>

        <div className="rounded-lg bg-background p-2.5">
          <p className="text-[10px] font-bold uppercase tracking-[0.08em] text-muted-foreground">
            Documents uploaded by this hospital only
          </p>
          <p className="mt-0.5 text-[10.5px] text-muted-foreground">
            The donor&apos;s medical history from other hospitals is never shown here.
          </p>
          <div className="mt-2 space-y-1.5">
            {documents === undefined ? (
              <div className="flex items-center gap-1.5 text-[11px] text-muted-foreground">
                <Loader2 className="size-3 animate-spin" /> Loading documents…
              </div>
            ) : documents.length === 0 ? (
              <p className="text-[11px] text-muted-foreground">
                No document uploaded by this hospital for this donor.
              </p>
            ) : (
              documents.map((doc) => (
                <a
                  key={doc._id}
                  href={doc.url ?? "#"}
                  target="_blank"
                  rel="noreferrer"
                  className="flex items-center justify-between gap-2 rounded-lg border border-border px-2 py-1.5 text-[11px] hover:bg-muted"
                >
                  <span className="flex min-w-0 items-center gap-1.5">
                    <FileText className="size-3 shrink-0 text-primary" />
                    <span className="truncate">{doc.fileName}</span>
                  </span>
                  <Badge variant="outline">{doc.kind}</Badge>
                </a>
              ))
            )}
          </div>
          <div className="mt-3 flex flex-wrap items-center gap-1.5">
            <select
              className={`${selectClass} h-8 w-[110px] text-[11px]`}
              value={kind}
              onChange={(event) => setKind(event.target.value as "general" | "medical")}
              aria-label="Document kind"
            >
              <option value="general">General</option>
              <option value="medical">Medical</option>
            </select>
            <input
              ref={inputRef}
              type="file"
              accept="application/pdf,image/jpeg,image/png"
              className="hidden"
              onChange={(event) => {
                const file = event.target.files?.[0];
                if (file) void upload(file);
              }}
            />
            <Button
              type="button"
              size="sm"
              variant="outline"
              className="h-8 gap-1.5 text-[10.5px]"
              disabled={uploading}
              onClick={() => inputRef.current?.click()}
            >
              {uploading ? <Loader2 className="size-3 animate-spin" /> : <Upload className="size-3" />}
              Upload document
            </Button>
          </div>
        </div>
      </div>
    </div>
  );
}

export function AdminPatientsSection() {
  const [filter, setFilter] = useState<"all" | "admitted" | "discharged">("all");
  const admissions = useQuery(api.hospitalOps.listAdmissions, { status: filter });
  const [selectedId, setSelectedId] = useState<string | null>(null);

  return (
    <AdminCard
      title={`Patient data (${(admissions ?? []).length})`}
      description="Patients admitted to this hospital. Only documents uploaded by this hospital are shown, never the complete donor history."
    >
      <div className="flex flex-wrap items-end gap-2">
        <select
          className={`${selectClass} w-[150px]`}
          value={filter}
          onChange={(event) => setFilter(event.target.value as "all" | "admitted" | "discharged")}
          aria-label="Filter admissions"
        >
          <option value="all">All patients</option>
          <option value="admitted">Currently admitted</option>
          <option value="discharged">Discharged</option>
        </select>
      </div>

      <div className="mt-3 space-y-2">
        {admissions === undefined ? (
          <div className="flex items-center gap-2 py-6 text-[11.5px] text-muted-foreground">
            <Loader2 className="size-3.5 animate-spin" /> Loading patients…
          </div>
        ) : admissions.length === 0 ? (
          <p className="rounded-xl border border-dashed border-border px-3 py-8 text-center text-[11.5px] text-muted-foreground">
            No patient records for this filter.
          </p>
        ) : (
          admissions.map((admission) => {
            const open = selectedId === admission._id;
            return (
              <div key={admission._id} className="rounded-xl border border-border bg-background p-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex items-start gap-2">
                    <FolderOpen className="mt-0.5 size-3.5 text-primary" />
                    <div>
                      <p className="text-[12px] font-semibold">
                        {admission.patientName}{" "}
                        <span className="font-normal text-muted-foreground">
                          ({admission.donorId})
                        </span>
                      </p>
                      <p className="text-[10.5px] text-muted-foreground">
                        Room {admission.roomNumber}
                        {admission.ward ? ` · ${admission.ward}` : ""} · {admission.disease} ·
                        admitted {formatDateTime(admission.admittedAt)}
                      </p>
                    </div>
                  </div>
                  <div className="flex items-center gap-1.5">
                    <Badge variant={admission.status === "admitted" ? "default" : "secondary"}>
                      {admission.status === "admitted"
                        ? "Admitted"
                        : `Discharged · ${admission.outcome ?? "—"}`}
                    </Badge>
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      className="h-8 text-[10.5px]"
                      onClick={() => setSelectedId(open ? null : admission._id)}
                    >
                      {open ? "Hide details" : "View details & documents"}
                    </Button>
                  </div>
                </div>
                {open && <PatientDetail admission={admission} />}
              </div>
            );
          })
        )}
      </div>
    </AdminCard>
  );
}
