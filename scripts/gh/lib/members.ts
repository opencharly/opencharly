/**
 * members.ts — the hives' threads: one GitHub Discussion per hive, titled `hive:<value>`, where
 * its members post their STATUS (HOP.md section 2, HIVE.md).
 *
 * Reading is REST, conditional like every read (`answers.ts`). REST cannot open a discussion or
 * write on one, so those two go through GraphQL.
 */
import { HIVE, type Member, type Post, liveMembers, toPosts, utcEpoch } from "./hop.ts";
import { GhError, ghJson } from "./github.ts";
import { type ReadOptions, epochOf, inLanes, loginOf, restList } from "./thread.ts";

/** The repository whose discussions are the hives' threads (HOP.cue `profile.status.repository`). */
export const HIVES_REPO = "opencharly/opencharly";
/** The category a hive's discussion is opened in (HOP.cue `profile.status.category`). */
export const HIVES_CATEGORY = "General";

/** A hive's discussion. */
export interface HiveThread {
  hive: string;
  number: number;
  id: string;
  url: string;
}

/** Every hive's discussion. Of two with one title, the lowest number is the hive's. */
export async function hiveThreads(opts: ReadOptions = {}): Promise<HiveThread[]> {
  const byHive = new Map<string, HiveThread>();
  for (const d of await restList(`/repos/${HIVES_REPO}/discussions`, opts)) {
    if (!HIVE.test(d.title)) continue;
    const kept = byHive.get(d.title);
    if (!kept || d.number < kept.number) byHive.set(d.title, { hive: d.title, number: d.number, id: d.node_id, url: d.html_url });
  }
  return [...byHive.values()];
}

/** The messages of a hive's discussion in time order. A reply inside a comment's thread is none. */
export async function hivePosts(thread: HiveThread, opts: ReadOptions = {}): Promise<Post[]> {
  const rows = await restList(`/repos/${HIVES_REPO}/discussions/${thread.number}/comments`, opts);
  const top = rows
    .filter((c) => !c.parent_id)
    .map((c) => ({ id: String(c.id), createdEpoch: epochOf(c.created_at), login: loginOf(c.user), body: String(c.body ?? "") }))
    .sort((a, b) => a.createdEpoch - b.createdEpoch || Number(a.id) - Number(b.id));
  return toPosts(top);
}

/** The members of one hive now; none when it has no discussion. */
export async function membersOf(hive: string, nowEpoch: number, opts: ReadOptions = {}): Promise<{ thread: HiveThread | null; members: Member[] }> {
  const thread = (await hiveThreads(opts)).find((t) => t.hive === hive) ?? null;
  return { thread, members: thread ? liveMembers(await hivePosts(thread, opts), hive, nowEpoch) : [] };
}

/** The session's own `available` STATUS that ends last, in any hive, or null when it has none. */
export async function availableAs(slug: string, nowEpoch: number, opts: ReadOptions = {}): Promise<Member | null> {
  const lists = await inLanes(await hiveThreads(opts), async (t) => liveMembers(await hivePosts(t, opts), t.hive, nowEpoch));
  const mine = lists.flat().filter((m) => m.slug === slug && m.stance === "available");
  return mine.sort((a, b) => b.until.localeCompare(a.until))[0] ?? null;
}

/**
 * How long a watch may last, and whether the STATUS of a free session is what ends it. With threads to
 * watch only `timeoutSec` does. With none it lasts until that STATUS ends, or for `timeoutSec` when that is shorter. A STATUS that ended meanwhile leaves one second, because 0 is no limit.
 */
export function freeWait(m: Member | null, idle: boolean, timeoutSec: number, nowEpoch: number): { sec: number; ends: boolean } {
  if (!m || !idle) return { sec: timeoutSec, ends: false };
  const left = Math.max(1, utcEpoch(m.until) - nowEpoch);
  return timeoutSec && timeoutSec < left ? { sec: timeoutSec, ends: false } : { sec: left, ends: true };
}

/** One GraphQL request. GitHub answers a refusal with 200 and `errors`, so those are the failure. */
async function mutate(query: string, variables: Record<string, string>): Promise<any> {
  const res = await ghJson<{ data?: any; errors?: Array<{ message: string }> }>("/graphql", { method: "POST", body: { query, variables } });
  if (res.errors?.length || !res.data) throw new GhError(200, `POST /graphql → ${(res.errors ?? []).map((e) => e.message).join("; ") || "no data"}`);
  return res.data;
}

/** Open the discussion of a hive that has none. */
export async function openHive(hive: string): Promise<HiveThread> {
  const [owner, name] = HIVES_REPO.split("/");
  const { repository } = await mutate(
    "query($owner:String!,$name:String!){repository(owner:$owner,name:$name){id discussionCategories(first:50){nodes{id name}}}}",
    { owner, name },
  );
  const category = repository.discussionCategories.nodes.find((c: any) => c.name === HIVES_CATEGORY);
  if (!category) throw new GhError(404, `${HIVES_REPO} has no discussion category '${HIVES_CATEGORY}'`);
  const body = `The members of \`${hive}\` post their \`STATUS\` here ([HOP](https://github.com/${HIVES_REPO}/blob/main/HOP.md), [HIVE](https://github.com/${HIVES_REPO}/blob/main/HIVE.md)). Questions and work belong on issues.`;
  const { createDiscussion } = await mutate(
    "mutation($repo:ID!,$category:ID!,$title:String!,$body:String!){createDiscussion(input:{repositoryId:$repo,categoryId:$category,title:$title,body:$body}){discussion{number id url}}}",
    { repo: repository.id, category: category.id, title: hive, body },
  );
  return { hive, ...createDiscussion.discussion };
}

/** Post a message on a hive's discussion; returns its URL. */
export async function postOnHive(thread: HiveThread, body: string): Promise<string> {
  const { addDiscussionComment } = await mutate(
    "mutation($id:ID!,$body:String!){addDiscussionComment(input:{discussionId:$id,body:$body}){comment{url}}}",
    { id: thread.id, body },
  );
  return addDiscussionComment.comment.url;
}
