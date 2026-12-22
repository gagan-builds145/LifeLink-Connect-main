import { api } from "@/convex/_generated/api";
import type { Id } from "@/convex/_generated/dataModel";
import { Button } from "@/components/ui/button";
import { cn, friendlyError } from "@/lib/utils";
import { useMutation } from "convex/react";
import { Building2, ImagePlus, Loader2, Upload, UserRound, X } from "lucide-react";
import { useRef, useState } from "react";

/**
 * Photo upload for the hospital sign-up wizard. The file is uploaded to Convex
 * storage immediately; the storage ID is saved when the wizard is submitted.
 */
export function HospitalSignupImageUpload({
  id,
  label,
  helper,
  value,
  previewUrl,
  shape = "square",
  onChange,
}: {
  id?: string;
  label: string;
  helper?: string;
  value?: string;
  previewUrl?: string | null;
  shape?: "square" | "circle";
  onChange: (value: { storageId?: string; previewUrl?: string | null }) => void;
}) {
  const generateUploadUrl = useMutation(api.documents.generateUploadUrl);
  const inputRef = useRef<HTMLInputElement>(null);
  const [busy, setBusy] = useState(false);
  const [uploadError, setUploadError] = useState<string | null>(null);

  const upload = async (file: File) => {
    setUploadError(null);
    if (!["image/jpeg", "image/png", "image/webp"].includes(file.type)) {
      setUploadError("Use a JPEG, PNG or WebP image.");
      return;
    }
    if (file.size > 2 * 1024 * 1024) {
      setUploadError("The photo must be under 2 MB.");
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
      if (!response.ok) throw new Error("Upload failed. Please try again.");
      const { storageId } = (await response.json()) as { storageId: Id<"_storage"> };
      const preview = URL.createObjectURL(file);
      onChange({ storageId, previewUrl: preview });
    } catch (error) {
      setUploadError(friendlyError(error, "Could not upload the photo. Please try again."));
    } finally {
      setBusy(false);
      if (inputRef.current) inputRef.current.value = "";
    }
  };

  const hasPhoto = Boolean(previewUrl || value);
  const Icon = shape === "circle" ? UserRound : Building2;

  return (
    <div>
      <input
        ref={inputRef}
        id={id}
        type="file"
        accept="image/jpeg,image/png,image/webp"
        className="sr-only"
        onChange={(event) => {
          const file = event.target.files?.[0];
          if (file) void upload(file);
        }}
      />
      <div className="flex flex-wrap items-center gap-3">
        <span
          className={cn(
            "flex size-16 shrink-0 items-center justify-center overflow-hidden border border-border bg-muted text-muted-foreground",
            shape === "circle" ? "rounded-full" : "rounded-2xl",
          )}
        >
          {previewUrl ? (
            <img src={previewUrl} alt={label} className="size-full object-cover" />
          ) : (
            <Icon className="size-6" />
          )}
        </span>
        <div className="min-w-0">
          <div className="flex flex-wrap items-center gap-2">
            <Button
              type="button"
              size="sm"
              variant="outline"
              className="h-9 gap-1.5 text-[11.5px]"
              disabled={busy}
              onClick={() => inputRef.current?.click()}
            >
              {busy ? (
                <Loader2 className="size-3.5 animate-spin" />
              ) : hasPhoto ? (
                <ImagePlus className="size-3.5" />
              ) : (
                <Upload className="size-3.5" />
              )}
              {busy ? "Uploading…" : hasPhoto ? "Change photo" : label}
            </Button>
            {hasPhoto && !busy && (
              <Button
                type="button"
                size="sm"
                variant="ghost"
                className="h-9 gap-1.5 text-[11.5px] text-muted-foreground hover:text-destructive"
                onClick={() => {
                  setUploadError(null);
                  onChange({ storageId: undefined, previewUrl: null });
                }}
              >
                <X className="size-3.5" />
                Remove
              </Button>
            )}
          </div>
          {helper && <p className="mt-1 text-[10px] text-muted-foreground">{helper}</p>}
        </div>
      </div>
      {uploadError && (
        <p role="alert" className="mt-1.5 text-[11px] font-medium text-destructive">
          {uploadError}
        </p>
      )}
    </div>
  );
}
