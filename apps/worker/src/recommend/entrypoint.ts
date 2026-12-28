/**
 * `Recommender`: RPC entrypoint for the Workers AI steps: the two of the recommended sort (TID-067,
 * ADR 0018) and the tag step (TID-077, ADR 0021). Like `FeedRefresher`, each call is its own invocation with its own CPU budget, so the
 * dispatcher and maintenance crons stay as small as before. Without the AI binding both steps do
 * nothing. A failure is logged as counts only and never reaches the caller as an exception.
 */
import { WorkerEntrypoint } from 'cloudflare:workers';
import type { Env } from '../../env';
import { Db } from '../db';
import { runEmbedPending, workersAiEmbedder, type EmbedSummary } from './embed';
import { runGroupEntries, type GroupSummary } from './group';
import { runHeadEvents, type HeadingSummary } from './heading';
import { runProfiles, type ProfileSummary } from './profile';
import { runTagPending, workersAiTagger, type TagSummary, type TagTrigger } from './tag';

export class Recommender extends WorkerEntrypoint<Env> {
  async embedPending(): Promise<EmbedSummary | null> {
    if (!this.env.AI) return null;
    try {
      const summary = await runEmbedPending({
        db: new Db(this.env.DB),
        embedder: workersAiEmbedder(this.env.AI),
        clock: () => Date.now(),
      });
      if (summary.embedded > 0 || summary.stopped === 'ai_error') {
        console.log(JSON.stringify({ event: 'embed_pending', ...summary, ids: undefined }));
      }
      return summary;
    } catch {
      console.warn(JSON.stringify({ level: 'warn', event: 'embed_pending_failed' }));
      return null;
    }
  }

  /**
   * The story grouping step (TID-086, ADR 0024): labels up to `GROUP_CHUNK` just-embedded entries against the
   * recent embedded ones. No AI call. Logs one counts-only `story_group` line; a failure is logged and the
   * entries stay unlabelled (plain rows). Never throws to the caller.
   */
  async groupEntries(
    ids: number[],
    options: { eventsOnly?: boolean } = {},
  ): Promise<GroupSummary | null> {
    try {
      const summary = await runGroupEntries(
        { db: new Db(this.env.DB), eventsOnly: options.eventsOnly === true },
        ids,
      );
      console.log(JSON.stringify({ event: 'story_group', ...summary }));
      return summary;
    } catch {
      console.warn(
        JSON.stringify({ level: 'warn', event: 'story_group_failed', entries: ids.length }),
      );
      return null;
    }
  }

  /**
   * Developing-story headings (TID-089, ADR 0026): writes up to 3 due headings with Workers AI, in its own
   * invocation. Without the binding it does nothing (readers then show a title of their own). Counts only in
   * the log.
   */
  async headEvents(): Promise<HeadingSummary | null> {
    if (!this.env.AI) return null;
    try {
      const summary = await runHeadEvents({
        db: new Db(this.env.DB),
        tagger: workersAiTagger(this.env.AI),
        clock: () => Date.now(),
      });
      console.log(JSON.stringify({ event: 'story_heading', ...summary }));
      return summary;
    } catch {
      console.warn(JSON.stringify({ level: 'warn', event: 'story_heading_failed' }));
      return null;
    }
  }

  /**
   * The tag step (TID-077; prompt runs TID-087). `trigger` says why it runs: the gate (`prompt`), the hourly
   * minute (`sweep`, the default) or a flagged backlog. Logs one counts-only `embed_tag` line; never stores
   * or logs model text.
   */
  async tagPending(trigger: TagTrigger = 'sweep'): Promise<TagSummary | null> {
    if (!this.env.AI) return null;
    try {
      const summary = await runTagPending({
        db: new Db(this.env.DB),
        tagger: workersAiTagger(this.env.AI),
        embedder: workersAiEmbedder(this.env.AI),
        clock: () => Date.now(),
        trigger,
      });
      console.log(JSON.stringify({ event: 'embed_tag', ...summary }));
      return summary;
    } catch {
      console.warn(JSON.stringify({ level: 'warn', event: 'embed_tag_failed' }));
      return null;
    }
  }

  async buildProfiles(): Promise<ProfileSummary | null> {
    try {
      const summary = await runProfiles({
        db: new Db(this.env.DB),
        embedder: this.env.AI ? workersAiEmbedder(this.env.AI) : null,
        clock: () => Date.now(),
      });
      console.log(JSON.stringify({ event: 'profiles', ...summary }));
      return summary;
    } catch {
      console.warn(JSON.stringify({ level: 'warn', event: 'profiles_failed' }));
      return null;
    }
  }
}
