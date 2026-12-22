import { api } from "@/convex/_generated/api";
import type { Id } from "@/convex/_generated/dataModel";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { FAMILY_RELATIONS, type FamilyRelation } from "@/lib/family";
import { friendlyError } from "@/lib/utils";
import { useMutation, useQuery } from "convex/react";
import {
  ArrowRight,
  Check,
  Copy,
  GitBranch,
  Loader2,
  Lock,
  ShieldCheck,
  Trash2,
  UserPlus,
  Users,
  X,
} from "lucide-react";
import { useState } from "react";
import { toast } from "sonner";
import { FamilyTreeChart } from "./FamilyTreeChart";

/**
 * Centered "Connect with family" panel for the member dashboard. Shows the
 * donor/LifeLink ID form, relation picker and the live family tree chart.
 */
export function FamilyConnectCard({
  onOpenFamily,
}: {
  onOpenFamily?: () => void;
}) {
  const family = useQuery(api.family.myFamily);
  const addMember = useMutation(api.family.addFamilyMember);
  const respond = useMutation(api.family.respondFamilyRequest);
  const removeConnection = useMutation(api.family.removeFamilyConnection);
  const [linkId, setLinkId] = useState("");
  const [relation, setRelation] = useState<FamilyRelation>("mother");
  const [adding, setAdding] = useState(false);
  const [busyId, setBusyId] = useState<string | null>(null);

  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    setAdding(true);
    try {
      const result = await addMember({ lifeLinkId: linkId.trim(), relation });
      toast.success(`Family request sent to ${result.memberName}`, {
        description:
          "They must accept it to join your family tree. Bills and reports stay private until an info request is accepted.",
      });
      setLinkId("");
    } catch (error) {
      toast.error("Could not send the family request", { description: friendlyError(error) });
    } finally {
      setAdding(false);
    }
  };

  const answer = async (connectionId: string, accept: boolean) => {
    setBusyId(connectionId);
    try {
      await respond({ connectionId: connectionId as Id<"familyConnections">, accept });
      toast.success(accept ? "Family connection accepted" : "Family request declined");
    } catch (error) {
      toast.error("Could not answer the request", { description: friendlyError(error) });
    } finally {
      setBusyId(null);
    }
  };

  const cancel = async (connectionId: string) => {
    setBusyId(connectionId);
    try {
      await removeConnection({ connectionId: connectionId as Id<"familyConnections"> });
      toast.success("Family request cancelled");
    } catch (error) {
      toast.error("Could not cancel the request", { description: friendlyError(error) });
    } finally {
      setBusyId(null);
    }
  };

  const myId = family?.me.lifeLinkId ?? family?.me.donorId ?? "";
  const copyId = () => {
    if (!myId) return;
    navigator.clipboard?.writeText(myId).catch(() => {});
    toast.success("Your LifeLink ID copied");
  };

  const nodeCount = family?.tree.nodes.length ?? 0;

  return (
    <section className="relative overflow-hidden rounded-3xl border border-primary/20 bg-card p-4 sm:p-6">
      <div
        aria-hidden
        className="pointer-events-none absolute -right-20 -top-24 size-64 rounded-full bg-primary/[0.07] blur-2xl"
      />
      <div
        aria-hidden
        className="pointer-events-none absolute -bottom-24 -left-16 size-56 rounded-full bg-primary/[0.05] blur-2xl"
      />

      <div className="relative mx-auto max-w-2xl text-center">
        <span className="mx-auto flex size-11 items-center justify-center rounded-2xl bg-primary/10 text-primary">
          <Users className="size-5" />
        </span>
        <p className="mt-2.5 text-[10px] font-bold uppercase tracking-[0.2em] text-primary">
          Family connect & family tree
        </p>
        <h2 className="mt-1 font-display text-xl font-extrabold sm:text-2xl">
          Connect with your family
        </h2>
        <p className="mx-auto mt-1.5 max-w-xl text-[11.5px] leading-5 text-muted-foreground">
          Add your mother, father, son, daughter, grandfather, grandmother, husband, wife and more
          by their member ID or LifeLink ID. Connected family appears in your family tree.
          Grandparents and grandchildren connect automatically through parents. Bills and reports
          stay private until you accept an info request.
        </p>
      </div>

      <form
        className="relative mx-auto mt-4 grid max-w-2xl gap-2.5 text-left sm:grid-cols-[minmax(0,1fr)_180px_auto] sm:items-end"
        onSubmit={(event) => void submit(event)}
      >
        <div className="min-w-0 space-y-1.5">
          <Label htmlFor="overview-family-id">Family member&apos;s member ID / LifeLink ID</Label>
          <Input
            id="overview-family-id"
            className="uppercase"
            placeholder="LL-D-0001"
            value={linkId}
            onChange={(event) => setLinkId(event.target.value.toUpperCase())}
          />
        </div>
        <div className="min-w-0 space-y-1.5">
          <Label htmlFor="overview-family-relation">They are my</Label>
          <select
            id="overview-family-relation"
            className="h-9 w-full rounded-lg border border-border bg-background px-2 text-[12px] outline-none focus-visible:ring-2 focus-visible:ring-ring/40"
            value={relation}
            onChange={(event) => setRelation(event.target.value as FamilyRelation)}
          >
            {FAMILY_RELATIONS.map((item) => (
              <option key={item.value} value={item.value}>
                {item.label}
              </option>
            ))}
          </select>
        </div>
        <Button
          type="submit"
          className="h-9 gap-1.5 text-[12px]"
          disabled={adding || linkId.trim().length < 3}
        >
          {adding ? (
            <Loader2 className="size-3.5 animate-spin" />
          ) : (
            <UserPlus className="size-3.5" />
          )}
          Connect family
        </Button>
      </form>

      {family === undefined ? (
        <div className="relative mt-5 flex items-center justify-center gap-2 py-4 text-[11.5px] text-muted-foreground">
          <Loader2 className="size-3.5 animate-spin" /> Loading your family tree…
        </div>
      ) : (
        <div className="relative mx-auto mt-5 max-w-3xl">
          {family.incoming.length > 0 && (
            <div className="mb-3 space-y-1.5">
              {family.incoming.map((row) => (
                <div
                  key={row.connectionId}
                  className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-primary/30 bg-primary/[0.04] px-3 py-2 text-left text-[11.5px]"
                >
                  <span className="min-w-0">
                    <span className="font-semibold">{row.name}</span> ({row.lifeLinkId}) wants to
                    connect you as their {row.relationLabel}.
                  </span>
                  <span className="flex shrink-0 gap-1.5">
                    <Button
                      type="button"
                      size="sm"
                      className="h-7 gap-1 text-[10.5px]"
                      disabled={busyId === row.connectionId}
                      onClick={() => void answer(row.connectionId, true)}
                    >
                      <Check className="size-3" /> Accept
                    </Button>
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      className="h-7 gap-1 text-[10.5px]"
                      disabled={busyId === row.connectionId}
                      onClick={() => void answer(row.connectionId, false)}
                    >
                      <X className="size-3" /> Decline
                    </Button>
                  </span>
                </div>
              ))}
            </div>
          )}

          {family.outgoing.length > 0 && (
            <div className="mb-3 flex flex-wrap gap-1.5">
              {family.outgoing.map((row) => (
                <span
                  key={row.connectionId}
                  className="inline-flex items-center gap-1.5 rounded-full border border-border bg-background px-2.5 py-1 text-[10.5px] text-muted-foreground"
                >
                  Waiting for {row.name} ({row.relationLabel})
                  <button
                    type="button"
                    aria-label={`Cancel request to ${row.name}`}
                    className="text-destructive hover:opacity-70"
                    disabled={busyId === row.connectionId}
                    onClick={() => void cancel(row.connectionId)}
                  >
                    <Trash2 className="size-3" />
                  </button>
                </span>
              ))}
            </div>
          )}

          {family.infoRequests.incoming.length > 0 && (
            <div className="mb-3 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-primary/25 bg-primary/[0.05] px-3 py-2 text-left text-[11px]">
              <span className="flex items-start gap-1.5">
                <Lock className="mt-0.5 size-3.5 shrink-0 text-primary" />
                <span>
                  <span className="font-semibold">
                    {family.infoRequests.incoming.length} info request
                    {family.infoRequests.incoming.length === 1 ? "" : "s"}
                  </span>{" "}
                  waiting. Your bills and reports stay private until you accept.
                </span>
              </span>
              {onOpenFamily && (
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  className="h-7 gap-1 text-[10.5px]"
                  onClick={onOpenFamily}
                >
                  Review request <ArrowRight className="size-3" />
                </Button>
              )}
            </div>
          )}

          <div className="flex flex-wrap items-center justify-between gap-2">
            <h3 className="flex items-center gap-1.5 text-[12.5px] font-bold">
              <GitBranch className="size-3.5 text-primary" /> Your family tree
            </h3>
            {myId && (
              <button
                type="button"
                onClick={copyId}
                className="inline-flex items-center gap-1.5 rounded-full border border-border bg-background px-2.5 py-1 font-mono text-[10px] font-semibold text-muted-foreground transition-colors hover:bg-muted hover:text-foreground"
                title="Copy your LifeLink ID"
              >
                Your ID: {myId} <Copy className="size-3" />
              </button>
            )}
          </div>

          <div className="mt-2">
            <FamilyTreeChart nodes={family.tree.nodes} edges={family.tree.edges} />
          </div>

          {nodeCount <= 1 ? (
            <p className="mt-3 rounded-xl border border-dashed border-border bg-muted/20 px-3 py-3 text-center text-[11px] text-muted-foreground">
              No family member in your tree yet. Add one above with their member ID or LifeLink ID.
            </p>
          ) : (
            <p className="mt-3 flex items-start gap-1.5 text-[10.5px] leading-5 text-muted-foreground">
              <ShieldCheck className="mt-0.5 size-3.5 shrink-0 text-primary" />
              Example: if a grandfather connects his son/daughter, and that son/daughter connects
              their son/daughter, the grandparent and grandchild are linked automatically (dashed
              line). Open a person to send an info request. They must accept it before you can see
              their bills and reports.
            </p>
          )}

          {onOpenFamily && (
            <div className="mt-3 flex justify-center">
              <Button
                type="button"
                variant="outline"
                size="sm"
                className="h-8 gap-1.5 text-[11px]"
                onClick={onOpenFamily}
              >
                Open Family & bills <ArrowRight className="size-3.5" />
              </Button>
            </div>
          )}
        </div>
      )}
    </section>
  );
}
