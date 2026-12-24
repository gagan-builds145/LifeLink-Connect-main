import { api } from "@/convex/_generated/api";
import type { Id } from "@/convex/_generated/dataModel";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { friendlyError } from "@/lib/utils";
import { useMutation, useQuery } from "convex/react";
import {
  CheckCircle2,
  Loader2,
  Megaphone,
  Plus,
  Send,
  XCircle,
} from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";

const INTERESTS = [
  { key: "insurance", label: "Financial protection awareness" },
  { key: "preventive_checkups", label: "Preventive health checkups" },
  { key: "dental_care", label: "Dental care" },
  { key: "health_packages", label: "Health checkup packages" },
  { key: "health_coverage", label: "Healthcare coverage awareness" },
] as const;

type InterestKey = (typeof INTERESTS)[number]["key"];

function toDateInput(date: Date) {
  return date.toISOString().slice(0, 10);
}

function formatWhen(value: number | null | undefined) {
  if (!value) return "—";
  return new Date(value).toLocaleString(undefined, {
    day: "numeric",
    month: "short",
    hour: "numeric",
    minute: "2-digit",
  });
}

export default function AdminPromotionsPage() {
  const campaigns = useQuery(api.push.listPromoCampaigns);
  const createCampaign = useMutation(api.push.createPromoCampaign);
  const approveCampaign = useMutation(api.push.approvePromoCampaign);
  const cancelCampaign = useMutation(api.push.cancelPromoCampaign);
  const sendCampaign = useMutation(api.push.sendPromoCampaign);

  const today = new Date();
  const twoWeeks = new Date(today.getTime() + 14 * 86_400_000);
  const [title, setTitle] = useState("");
  const [advertiserName, setAdvertiserName] = useState("");
  const [interest, setInterest] = useState<InterestKey>("preventive_checkups");
  const [body, setBody] = useState("");
  const [eligibility, setEligibility] = useState("Available to LifeLink Members who opted in.");
  const [terms, setTerms] = useState("");
  const [startDate, setStartDate] = useState(toDateInput(today));
  const [endDate, setEndDate] = useState(toDateInput(twoWeeks));
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  const submitNew = async (event: React.FormEvent) => {
    event.preventDefault();
    setError(null);
    setBusy("create");
    try {
      const startAt = new Date(`${startDate}T00:00:00`).getTime();
      const endAt = new Date(`${endDate}T23:59:59`).getTime();
      await createCampaign({
        title,
        body,
        advertiserName,
        interest,
        destinationPath: "/offers",
        terms,
        eligibility,
        startAt,
        endAt,
      });
      toast.success("Promotional campaign saved as draft", {
        description: "Approve it before sending.",
      });
      setTitle("");
      setAdvertiserName("");
      setBody("");
      setTerms("");
    } catch (err) {
      setError(friendlyError(err, "Could not create the campaign."));
    } finally {
      setBusy(null);
    }
  };

  const runAction = async (
    campaignId: Id<"promoPushCampaigns">,
    action: "approve" | "send" | "cancel",
  ) => {
    setError(null);
    setBusy(`${action}-${campaignId}`);
    try {
      if (action === "approve") {
        await approveCampaign({ campaignId });
        toast.success("Campaign approved");
      } else if (action === "send") {
        const result = await sendCampaign({ campaignId });
        toast.success("Promotional campaign queued", {
          description: `${result.sent} opted-in account(s). Skipped for frequency: ${result.skippedFrequency}.`,
        });
      } else {
        await cancelCampaign({ campaignId });
        toast("Campaign cancelled");
      }
    } catch (err) {
      setError(friendlyError(err, "Could not update the campaign."));
    } finally {
      setBusy(null);
    }
  };

  return (
    <main className="min-h-screen bg-background">
      <div className="mx-auto w-full max-w-5xl px-4 py-8 sm:px-6 lg:px-8">
        <p className="flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-[0.18em] text-primary">
          <Megaphone className="size-3.5" /> Admin · Promotional push
        </p>
        <h1 className="mt-1 font-display text-2xl font-extrabold tracking-tight">
          Promotional notification campaigns
        </h1>
        <p className="mt-1 max-w-3xl text-[12px] leading-5 text-muted-foreground">
          Promotional messages are separate from service alerts. Use helpful, indirect wording. Do
          not use direct sales language, invented health benefits or guaranteed insurance claims.
          Every campaign needs admin approval before sending. Only Members who opted in, chose the
          matching interest and have an active device receive it. Maximum two per week.
        </p>

        {error && (
          <Alert variant="destructive" role="alert" className="mt-4">
            <AlertDescription>{error}</AlertDescription>
          </Alert>
        )}

        <div className="mt-6 grid gap-6 lg:grid-cols-[0.9fr_1.1fr]">
          <section className="rounded-2xl border border-border bg-card p-5">
            <h2 className="flex items-center gap-2 text-[14px] font-bold">
              <Plus className="size-4" /> New promotional campaign
            </h2>
            <form className="mt-4 space-y-3" onSubmit={(event) => void submitNew(event)}>
              <div className="space-y-1.5">
                <Label htmlFor="promo-title">Title</Label>
                <Input
                  id="promo-title"
                  value={title}
                  onChange={(event) => setTitle(event.target.value)}
                  placeholder="A helpful health reminder"
                  maxLength={120}
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="promo-advertiser">Advertiser / provider name</Label>
                <Input
                  id="promo-advertiser"
                  value={advertiserName}
                  onChange={(event) => setAdvertiserName(event.target.value)}
                  placeholder="Provider shown when the user opens the content"
                  maxLength={100}
                />
              </div>
              <div className="space-y-1.5">
                <Label>Interest category</Label>
                <Select value={interest} onValueChange={(value) => setInterest(value as InterestKey)}>
                  <SelectTrigger className="w-full">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    {INTERESTS.map((item) => (
                      <SelectItem key={item.key} value={item.key}>
                        {item.label}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="promo-body">Message (indirect, helpful wording)</Label>
                <Textarea
                  id="promo-body"
                  rows={4}
                  value={body}
                  onChange={(event) => setBody(event.target.value)}
                  placeholder="Taking time for preventive health checks can help you stay informed about your health. Explore which packages are available near you."
                  maxLength={320}
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="promo-eligibility">Eligibility</Label>
                <Input
                  id="promo-eligibility"
                  value={eligibility}
                  onChange={(event) => setEligibility(event.target.value)}
                  maxLength={400}
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="promo-terms">Terms and conditions</Label>
                <Textarea
                  id="promo-terms"
                  rows={2}
                  value={terms}
                  onChange={(event) => setTerms(event.target.value)}
                  placeholder="Terms the provider applies. Mention that this is promotional content."
                  maxLength={600}
                />
              </div>
              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-1.5">
                  <Label htmlFor="promo-start">Start date</Label>
                  <Input
                    id="promo-start"
                    type="date"
                    value={startDate}
                    onChange={(event) => setStartDate(event.target.value)}
                  />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="promo-end">End date</Label>
                  <Input
                    id="promo-end"
                    type="date"
                    value={endDate}
                    onChange={(event) => setEndDate(event.target.value)}
                  />
                </div>
              </div>
              <Button type="submit" className="w-full gap-2" disabled={busy != null}>
                {busy === "create" ? <Loader2 className="size-4 animate-spin" /> : <Plus className="size-4" />}
                Save draft
              </Button>
            </form>
          </section>

          <section className="space-y-3">
            <h2 className="text-[14px] font-bold">Campaigns</h2>
            {campaigns === undefined ? (
              <div className="flex items-center gap-2 rounded-2xl border border-border bg-card p-5 text-[12px] text-muted-foreground">
                <Loader2 className="size-4 animate-spin" /> Loading campaigns…
              </div>
            ) : campaigns.length === 0 ? (
              <p className="rounded-2xl border border-dashed border-border bg-muted/20 px-4 py-8 text-center text-[12px] text-muted-foreground">
                No promotional campaigns yet.
              </p>
            ) : (
              campaigns.map((campaign) => {
                const id = campaign._id as Id<"promoPushCampaigns">;
                const statusTone =
                  campaign.status === "sent"
                    ? "bg-teal-50 text-teal-800 ring-teal-200"
                    : campaign.status === "approved"
                      ? "bg-sky-50 text-sky-800 ring-sky-200"
                      : campaign.status === "cancelled"
                        ? "bg-slate-100 text-slate-600 ring-slate-200"
                        : "bg-amber-50 text-amber-800 ring-amber-200";
                return (
                  <article key={String(id)} className="rounded-2xl border border-border bg-card p-4">
                    <div className="flex flex-wrap items-start justify-between gap-2">
                      <div>
                        <h3 className="text-[13px] font-bold">{campaign.title}</h3>
                        <p className="mt-0.5 text-[10.5px] text-muted-foreground">
                          {campaign.advertiserName} ·{" "}
                          {INTERESTS.find((item) => item.key === campaign.interest)?.label ??
                            campaign.interest}
                        </p>
                      </div>
                      <span
                        className={`rounded-full px-2.5 py-1 text-[9.5px] font-bold uppercase ring-1 ${statusTone}`}
                      >
                        {campaign.status}
                      </span>
                    </div>
                    <p className="mt-2 text-[11.5px] leading-5 text-muted-foreground">
                      {campaign.body}
                    </p>
                    <p className="mt-2 text-[10px] text-muted-foreground">
                      Window: {formatWhen(campaign.startAt)} – {formatWhen(campaign.endAt)} ·
                      Delivery attempts: {campaign.deliveryAttempts}
                    </p>
                    <div className="mt-3 flex flex-wrap gap-2 border-t border-border pt-3">
                      {campaign.status === "draft" && (
                        <Button
                          size="sm"
                          className="h-8 gap-1.5 text-[10.5px]"
                          disabled={busy != null}
                          onClick={() => void runAction(id, "approve")}
                        >
                          <CheckCircle2 className="size-3" /> Approve
                        </Button>
                      )}
                      {campaign.status === "approved" && (
                        <Button
                          size="sm"
                          className="h-8 gap-1.5 text-[10.5px]"
                          disabled={busy != null}
                          onClick={() => void runAction(id, "send")}
                        >
                          <Send className="size-3" /> Send to opted-in Members
                        </Button>
                      )}
                      {(campaign.status === "draft" || campaign.status === "approved") && (
                        <Button
                          size="sm"
                          variant="outline"
                          className="h-8 gap-1.5 text-[10.5px]"
                          disabled={busy != null}
                          onClick={() => void runAction(id, "cancel")}
                        >
                          <XCircle className="size-3" /> Cancel
                        </Button>
                      )}
                    </div>
                  </article>
                );
              })
            )}
          </section>
        </div>
      </div>
    </main>
  );
}
