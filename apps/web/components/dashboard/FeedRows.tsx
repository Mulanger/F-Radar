import { groupFeedRows, type OverviewFeedRow } from '@/lib/view-models/overview';
import { FeedCard, type FeedCardsProps } from './FeedCard';

/**
 * The feed as cards: one per event, with every property it reaches in the chosen group
 * (docs/plans/skalning.md, Fas 2 / S-04; docs/plans/handelseflode-granskning.md, Fas 1). The same
 * card on the overview, on Larm, on a computer and on a phone.
 */
export function FeedRows({ feed, groups, ...props }: FeedCardsProps & { groups?: OverviewFeedRow[][] }) {
  return (groups ?? groupFeedRows(feed)).map((rows) => <FeedCard key={rows[0]!.eventGroupKey ?? rows[0]!.rowKey} rows={rows} {...props} />);
}
