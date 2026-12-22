import { api } from "@/convex/_generated/api";
import type { Id } from "@/convex/_generated/dataModel";
import { Button } from "@/components/ui/button";
import { friendlyError } from "@/lib/utils";
import { useMutation } from "convex/react";
import { Camera, Loader2 } from "lucide-react";
import { useRef, useState } from "react";
import { toast } from "sonner";

function initials(name?: string | null) {
  if (!name) return "LL";
  return name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((part) => part[0]?.toUpperCase())
    .join("");
}

/**
 * Shared profile photo upload. Works for every role:
 * - "user": the signed-in account's own avatar (donor, guardian, hospital staff,
 *   blood bank, Red Cross, doctor, pharmacy, admin).
 * - "organization": the signed-in hospital/facility profile photo.
 * - "doctor": a hospital uploading a photo for one of its doctors.
 */
export function PhotoUpload({
  kind,
  currentUrl,
  name,
  doctorProfileId,
  className,
  label = "Change photo",
  compact = false,
}: {
  kind: "user" | "organization" | "doctor";
  currentUrl?: string | null;
  name?: string | null;
  doctorProfileId?: Id<"doctorProfiles">;
  className?: string;
  label?: string;
  compact?: boolean;
}) {
  const generateUploadUrl = useMutation(api.documents.generateUploadUrl);
  const setAvatar = useMutation(api.profiles.setAvatar);
  const setOrganizationPhoto = useMutation(api.profiles.setOrganizationPhoto);
  const setDoctorPhoto = useMutation(api.doctors.setDoctorPhoto);
  const inputRef = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);

  const upload = async (file: File) => {
    if (!["image/jpeg", "image/png", "image/webp"].includes(file.type)) {
      toast.error("Use a JPEG, PNG or WebP image.");
      return;
    }
    if (file.size > 2 * 1024 * 1024) {
      toast.error("The photo must be under 2 MB.");
      return;
    }
    setBusy(true);
    try {
      const uploadUrl = await generateUploadUrl();
      const response = await fetch(uploadUrl, {
        method: "POST",
        headers: { "Content-Type": file.type },
        body: file,
      });
      if (!response.ok) throw new Error("Upload failed. Try again.");
      const { storageId } = (await response.json()) as { storageId: Id<"_storage"> };
      if (kind === "user") await setAvatar({ storageId });
      else if (kind === "organization") await setOrganizationPhoto({ storageId });
      else if (doctorProfileId) await setDoctorPhoto({ doctorProfileId, storageId });
      toast.success("Photo updated");
    } catch (error) {
      toast.error("Could not update the photo", { description: friendlyError(error) });
    } finally {
      setBusy(false);
      if (inputRef.current) inputRef.current.value = "";
    }
  };

  if (compact) {
    return (
      <div className={className}>
        <input
          ref={inputRef}
          type="file"
          accept="image/jpeg,image/png,image/webp"
          className="hidden"
          onChange={(event) => {
            const file = event.target.files?.[0];
            if (file) void upload(file);
          }}
        />
        <Button
          type="button"
          size="sm"
          variant="ghost"
          className="h-8 w-full justify-start gap-2 text-[11.5px]"
          disabled={busy}
          onClick={() => inputRef.current?.click()}
        >
          {busy ? (
            <Loader2 className="size-3.5 animate-spin" />
          ) : (
            <Camera className="size-3.5" />
          )}
          {label}
        </Button>
      </div>
    );
  }

  return (
    <div className={className}>
      <input
        ref={inputRef}
        type="file"
        accept="image/jpeg,image/png,image/webp"
        className="hidden"
        onChange={(event) => {
          const file = event.target.files?.[0];
          if (file) void upload(file);
        }}
      />
      <div className="flex items-center gap-3">
        <span className="flex size-16 shrink-0 items-center justify-center overflow-hidden rounded-full border border-border bg-muted text-[14px] font-bold text-muted-foreground">
          {currentUrl ? (
            <img src={currentUrl} alt={name ?? "Profile photo"} className="size-full object-cover" />
          ) : (
            initials(name)
          )}
        </span>
        <div className="min-w-0">
          <Button
            type="button"
            size="sm"
            variant="outline"
            className="h-8 gap-1.5 text-[11.5px]"
            disabled={busy}
            onClick={() => inputRef.current?.click()}
          >
            {busy ? <Loader2 className="size-3.5 animate-spin" /> : <Camera className="size-3.5" />}
            {label}
          </Button>
          <p className="mt-1 text-[10px] text-muted-foreground">JPEG, PNG or WebP · up to 2 MB</p>
        </div>
      </div>
    </div>
  );
}
