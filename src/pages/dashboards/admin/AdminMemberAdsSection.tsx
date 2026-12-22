import { api } from "@/convex/_generated/api";
import type { Id } from "@/convex/_generated/dataModel";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Textarea } from "@/components/ui/textarea";
import { cn, friendlyError } from "@/lib/utils";
import { useMutation, useQuery } from "convex/react";
import {
  CalendarClock,
  ExternalLink,
  ImagePlus,
  Loader2,
  Megaphone,
  Pencil,
  Plus,
  Power,
  Trash2,
  Upload,
} from "lucide-react";
import { useEffect, useMemo, useRef, useState } from "react";
import { toast } from "sonner";

const MAX_IMAGE_BYTES = 2 * 1024 * 1024;
const ALLOWED_IMAGE_TYPES = ["image/jpeg", "image/png", "image/webp"];

type AdRow = {
  _id: Id<"memberAds">;
  title: string;
  description: string;
  campaign: string;
  imageStorageId?: Id<"_storage">;
  imageUrl?: string | null;
  link?: string;
  sortOrder: number;
  active: boolean;
  startsAt?: number;
  endsAt?: number;
  createdAt: number;
  updatedAt: number;
};

type AdDraft = {
  adId: Id<"memberAds"> | null;
  title: string;
  description: string;
  campaign: string;
  link: string;
  sortOrder: string;
  active: boolean;
  startsOn: string;
  endsOn: string;
  imageStorageId: Id<"_storage"> | null;
  existingImageUrl: string | null;
  localPreviewUrl: string | null;
};

const EMPTY_DRAFT: AdDraft = {
  adId: null,
  title: "",
  description: "",
  campaign: "",
  link: "",
  sortOrder: "0",
  active: true,
  startsOn: "",
  endsOn: "",
  imageStorageId: null,
  existingImageUrl: null,
  localPreviewUrl: null,
};

function toDateInput(value?: number | null) {
  if (!value) return "";
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "";
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${date.getFullYear()}-${month}-${day}`;
}

function dateInputToMs(value: string, endOfDay = false): number | null {
  if (!value) return null;
  const [year, month, day] = value.split("-").map(Number);
  if (!year || !month || !day) return null;
  const date = new Date(year, month - 1, day, endOfDay ? 23 : 0, endOfDay ? 59 : 0, endOfDay ? 59 : 0, endOfDay ? 999 : 0);
  const time = date.getTime();
  return Number.isFinite(time) ? time : null;
}

function adStatus(ad: { active: boolean; startsAt?: number; endsAt?: number }) {
  if (!ad.active) return { label: "Inactive", tone: "bg-muted text-muted-foreground" };
  const now = Date.now();
  if (ad.startsAt && ad.startsAt > now) {
    return { label: "Scheduled", tone: "bg-sky-100 text-sky-700" };
  }
  if (ad.endsAt && ad.endsAt < now) {
    return { label: "Expired", tone: "bg-amber-100 text-amber-800" };
  }
  return { label: "Live", tone: "bg-emerald-100 text-emerald-700" };
}

function formatDate(ms?: number | null) {
  if (!ms) return "No bound";
  return new Date(ms).toLocaleDateString(undefined, {
    day: "numeric",
    month: "short",
    year: "numeric",
  });
}

export default function AdminMemberAdsSection() {
  const ads = useQuery(api.members.listAllAds, {}) as AdRow[] | undefined;
  const upsertMemberAd = useMutation(api.members.upsertMemberAd);
  const removeMemberAd = useMutation(api.members.removeMemberAd);
  const generateUploadUrl = useMutation(api.documents.generateUploadUrl);

  const [draft, setDraft] = useState<AdDraft>(EMPTY_DRAFT);
  const [busy, setBusy] = useState<string | null>(null);
  const [uploading, setUploading] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);
  const previewRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    return () => {
      if (draft.localPreviewUrl) URL.revokeObjectURL(draft.localPreviewUrl);
    };
  }, [draft.localPreviewUrl]);

  const previewImage = draft.localPreviewUrl ?? draft.existingImageUrl;
  const previewStatus = useMemo(
    () =>
      adStatus({
        active: draft.active,
        startsAt: dateInputToMs(draft.startsOn) ?? undefined,
        endsAt: dateInputToMs(draft.endsOn, true) ?? undefined,
      }),
    [draft.active, draft.startsOn, draft.endsOn],
  );

  const resetDraft = () => {
    if (draft.localPreviewUrl) URL.revokeObjectURL(draft.localPreviewUrl);
    setDraft(EMPTY_DRAFT);
    if (fileRef.current) fileRef.current.value = "";
  };

  const startEdit = (ad: AdRow) => {
    if (draft.localPreviewUrl) URL.revokeObjectURL(draft.localPreviewUrl);
    setDraft({
      adId: ad._id,
      title: ad.title,
      description: ad.description,
      campaign: ad.campaign,
      link: ad.link ?? "",
      sortOrder: String(ad.sortOrder ?? 0),
      active: ad.active,
      startsOn: toDateInput(ad.startsAt),
      endsOn: toDateInput(ad.endsAt),
      imageStorageId: null,
      existingImageUrl: ad.imageUrl ?? null,
      localPreviewUrl: null,
    });
    if (fileRef.current) fileRef.current.value = "";
    previewRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
  };

  const chooseImage = async (file: File | null) => {
    if (!file) return;
    if (!ALLOWED_IMAGE_TYPES.includes(file.type)) {
      toast.error("Use a JPG, PNG or WebP banner image.");
      return;
    }
    if (file.size <= 0 || file.size > MAX_IMAGE_BYTES) {
      toast.error("Banner image must be under 2 MB.");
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
      const localUrl = URL.createObjectURL(file);
      setDraft((current) => {
        if (current.localPreviewUrl) URL.revokeObjectURL(current.localPreviewUrl);
        return { ...current, imageStorageId: result.storageId, localPreviewUrl: localUrl };
      });
      toast.success("Banner image uploaded. Save the advertisement to publish it.");
    } catch (error) {
      toast.error("Could not upload the banner image.", {
        description: friendlyError(error, "Try again."),
      });
    } finally {
      setUploading(false);
    }
  };

  const save = async () => {
    const title = draft.title.trim();
    const description = draft.description.trim();
    const campaign = draft.campaign.trim();
    if (title.length < 2) {
      toast.error("Add an advertisement title.");
      return;
    }
    if (description.length < 2) {
      toast.error("Add an advertisement description.");
      return;
    }
    if (campaign.length < 2) {
      toast.error("Add a campaign name.");
      return;
    }
    const startsAt = dateInputToMs(draft.startsOn);
    const endsAt = dateInputToMs(draft.endsOn, true);
    if (draft.startsOn && startsAt === null) {
      toast.error("The campaign start date is not valid.");
      return;
    }
    if (draft.endsOn && endsAt === null) {
      toast.error("The campaign end date is not valid.");
      return;
    }
    if (startsAt !== null && endsAt !== null && endsAt <= startsAt) {
      toast.error("The campaign end date must be after the start date.");
      return;
    }
    setBusy("save");
    try {
      await upsertMemberAd({
        ...(draft.adId ? { adId: draft.adId } : {}),
        title,
        description,
        campaign,
        link: draft.link.trim() || undefined,
        sortOrder: Number.isFinite(Number(draft.sortOrder)) ? Number(draft.sortOrder) : 0,
        active: draft.active,
        startsAt,
        endsAt,
        ...(draft.imageStorageId ? { imageStorageId: draft.imageStorageId } : {}),
      });
      toast.success(draft.adId ? "Advertisement updated" : "Advertisement created");
      resetDraft();
    } catch (error) {
      toast.error("Could not save the advertisement.", {
        description: friendlyError(error, "Try again."),
      });
    } finally {
      setBusy(null);
    }
  };

  const toggleActive = async (ad: AdRow) => {
    setBusy(`toggle-${ad._id}`);
    try {
      await upsertMemberAd({
        adId: ad._id,
        title: ad.title,
        description: ad.description,
        campaign: ad.campaign,
        ...(ad.link ? { link: ad.link } : {}),
        sortOrder: ad.sortOrder,
        active: !ad.active,
      });
      toast.success(ad.active ? "Advertisement deactivated" : "Advertisement activated");
    } catch (error) {
      toast.error("Could not change status.", {
        description: friendlyError(error, "Try again."),
      });
    } finally {
      setBusy(null);
    }
  };

  const remove = async (ad: AdRow) => {
    if (!window.confirm(`Delete advertisement "${ad.title}"? This cannot be undone.`)) return;
    setBusy(`remove-${ad._id}`);
    try {
      await removeMemberAd({ adId: ad._id });
      if (draft.adId === ad._id) resetDraft();
      toast.success("Advertisement deleted");
    } catch (error) {
      toast.error("Could not delete the advertisement.", {
        description: friendlyError(error, "Try again."),
      });
    } finally {
      setBusy(null);
    }
  };

  return (
    <div className="grid gap-4 xl:grid-cols-[1fr_0.95fr]">
      <section
        ref={previewRef}
        className="rounded-2xl border border-border bg-card scroll-mt-4"
      >
        <div className="flex flex-wrap items-start justify-between gap-2 border-b border-border px-4 py-3">
          <div>
            <p className="text-[9px] font-bold uppercase tracking-[0.18em] text-primary">
              Member dashboard
            </p>
            <h2 className="mt-0.5 text-[13px] font-bold">
              {draft.adId ? "Edit advertisement" : "Create advertisement"}
            </h2>
          </div>
          {draft.adId && (
            <Button type="button" size="sm" variant="ghost" className="h-8 text-[10px]" onClick={resetDraft}>
              Cancel edit
            </Button>
          )}
        </div>
        <div className="space-y-3 p-4">
          <div className="grid gap-3 sm:grid-cols-2">
            <div className="space-y-1.5 sm:col-span-2">
              <Label htmlFor="ad-title">Title</Label>
              <Input
                id="ad-title"
                value={draft.title}
                maxLength={80}
                placeholder="Blood donation drive"
                onChange={(event) => setDraft((current) => ({ ...current, title: event.target.value }))}
              />
            </div>
            <div className="space-y-1.5 sm:col-span-2">
              <Label htmlFor="ad-description">Description</Label>
              <Textarea
                id="ad-description"
                value={draft.description}
                maxLength={180}
                rows={2}
                placeholder="Short description shown on the banner."
                onChange={(event) =>
                  setDraft((current) => ({ ...current, description: event.target.value }))
                }
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="ad-campaign">Campaign</Label>
              <Input
                id="ad-campaign"
                value={draft.campaign}
                maxLength={60}
                placeholder="winter-2026"
                onChange={(event) =>
                  setDraft((current) => ({ ...current, campaign: event.target.value }))
                }
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="ad-link">Link (optional)</Label>
              <Input
                id="ad-link"
                value={draft.link}
                maxLength={500}
                placeholder="/community/dashboard?section=donate"
                onChange={(event) => setDraft((current) => ({ ...current, link: event.target.value }))}
              />
              <p className="text-[9px] leading-4 text-muted-foreground">
                Use a site path starting with / or an HTTPS URL.
              </p>
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="ad-starts">Campaign starts</Label>
              <Input
                id="ad-starts"
                type="date"
                value={draft.startsOn}
                onChange={(event) =>
                  setDraft((current) => ({ ...current, startsOn: event.target.value }))
                }
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="ad-ends">Campaign ends</Label>
              <Input
                id="ad-ends"
                type="date"
                value={draft.endsOn}
                onChange={(event) => setDraft((current) => ({ ...current, endsOn: event.target.value }))}
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="ad-sort">Sort order</Label>
              <Input
                id="ad-sort"
                type="number"
                min={0}
                max={999}
                value={draft.sortOrder}
                onChange={(event) =>
                  setDraft((current) => ({ ...current, sortOrder: event.target.value }))
                }
              />
            </div>
            <div className="flex items-center justify-between gap-3 rounded-xl border border-border bg-background px-3 py-2">
              <div>
                <p className="text-[11px] font-semibold">Active</p>
                <p className="text-[9px] text-muted-foreground">Shown only inside the campaign dates.</p>
              </div>
              <Switch
                checked={draft.active}
                onCheckedChange={(value) => setDraft((current) => ({ ...current, active: value }))}
                aria-label="Advertisement active"
              />
            </div>
          </div>

          <div className="rounded-xl border border-border bg-background p-3">
            <p className="text-[10px] font-semibold">Banner image</p>
            <p className="mt-0.5 text-[9px] leading-4 text-muted-foreground">
              JPG, PNG or WebP up to 2 MB. The image is stored in LifeLink file storage.
            </p>
            <input
              ref={fileRef}
              type="file"
              accept="image/jpeg,image/png,image/webp"
              className="hidden"
              onChange={(event) => void chooseImage(event.target.files?.[0] ?? null)}
            />
            <div className="mt-2 flex flex-wrap items-center gap-2">
              <Button
                type="button"
                size="sm"
                variant="outline"
                className="h-8 gap-1.5 text-[10px]"
                disabled={uploading || busy != null}
                onClick={() => fileRef.current?.click()}
              >
                {uploading ? (
                  <Loader2 className="size-3 animate-spin" />
                ) : (
                  <Upload className="size-3" />
                )}
                {previewImage ? "Replace image" : "Upload banner image"}
              </Button>
              {draft.localPreviewUrl && (
                <span className="text-[9px] font-medium text-emerald-700">
                  New image ready. Save to keep it.
                </span>
              )}
            </div>
          </div>

          <div>
            <p className="mb-1.5 flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-[0.12em] text-muted-foreground">
              <ImagePlus className="size-3.5" /> Preview before publishing
              <span className={cn("ml-auto rounded-full px-2 py-0.5 text-[9px] font-bold", previewStatus.tone)}>
                {previewStatus.label}
              </span>
            </p>
            <div className="relative flex min-h-36 flex-col justify-end overflow-hidden rounded-2xl bg-slate-900 p-4 text-white">
              {previewImage ? (
                <img
                  src={previewImage}
                  alt="Banner preview"
                  className="absolute inset-0 size-full object-cover opacity-60"
                />
              ) : (
                <div
                  aria-hidden
                  className="absolute inset-0 bg-[radial-gradient(circle_at_15%_20%,rgba(56,189,248,0.35),transparent_45%),radial-gradient(circle_at_85%_75%,rgba(45,212,191,0.3),transparent_45%)]"
                />
              )}
              <div aria-hidden className="absolute inset-0 bg-gradient-to-t from-black/80 via-black/25 to-transparent" />
              <div className="relative max-w-md">
                <p className="text-[9px] font-bold uppercase tracking-[0.16em] text-white/70">
                  {draft.campaign || "Campaign"}
                </p>
                <h3 className="mt-0.5 font-display text-lg font-extrabold leading-tight">
                  {draft.title || "Advertisement title"}
                </h3>
                <p className="mt-1 text-[10.5px] leading-4 text-white/80">
                  {draft.description || "Description appears here before publishing."}
                </p>
                {draft.link.trim() && (
                  <span className="mt-2 inline-flex items-center gap-1 rounded-full bg-white px-2.5 py-1 text-[9.5px] font-bold text-slate-900">
                    Learn more <ExternalLink className="size-2.5" />
                  </span>
                )}
              </div>
            </div>
            <p className="mt-1.5 text-[9px] text-muted-foreground">
              Campaign window: {formatDate(dateInputToMs(draft.startsOn))} to{" "}
              {formatDate(dateInputToMs(draft.endsOn, true))}
            </p>
          </div>

          <div className="flex flex-wrap gap-2">
            <Button
              type="button"
              className="h-9 gap-1.5 text-[11px]"
              disabled={busy != null || uploading}
              onClick={() => void save()}
            >
              {busy === "save" ? (
                <Loader2 className="size-3.5 animate-spin" />
              ) : draft.adId ? (
                <Pencil className="size-3.5" />
              ) : (
                <Plus className="size-3.5" />
              )}
              {draft.adId ? "Save changes" : "Create advertisement"}
            </Button>
            <Button
              type="button"
              variant="outline"
              className="h-9 text-[11px]"
              disabled={busy != null || uploading}
              onClick={resetDraft}
            >
              Clear
            </Button>
          </div>
        </div>
      </section>

      <section className="rounded-2xl border border-border bg-card">
        <div className="flex items-center justify-between gap-2 border-b border-border px-4 py-3">
          <div>
            <p className="text-[9px] font-bold uppercase tracking-[0.18em] text-primary">Carousel</p>
            <h2 className="mt-0.5 text-[13px] font-bold">All advertisements</h2>
          </div>
          <span className="flex items-center gap-1 text-[10px] text-muted-foreground">
            <Megaphone className="size-3.5" /> {ads?.length ?? 0}
          </span>
        </div>
        <div className="space-y-2 p-4">
          {ads === undefined ? (
            <p className="flex items-center gap-1.5 py-6 text-[10.5px] text-muted-foreground">
              <Loader2 className="size-3.5 animate-spin" /> Loading advertisements…
            </p>
          ) : ads.length === 0 ? (
            <p className="rounded-xl border border-dashed border-border px-3 py-8 text-center text-[10.5px] leading-5 text-muted-foreground">
              No advertisements yet. Create one to show a banner on the Member dashboard.
            </p>
          ) : (
            ads.map((ad) => {
              const status = adStatus(ad);
              return (
                <article key={ad._id} className="rounded-xl border border-border bg-background p-3">
                  <div className="flex items-start gap-3">
                    <div className="flex size-14 shrink-0 items-center justify-center overflow-hidden rounded-lg bg-muted">
                      {ad.imageUrl ? (
                        <img src={ad.imageUrl} alt="" className="size-full object-cover" />
                      ) : (
                        <Megaphone className="size-5 text-muted-foreground" />
                      )}
                    </div>
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <p className="truncate text-[11.5px] font-semibold">{ad.title}</p>
                        <span className={cn("rounded-full px-1.5 py-0.5 text-[8px] font-bold uppercase", status.tone)}>
                          {status.label}
                        </span>
                      </div>
                      <p className="mt-0.5 line-clamp-2 text-[9.5px] leading-4 text-muted-foreground">
                        {ad.description}
                      </p>
                      <p className="mt-1 flex flex-wrap items-center gap-x-2 gap-y-0.5 text-[8.5px] text-muted-foreground">
                        <span className="font-semibold uppercase tracking-wide">{ad.campaign}</span>
                        <span className="inline-flex items-center gap-1">
                          <CalendarClock className="size-2.5" />
                          {formatDate(ad.startsAt)} – {formatDate(ad.endsAt)}
                        </span>
                        <span>Order {ad.sortOrder}</span>
                      </p>
                    </div>
                  </div>
                  <div className="mt-2 flex flex-wrap gap-1.5">
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      className="h-7 gap-1 px-2 text-[9.5px]"
                      onClick={() => startEdit(ad)}
                    >
                      <Pencil className="size-3" /> Edit
                    </Button>
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      className="h-7 gap-1 px-2 text-[9.5px]"
                      disabled={busy === `toggle-${ad._id}`}
                      onClick={() => void toggleActive(ad)}
                    >
                      {busy === `toggle-${ad._id}` ? (
                        <Loader2 className="size-3 animate-spin" />
                      ) : (
                        <Power className="size-3" />
                      )}
                      {ad.active ? "Deactivate" : "Activate"}
                    </Button>
                    <Button
                      type="button"
                      size="sm"
                      variant="ghost"
                      className="h-7 gap-1 px-2 text-[9.5px] text-rose-600 hover:bg-rose-50 hover:text-rose-700"
                      disabled={busy === `remove-${ad._id}`}
                      onClick={() => void remove(ad)}
                    >
                      {busy === `remove-${ad._id}` ? (
                        <Loader2 className="size-3 animate-spin" />
                      ) : (
                        <Trash2 className="size-3" />
                      )}
                      Delete
                    </Button>
                  </div>
                </article>
              );
            })
          )}
        </div>
      </section>
    </div>
  );
}
