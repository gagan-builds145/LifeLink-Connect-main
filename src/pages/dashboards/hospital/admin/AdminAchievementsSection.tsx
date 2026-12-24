import { api } from "@/convex/_generated/api";
import type { Id } from "@/convex/_generated/dataModel";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { formatDate } from "@/lib/blood";
import { friendlyError } from "@/lib/utils";
import { useMutation, useQuery } from "convex/react";
import {
  ImagePlus,
  Loader2,
  Plus,
  Tag,
  Trash2,
  Trophy,
  Upload,
  X,
} from "lucide-react";
import { useRef, useState } from "react";
import { toast } from "sonner";
import { AdminCard } from "./shared";
import { istToday } from "./sharedUtils";

const MAX_IMAGE_BYTES = 5 * 1024 * 1024;
const IMAGE_TYPES = ["image/jpeg", "image/png", "image/webp"];

type UploadedPhoto = {
  storageId: Id<"_storage">;
  fileName: string;
  previewUrl: string;
  size: number;
};

/**
 * Achievements uploader for the hospital admin and reception desk. People are
 * tagged by their own IDs: member ID / LifeLink ID (for example LL-D-0004) or
 * staff ID of this hospital (for example SUN-DOC-0001).
 */
export function AdminAchievementsSection() {
  const achievements = useQuery(api.achievements.listHospitalAchievements);
  const createAchievement = useMutation(api.achievements.createAchievement);
  const deleteAchievement = useMutation(api.achievements.deleteAchievement);
  const generateUploadUrl = useMutation(api.documents.generateUploadUrl);

  const [title, setTitle] = useState("");
  const [description, setDescription] = useState("");
  const [achievedOn, setAchievedOn] = useState(istToday());
  const [tagInput, setTagInput] = useState("");
  const [tagIds, setTagIds] = useState<string[]>([]);
  const [photo, setPhoto] = useState<UploadedPhoto | null>(null);
  const [photoBusy, setPhotoBusy] = useState(false);
  const [saving, setSaving] = useState(false);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);

  const addTag = () => {
    const id = tagInput.trim().toUpperCase();
    if (!id) return;
    if (id.length < 3) {
      toast.error("Enter a valid member ID, LifeLink ID or staff ID.");
      return;
    }
    if (tagIds.includes(id)) {
      setTagInput("");
      return;
    }
    if (tagIds.length >= 20) {
      toast.error("You can tag up to 20 people.");
      return;
    }
    setTagIds((current) => [...current, id]);
    setTagInput("");
  };

  const choosePhoto = async (event: React.ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (!file) return;
    if (!IMAGE_TYPES.includes(file.type)) {
      toast.error("Unsupported photo", { description: "Use a JPEG, PNG or WebP image." });
      return;
    }
    if (file.size > MAX_IMAGE_BYTES) {
      toast.error("Photo too large", { description: "Maximum size is 5 MB." });
      return;
    }
    setPhotoBusy(true);
    try {
      const uploadUrl = await generateUploadUrl({});
      const response = await fetch(uploadUrl, {
        method: "POST",
        headers: { "Content-Type": file.type },
        body: file,
      });
      if (!response.ok) throw new Error("Upload rejected.");
      const result = (await response.json()) as { storageId: Id<"_storage"> };
      setPhoto({
        storageId: result.storageId,
        fileName: file.name,
        previewUrl: URL.createObjectURL(file),
        size: file.size,
      });
    } catch (error) {
      toast.error("Photo upload failed", {
        description: error instanceof Error ? error.message : "Please try again.",
      });
    } finally {
      setPhotoBusy(false);
    }
  };

  const clearForm = () => {
    setTitle("");
    setDescription("");
    setAchievedOn(istToday());
    setTagInput("");
    setTagIds([]);
    if (photo) URL.revokeObjectURL(photo.previewUrl);
    setPhoto(null);
  };

  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    // Allow a typed tag that was not added with the button yet.
    const pendingTag = tagInput.trim().toUpperCase();
    const finalTags =
      pendingTag && !tagIds.includes(pendingTag) ? [...tagIds, pendingTag] : tagIds;
    if (title.trim().length < 2) {
      toast.error("Enter an achievement title.");
      return;
    }
    if (description.trim().length < 2) {
      toast.error("Enter achievement details.");
      return;
    }
    setSaving(true);
    try {
      const result = await createAchievement({
        title: title.trim(),
        description: description.trim(),
        achievedOn: achievedOn || undefined,
        imageStorageId: photo?.storageId,
        tagIds: finalTags,
      });
      toast.success("Achievement uploaded", {
        description:
          result.tags.length > 0
            ? `Tagged: ${result.tags.map((tag) => `${tag.name} (${tag.id})`).join(", ")}`
            : undefined,
      });
      clearForm();
    } catch (error) {
      toast.error("Could not upload the achievement", { description: friendlyError(error) });
    } finally {
      setSaving(false);
    }
  };

  const remove = async (achievementId: string) => {
    setDeletingId(achievementId);
    try {
      await deleteAchievement({
        achievementId: achievementId as Id<"hospitalAchievements">,
      });
      toast.success("Achievement deleted");
    } catch (error) {
      toast.error("Could not delete the achievement", { description: friendlyError(error) });
    } finally {
      setDeletingId(null);
    }
  };

  return (
    <div className="space-y-4">
      <AdminCard
        title="Upload hospital achievement"
        description="For hospital admin and reception desk. Add a photo, write the achievement, and tag the people by their own IDs: member ID / LifeLink ID (like LL-D-0004) or staff ID (like SUN-DOC-0001). Tagged people get a notification."
      >
        <form className="space-y-3" onSubmit={(event) => void submit(event)}>
          <div className="grid gap-3 sm:grid-cols-[minmax(0,1fr)_170px]">
            <div className="min-w-0 space-y-1.5">
              <Label htmlFor="achievement-title">Title *</Label>
              <Input
                id="achievement-title"
                placeholder="For example: 1000 successful surgeries"
                value={title}
                maxLength={120}
                disabled={saving}
                onChange={(event) => setTitle(event.target.value)}
              />
            </div>
            <div className="min-w-0 space-y-1.5">
              <Label htmlFor="achievement-date">Achievement date</Label>
              <Input
                id="achievement-date"
                type="date"
                value={achievedOn}
                disabled={saving}
                onChange={(event) => setAchievedOn(event.target.value)}
              />
            </div>
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="achievement-description">Details *</Label>
            <Textarea
              id="achievement-description"
              placeholder="What did the hospital or team achieve? Add the result and date."
              rows={3}
              maxLength={1200}
              value={description}
              disabled={saving}
              onChange={(event) => setDescription(event.target.value)}
            />
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="achievement-tags">Tag people by ID</Label>
            <div className="flex flex-wrap items-end gap-2">
              <div className="min-w-0 flex-1 basis-[220px]">
                <Input
                  id="achievement-tags"
                  className="uppercase"
                  placeholder="LL-D-0004 or SUN-DOC-0001"
                  value={tagInput}
                  disabled={saving}
                  onChange={(event) => setTagInput(event.target.value.toUpperCase())}
                  onKeyDown={(event) => {
                    if (event.key === "Enter") {
                      event.preventDefault();
                      addTag();
                    }
                  }}
                />
              </div>
              <Button
                type="button"
                variant="outline"
                className="h-9 gap-1.5 text-[11.5px]"
                disabled={saving || tagInput.trim().length < 3}
                onClick={addTag}
              >
                <Plus className="size-3.5" /> Add ID
              </Button>
            </div>
            <p className="text-[10.5px] leading-4 text-muted-foreground">
              Donors and patients: member ID or LifeLink ID. Hospital staff: staff ID of this
              hospital. Add more than one ID to tag several people.
            </p>
            {tagIds.length > 0 && (
              <div className="flex flex-wrap gap-1.5 pt-0.5">
                {tagIds.map((id) => (
                  <span
                    key={id}
                    className="inline-flex items-center gap-1 rounded-full border border-primary/25 bg-primary/[0.06] px-2 py-0.5 font-mono text-[10.5px] font-semibold text-primary"
                  >
                    <Tag className="size-3" /> {id}
                    <button
                      type="button"
                      aria-label={`Remove tag ${id}`}
                      className="ml-0.5 text-primary/70 hover:text-primary"
                      disabled={saving}
                      onClick={() => setTagIds((current) => current.filter((row) => row !== id))}
                    >
                      <X className="size-3" />
                    </button>
                  </span>
                ))}
              </div>
            )}
          </div>

          <div className="space-y-1.5">
            <Label>Photo (optional)</Label>
            {photo ? (
              <div className="flex items-center gap-3 rounded-xl border border-border bg-background p-2.5">
                <img
                  src={photo.previewUrl}
                  alt="Achievement photo preview"
                  className="h-16 w-20 rounded-lg border border-border object-cover"
                />
                <div className="min-w-0 flex-1">
                  <p className="truncate text-[11.5px] font-semibold">{photo.fileName}</p>
                  <p className="text-[10px] text-muted-foreground">
                    {(photo.size / 1024).toFixed(0)} KB · ready to upload
                  </p>
                </div>
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  className="h-7 gap-1 text-[10.5px] text-destructive"
                  disabled={saving}
                  onClick={() => {
                    URL.revokeObjectURL(photo.previewUrl);
                    setPhoto(null);
                  }}
                >
                  <Trash2 className="size-3" /> Remove
                </Button>
              </div>
            ) : (
              <button
                type="button"
                disabled={photoBusy || saving}
                onClick={() => fileInputRef.current?.click()}
                className="flex w-full items-center gap-3 rounded-xl border border-dashed border-border bg-muted/20 p-3 text-left transition-colors hover:border-primary/40 hover:bg-primary/[0.03] disabled:opacity-60"
              >
                <span className="flex size-9 shrink-0 items-center justify-center rounded-lg bg-card text-primary">
                  {photoBusy ? (
                    <Loader2 className="size-4 animate-spin" />
                  ) : (
                    <ImagePlus className="size-4" />
                  )}
                </span>
                <span className="min-w-0 flex-1">
                  <span className="block text-[11.5px] font-semibold">
                    {photoBusy ? "Uploading photo…" : "Upload an achievement photo"}
                  </span>
                  <span className="mt-0.5 block text-[10px] text-muted-foreground">
                    JPEG, PNG or WebP · max 5 MB
                  </span>
                </span>
              </button>
            )}
            <input
              ref={fileInputRef}
              type="file"
              accept="image/jpeg,image/png,image/webp"
              className="sr-only"
              onChange={(event) => void choosePhoto(event)}
            />
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <Button
              type="submit"
              className="h-9 gap-1.5 text-[11.5px]"
              disabled={saving || photoBusy}
            >
              {saving ? (
                <Loader2 className="size-3.5 animate-spin" />
              ) : (
                <Upload className="size-3.5" />
              )}
              Upload achievement
            </Button>
            <Button
              type="button"
              variant="ghost"
              className="h-9 text-[11.5px]"
              disabled={saving}
              onClick={clearForm}
            >
              Clear
            </Button>
          </div>
        </form>
      </AdminCard>

      <AdminCard
        title={`Uploaded achievements (${achievements?.length ?? 0})`}
        description="Shown to donors on their dashboard. Tagged people are notified."
      >
        {achievements === undefined ? (
          <div className="flex items-center gap-2 text-[11.5px] text-muted-foreground">
            <Loader2 className="size-3.5 animate-spin" /> Loading achievements…
          </div>
        ) : achievements.length === 0 ? (
          <p className="rounded-xl border border-dashed border-border bg-muted/20 px-3 py-6 text-center text-[11.5px] text-muted-foreground">
            No achievement uploaded yet. Use the form above to add the first one.
          </p>
        ) : (
          <div className="space-y-2.5">
            {achievements.map((row) => (
              <article
                key={row._id}
                className="flex flex-col gap-3 rounded-xl border border-border bg-background p-3 sm:flex-row"
              >
                {row.imageUrl ? (
                  <img
                    src={row.imageUrl}
                    alt={`${row.title} achievement photo`}
                    className="h-36 w-full rounded-lg border border-border object-cover sm:h-24 sm:w-32 sm:shrink-0"
                    loading="lazy"
                  />
                ) : (
                  <div className="flex h-20 w-full shrink-0 items-center justify-center rounded-lg bg-gradient-to-br from-amber-100 to-amber-50 text-amber-700 sm:h-24 sm:w-32">
                    <Trophy className="size-7" />
                  </div>
                )}
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div className="min-w-0">
                      <h3 className="text-[12.5px] font-bold leading-5">{row.title}</h3>
                      <p className="text-[10px] text-muted-foreground">
                        {row.achievedOn ? `${formatDate(row.achievedOn)} · ` : ""}
                        Uploaded by {row.createdByName}
                      </p>
                    </div>
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      className="h-7 shrink-0 gap-1 text-[10.5px] text-destructive"
                      disabled={deletingId === row._id}
                      onClick={() => void remove(row._id)}
                    >
                      {deletingId === row._id ? (
                        <Loader2 className="size-3 animate-spin" />
                      ) : (
                        <Trash2 className="size-3" />
                      )}
                      Delete
                    </Button>
                  </div>
                  <p className="mt-1.5 text-[11px] leading-5 text-muted-foreground">
                    {row.description}
                  </p>
                  {row.tags.length > 0 && (
                    <div className="mt-2 flex flex-wrap gap-1">
                      {row.tags.map((tag) => (
                        <Badge
                          key={`${row._id}-${tag.id}`}
                          variant="secondary"
                          className="gap-1 text-[9.5px]"
                        >
                          <Tag className="size-2.5" />
                          {tag.name} · {tag.label} · {tag.id}
                        </Badge>
                      ))}
                    </div>
                  )}
                </div>
              </article>
            ))}
          </div>
        )}
      </AdminCard>
    </div>
  );
}
