import { api } from "@/convex/_generated/api";
import { cn } from "@/lib/utils";
import type { FunctionReturnType } from "convex/server";
import { Clock3, Eye, Lock } from "lucide-react";

type FamilyData = NonNullable<FunctionReturnType<typeof api.family.myFamily>>;
export type FamilyTreeNodeView = FamilyData["tree"]["nodes"][number];
export type FamilyTreeEdgeView = FamilyData["tree"]["edges"][number];

const TIER_ORDER = [-2, -1, 0, 1, 2] as const;
const TIER_LABELS: Record<number, string> = {
  [-2]: "Grandparents",
  [-1]: "Parents",
  [0]: "You · partner · siblings",
  [1]: "Children",
  [2]: "Grandchildren",
};

const CARD_W = 142;
const CARD_H = 74;
const ROW_H = 118;

function normalizedTier(tier: number) {
  return TIER_ORDER.includes(tier as (typeof TIER_ORDER)[number]) ? tier : 0;
}

function orderRow(nodes: FamilyTreeNodeView[]) {
  const me = nodes.find((node) => node.isMe);
  const others = nodes
    .filter((node) => !node.isMe)
    .sort(
      (a, b) =>
        Number(a.auto) - Number(b.auto) || a.name.localeCompare(b.name),
    );
  if (!me) return others;
  const at = Math.floor(others.length / 2);
  return [...others.slice(0, at), me, ...others.slice(at)];
}

/**
 * Family tree chart. Solid lines are accepted family links. Dashed amber lines
 * are automatic grandparent <-> grandchild links found through parents.
 */
export function FamilyTreeChart({
  nodes,
  edges,
  selectedUserId,
  onSelect,
}: {
  nodes: FamilyTreeNodeView[];
  edges: FamilyTreeEdgeView[];
  selectedUserId?: string | null;
  onSelect?: (node: FamilyTreeNodeView) => void;
}) {
  const tiers = TIER_ORDER.filter((tier) =>
    nodes.some((node) => normalizedTier(node.tier) === tier),
  );
  const rowNodes = new Map<number, FamilyTreeNodeView[]>();
  for (const tier of tiers) {
    rowNodes.set(
      tier,
      orderRow(nodes.filter((node) => normalizedTier(node.tier) === tier)),
    );
  }
  const maxPerRow = Math.max(
    1,
    ...tiers.map((tier) => rowNodes.get(tier)?.length ?? 0),
  );
  const width = maxPerRow <= 2 ? 330 : maxPerRow * 168 + 24;
  const height = Math.max(1, tiers.length) * ROW_H + 10;

  const positions = new Map<string, { x: number; y: number; tier: number }>();
  for (const tier of tiers) {
    const row = rowNodes.get(tier) ?? [];
    const rowIndex = tiers.indexOf(tier);
    const y = rowIndex * ROW_H + 58;
    row.forEach((node, index) => {
      const x = (width * (index + 0.5)) / row.length;
      positions.set(String(node.userId), { x, y, tier });
    });
  }

  return (
    <div className="min-w-0">
      <div className="overflow-x-auto rounded-xl border border-border bg-muted/20 p-1 sm:p-2">
        <div
          className="relative mx-auto"
          style={{ width, height, minWidth: maxPerRow <= 2 ? undefined : width }}
        >
          <svg
            aria-hidden
            className="pointer-events-none absolute inset-0"
            width={width}
            height={height}
            viewBox={`0 0 ${width} ${height}`}
          >
            {edges.map((edge, index) => {
              const from = positions.get(String(edge.from));
              const to = positions.get(String(edge.to));
              if (!from || !to) return null;
              const auto = edge.kind === "auto";
              const sameRow = from.tier === to.tier;
              const d = sameRow
                ? `M ${from.x} ${from.y + CARD_H / 2 - 2} C ${from.x} ${from.y + 54}, ${to.x} ${to.y + 54}, ${to.x} ${to.y + CARD_H / 2 - 2}`
                : `M ${from.x} ${from.y} C ${from.x} ${(from.y + to.y) / 2}, ${to.x} ${(from.y + to.y) / 2}, ${to.x} ${to.y}`;
              return (
                <path
                  key={`${edge.from}-${edge.to}-${edge.kind}-${index}`}
                  d={d}
                  fill="none"
                  stroke={auto ? "#d97706" : "var(--primary)"}
                  strokeWidth={auto ? 1.7 : 1.5}
                  strokeDasharray={auto ? "5 4" : undefined}
                  strokeLinecap="round"
                  opacity={auto ? 0.9 : 0.55}
                />
              );
            })}
          </svg>

          {tiers.map((tier, rowIndex) => (
            <span
              key={tier}
              className="absolute left-1.5 top-0 text-[8px] font-bold uppercase tracking-[0.12em] text-muted-foreground/70"
              style={{ top: rowIndex * ROW_H + 3 }}
            >
              {TIER_LABELS[tier]}
            </span>
          ))}

          {tiers.flatMap((tier) =>
            (rowNodes.get(tier) ?? []).map((node) => {
              const pos = positions.get(String(node.userId));
              if (!pos) return null;
              const isSelected = selectedUserId === String(node.userId);
              const clickable = !node.isMe && Boolean(onSelect);
              return (
                <button
                  key={node.userId}
                  type="button"
                  disabled={!clickable}
                  onClick={() => onSelect?.(node)}
                  title={
                    node.isMe
                      ? "You"
                      : `${node.name} · ${node.relationLabel}${node.auto ? " (automatic link through parents)" : ""}`
                  }
                  className={cn(
                    "absolute flex flex-col justify-center gap-0.5 overflow-hidden rounded-xl border px-2 py-1.5 text-left transition-colors",
                    node.isMe
                      ? "border-primary bg-primary text-primary-foreground shadow-sm"
                      : node.auto
                        ? "border-dashed border-amber-400 bg-amber-50/80 text-foreground dark:bg-amber-950/25"
                        : "border-border bg-background text-foreground",
                    clickable && "cursor-pointer hover:border-primary/50 hover:shadow-sm",
                    isSelected && !node.isMe && "ring-2 ring-primary/40",
                  )}
                  style={{
                    left: pos.x - CARD_W / 2,
                    top: pos.y - CARD_H / 2,
                    width: CARD_W,
                    height: CARD_H,
                  }}
                >
                  <span className="flex items-center gap-1">
                    <span className="truncate text-[11px] font-bold leading-4">
                      {node.isMe ? "You" : node.name}
                    </span>
                    {!node.isMe &&
                      (node.infoAccess === "granted" ? (
                        <Eye
                          className="ml-auto size-3 shrink-0 text-emerald-600"
                          aria-label="You can see their information"
                        />
                      ) : node.infoAccess === "pending" ? (
                        <Clock3
                          className="ml-auto size-3 shrink-0 text-muted-foreground"
                          aria-label="Information request pending"
                        />
                      ) : node.incomingRequestId ? (
                        <Lock
                          className="ml-auto size-3 shrink-0 text-primary"
                          aria-label="Wants to see your information"
                        />
                      ) : null)}
                  </span>
                  <span className="flex items-center gap-1">
                    <span
                      className={cn(
                        "truncate text-[9.5px] font-semibold",
                        node.isMe ? "text-primary-foreground/80" : "text-primary",
                      )}
                    >
                      {node.relationLabel}
                    </span>
                    {node.auto && (
                      <span className="ml-auto rounded-full bg-amber-100 px-1.5 text-[8px] font-bold uppercase tracking-wide text-amber-800">
                        Auto
                      </span>
                    )}
                  </span>
                  <span
                    className={cn(
                      "truncate font-mono text-[8.5px]",
                      node.isMe ? "text-primary-foreground/70" : "text-muted-foreground",
                    )}
                  >
                    {node.lifeLinkId}
                  </span>
                </button>
              );
            }),
          )}
        </div>
      </div>

      <div className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-1 text-[10px] text-muted-foreground">
        <span className="inline-flex items-center gap-1.5">
          <span aria-hidden className="h-0.5 w-4 rounded bg-primary/60" /> Connected
        </span>
        <span className="inline-flex items-center gap-1.5">
          <span
            aria-hidden
            className="h-0.5 w-4 rounded border-t-2 border-dashed border-amber-500"
          />
          Auto through parents
        </span>
        <span className="inline-flex items-center gap-1.5">
          <Eye className="size-3 text-emerald-600" /> Info access accepted
        </span>
        <span className="inline-flex items-center gap-1.5">
          <Lock className="size-3 text-primary" /> Wants to see your info
        </span>
      </div>
    </div>
  );
}
