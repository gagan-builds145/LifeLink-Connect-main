import { api } from "@/convex/_generated/api";
import { Badge } from "@/components/ui/badge";
import { formatDate } from "@/lib/blood";
import { useQuery } from "convex/react";
import { Award, Loader2, Tag, Trophy } from "lucide-react";

/** Recent verified hospital achievements with the people tagged by ID. */
export function HospitalAchievements() {
  const achievements = useQuery(api.achievements.recentAchievements, { limit: 3 });

  if (achievements === undefined) {
    return (
      <div className="flex items-center gap-2 rounded-2xl border border-border bg-card p-4 text-[11.5px] text-muted-foreground">
        <Loader2 className="size-3.5 animate-spin" /> Loading hospital achievements…
      </div>
    );
  }
  if (achievements.length === 0) return null;

  return (
    <section className="rounded-2xl border border-border bg-card p-4 sm:p-5">
      <div className="flex items-start gap-2.5">
        <span className="flex size-9 shrink-0 items-center justify-center rounded-xl bg-amber-100 text-amber-700">
          <Trophy className="size-4.5" />
        </span>
        <div>
          <h2 className="flex items-center gap-1.5 text-[13.5px] font-bold">
            Hospital achievements <Award className="size-3.5 text-amber-600" />
          </h2>
          <p className="text-[10.5px] leading-5 text-muted-foreground">
            Achievements uploaded by hospital admins and reception desks, with people tagged by
            their own IDs.
          </p>
        </div>
      </div>

      <div className="mt-3 grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
        {achievements.map((row) => (
          <article
            key={row._id}
            className="flex min-w-0 flex-col overflow-hidden rounded-xl border border-border bg-background"
          >
            {row.imageUrl ? (
              <img
                src={row.imageUrl}
                alt={`${row.title} achievement photo`}
                className="h-36 w-full object-cover"
                loading="lazy"
              />
            ) : (
              <div className="flex h-20 items-center justify-center bg-gradient-to-br from-amber-100 to-amber-50 text-amber-700">
                <Trophy className="size-7" />
              </div>
            )}
            <div className="flex min-w-0 flex-1 flex-col p-3">
              <p className="text-[10px] font-bold uppercase tracking-[0.1em] text-primary">
                {row.organizationName}
              </p>
              <h3 className="mt-0.5 text-[12.5px] font-bold leading-5">{row.title}</h3>
              <p className="mt-1 text-[11px] leading-5 text-muted-foreground">{row.description}</p>
              {row.achievedOn && (
                <p className="mt-1.5 text-[10px] text-muted-foreground">
                  {formatDate(row.achievedOn)}
                </p>
              )}
              {row.tags.length > 0 && (
                <div className="mt-2 flex flex-wrap gap-1">
                  {row.tags.map((tag) => (
                    <Badge
                      key={`${row._id}-${tag.id}`}
                      variant="secondary"
                      className="max-w-full gap-1 truncate text-[9.5px]"
                      title={`${tag.name} · ${tag.label} · ${tag.id}`}
                    >
                      <Tag className="size-2.5 shrink-0" />
                      <span className="truncate">
                        {tag.name} · {tag.label} · {tag.id}
                      </span>
                    </Badge>
                  ))}
                </div>
              )}
            </div>
          </article>
        ))}
      </div>
    </section>
  );
}
