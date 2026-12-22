import { api } from "@/convex/_generated/api";
import type { Id } from "@/convex/_generated/dataModel";
import { Button } from "@/components/ui/button";
import { useAuth } from "@/hooks/use-auth";
import { friendlyError } from "@/lib/utils";
import { useMutation, useQuery } from "convex/react";
import {
  Camera,
  CheckCircle2,
  ImagePlus,
  Loader2,
  ShieldCheck,
  Trash2,
  UserRound,
} from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import { Navigate, useLocation, useNavigate } from "react-router";
import { toast } from "sonner";

const MAX_BYTES = 2 * 1024 * 1024;
const ALLOWED = ["image/jpeg", "image/png", "image/webp"];

export default function MemberPhotoPage() {
  const { isLoading, isAuthenticated, user } = useAuth();
  const navigate = useNavigate();
  const location = useLocation();
  const state = location.state as { memberId?: string } | null;
  const registration = useQuery(
    api.members.myRegistrationState,
    isAuthenticated && !isLoading ? {} : "skip",
  );
  const generateUploadUrl = useMutation(api.documents.generateUploadUrl);
  const setAvatar = useMutation(api.profiles.setAvatar);
  const clearAvatar = useMutation(api.profiles.clearAvatar);
  const inputRef = useRef<HTMLInputElement>(null);
  const [file, setFile] = useState<File | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const memberId = state?.memberId ?? registration?.memberId ?? null;
  const preview = useMemo(() => (file ? URL.createObjectURL(file) : null), [file]);

  useEffect(() => {
    return () => {
      if (preview) URL.revokeObjectURL(preview);
    };
  }, [preview]);

  if (isLoading) {
    return (
      <div className="flex min-h-screen items-center justify-center bg-background">
        <Loader2 className="size-5 animate-spin text-muted-foreground" />
      </div>
    );
  }
  if (!isAuthenticated || user?.isAnonymous) {
    return <Navigate to="/signup/member" replace />;
  }
  // The photo step only comes after the details step is complete. A signed-in
  // account without a Member profile must finish registration first.
  if (registration && !registration.registered) {
    return <Navigate to="/signup/member" replace />;
  }
  // A registered Member who did not arrive from registration goes to the dashboard.
  if (registration?.registered && !state?.memberId) {
    return <Navigate to="/community/dashboard" replace />;
  }

  const finish = () => {
    navigate(`/community/dashboard?welcome=1${memberId ? `&memberId=${encodeURIComponent(memberId)}` : ""}`, {
      replace: true,
    });
  };

  const chooseFile = (chosen: File | null) => {
    setError(null);
    if (!chosen) return;
    if (!ALLOWED.includes(chosen.type)) {
      setError("Use a JPG, JPEG, PNG or WebP image.");
      return;
    }
    if (chosen.size <= 0 || chosen.size > MAX_BYTES) {
      setError("The photo must be under 2 MB.");
      return;
    }
    setFile(chosen);
  };

  const savePhoto = async () => {
    setError(null);
    if (!file) {
      setError("Choose a photo first, or use Skip for now.");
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
      await setAvatar({ storageId });
      toast.success("Profile photo saved");
      finish();
    } catch (err) {
      setError(friendlyError(err, "Could not save your photo."));
    } finally {
      setBusy(false);
    }
  };

  const removePhoto = async () => {
    setFile(null);
    if (inputRef.current) inputRef.current.value = "";
    if (registration?.hasAvatar) {
      try {
        await clearAvatar({});
      } catch {
        // The default avatar still renders if removal fails.
      }
    }
  };

  return (
    <main className="relative min-h-screen overflow-hidden bg-background">
      <div
        aria-hidden
        className="absolute inset-0 bg-[radial-gradient(circle_at_15%_15%,oklch(0.95_0.03_22),transparent_38%),radial-gradient(circle_at_88%_10%,oklch(0.95_0.025_190),transparent_34%)]"
      />
      <div className="relative mx-auto flex min-h-screen w-full max-w-xl flex-col justify-center px-4 py-8 sm:px-6">
        <div className="rounded-3xl border border-border bg-card p-5 shadow-sm sm:p-8">
          <p className="text-[10px] font-bold uppercase tracking-[0.2em] text-primary">
            Step 3 · Profile photo
          </p>
          <h1 className="mt-2 font-display text-2xl font-extrabold leading-tight sm:text-3xl">
            Upload Your Profile Photo
          </h1>
          <p className="mt-2 text-[12.5px] leading-6 text-muted-foreground">
            Add a clear photo for your Member Profile. You can also skip this step now and add one later in Settings.
          </p>

          <div className="mt-6 flex flex-col items-center gap-4">
            <div className="relative flex size-32 items-center justify-center overflow-hidden rounded-full border border-border bg-muted">
              {preview ? (
                <img src={preview} alt="Profile photo preview" className="size-full object-cover" />
              ) : (
                <UserRound className="size-14 text-muted-foreground/70" />
              )}
              {preview && (
                <span className="absolute bottom-1 right-1 rounded-full bg-background/90 p-1.5 text-primary shadow-sm">
                  <CheckCircle2 className="size-4" />
                </span>
              )}
            </div>

            <input
              ref={inputRef}
              type="file"
              accept="image/jpeg,image/png,image/webp"
              className="hidden"
              onChange={(event) => chooseFile(event.target.files?.[0] ?? null)}
            />

            <div className="flex flex-wrap items-center justify-center gap-2">
              <Button
                type="button"
                variant="outline"
                className="gap-2"
                disabled={busy}
                onClick={() => inputRef.current?.click()}
              >
                {file ? <Camera className="size-4" /> : <ImagePlus className="size-4" />}
                {file ? "Change photo" : "Upload photo"}
              </Button>
              {file && (
                <Button
                  type="button"
                  variant="ghost"
                  className="gap-2 text-muted-foreground"
                  disabled={busy}
                  onClick={() => void removePhoto()}
                >
                  <Trash2 className="size-4" /> Remove photo
                </Button>
              )}
            </div>
            <p className="text-center text-[10.5px] leading-4 text-muted-foreground">
              JPG, JPEG, PNG or WebP · up to 2 MB · stored securely in LifeLink file storage.
            </p>
          </div>

          {error && (
            <p
              role="alert"
              className="mt-4 rounded-xl border border-destructive/30 bg-destructive/5 px-3 py-2.5 text-[11.5px] font-medium text-destructive"
            >
              {error}
            </p>
          )}

          <div className="mt-6 grid gap-2.5 sm:grid-cols-2">
            <Button
              type="button"
              className="h-11 gap-2"
              disabled={busy || !file}
              onClick={() => void savePhoto()}
            >
              {busy ? <Loader2 className="size-4 animate-spin" /> : <ShieldCheck className="size-4" />}
              {busy ? "Saving photo…" : "Save photo and continue"}
            </Button>
            <Button
              type="button"
              variant="outline"
              className="h-11"
              disabled={busy}
              onClick={finish}
            >
              Skip for now
            </Button>
          </div>

          <div className="mt-5 flex items-center justify-center gap-1.5 text-[10.5px] text-muted-foreground">
            <ShieldCheck className="size-3.5 text-primary" />
            Photo upload is the only optional step in Member registration.
          </div>
        </div>
      </div>
    </main>
  );
}
