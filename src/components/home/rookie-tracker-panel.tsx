import { RookieTrackerBoard } from "@/components/home/rookie-tracker-board";
import { SectionFrame } from "@/components/layout/section-frame";
import { SectionLink } from "@/components/ui/section-link";
import { getHomeRookieTracker } from "@/data/queries/home-rookie-tracker";
import { type } from "@/lib/design-system";
import { cn } from "@/lib/utils";

/**
 * Current draft-class race on the homepage.
 * Bundled draft-night + season-table bake only (no live ESPN on the home path).
 *
 * Section surfaces: title on the canvas; interactive metric chips + ranked list
 * sit in the body surface (decideSectionSurface: interactive + dense-board).
 */
export async function RookieTrackerPanel() {
  const model = await getHomeRookieTracker();

  const actions = model.rows.length ? (
    <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
      <SectionLink href={model.raceHref}>Full race</SectionLink>
      <SectionLink href={model.exploreHref}>Full class</SectionLink>
    </div>
  ) : null;

  if (!model.rows.length) {
    return (
      <SectionFrame
        aria-label="Rookie race"
        title="Rookie race"
        description={`The ${model.draftYear} draft class is not in the bake yet.`}
        density="supporting"
      >
        <p className={cn(type.bodySm, "text-muted-foreground")}>
          Lines show up once the class lands in the season tables.
        </p>
      </SectionFrame>
    );
  }

  const description =
    model.withGames > 0
      ? `${model.draftYear} class · ${model.season}. Blank means missing, not 0.`
      : `${model.draftYear} class · ${model.season}. Lines show up after tip.`;

  return (
    <SectionFrame
      aria-label="Rookie race"
      title="Rookie race"
      description={description}
      actions={actions}
      bodySurface
      density="supporting"
      bodyClassName="flex flex-col gap-3"
    >
      <RookieTrackerBoard model={model} />
    </SectionFrame>
  );
}
