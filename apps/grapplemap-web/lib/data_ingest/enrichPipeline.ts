import crypto from 'node:crypto';
import { and, desc, eq, inArray, sql } from 'drizzle-orm';
import { load } from 'cheerio';
import { gyms } from './schema';
import { gymFieldEvidence, gymReviewItems, gymSourcePages } from './enrichment-schema';
import { getIngestDb } from './drizzle';
import { createHttpFetcher } from './fetcher';

const KEYWORDS = ['timetable','schedule','classes','class','pricing','membership','contact','beginner','beginners','fundamentals','faq','kids','women','trial','drop-in','open mat'];
const SAFE_AUTO_FIELDS = new Set(['contact_email','phone','instagram','timetable_url','pricing_url','contact_url']);
const REVIEW_FIELDS = new Set(['beginner_classes','trial_available','gi_classes','nogi_classes','kids_classes','women_classes','drop_in_allowed','open_mat']);

const hash = (text: string) => crypto.createHash('sha256').update(text).digest('hex');
const clean = (html: string) => load(html).text().replace(/\s+/g, ' ').trim();
const detectPageType = (url: string) => KEYWORDS.find((k) => url.toLowerCase().includes(k.replace(' ',''))) ?? 'unknown';

export function rankUrls(baseUrl: string, urls: string[]) {
  return [...new Set(urls)]
    .filter((url) => url.startsWith(baseUrl))
    .sort((a, b) => scoreUrl(b) - scoreUrl(a));
}

function scoreUrl(url: string) { return KEYWORDS.reduce((n, k) => n + (url.toLowerCase().includes(k.replace(' ','')) ? 2 : 0), 0); }

export function deterministicExtract(text: string, sourceUrl: string, contentHash: string) {
  const mk = (fieldName: string, value: string, confidence: number, evidenceText: string) => ({ fieldName, value, confidenceBps: Math.round(confidence*1000), sourceUrl, evidenceText, extractionMethod: 'deterministic', contentHash, reason: 'regex/keyword match' });
  const rows: Array<any> = [];
  const email = text.match(/[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/i)?.[0];
  if (email) rows.push(mk('contact_email', email, 0.92, email));
  const phone = text.match(/(?:(?:\+?44\s?(?:\(0\))?)|0)(?:[\s.-]?\d){9,11}/)?.[0];
  if (phone) rows.push(mk('phone', phone, 0.8, phone));
  const insta = text.match(/https?:\/\/(?:www\.)?instagram\.com\/[\w._-]+/i)?.[0];
  if (insta) rows.push(mk('instagram', insta, 0.9, insta));
  for (const token of ['beginner','fundamentals','kids','women','trial','drop-in','open mat','no-gi','gi']) {
    if (text.toLowerCase().includes(token)) rows.push(mk(token.replace(/[- ]/g,'_') + (token==='gi'||token==='no-gi'?'_classes':''), 'yes', 0.7, token));
  }
  return rows;
}

export async function runGymEnrichment(opts: { gymIds?: string[]; limit?: number; maxPages: number; dryRun?: boolean; skipLlm?: boolean; forceLlm?: boolean; staleOnly?: boolean; }) {
  const db = getIngestDb();
  const fetcher = createHttpFetcher();
  let gymsQuery = db.select().from(gyms).$dynamic();
  if (opts.gymIds?.length) gymsQuery = gymsQuery.where(inArray(gyms.id, opts.gymIds));
  if (opts.limit) gymsQuery = gymsQuery.limit(opts.limit);
  const gymsRows = await gymsQuery;
  const summary = { gymsProcessed: 0, pagesFetched: 0, pagesFailed: 0, deterministicFieldsExtracted: 0, llmCallsMade: 0, llmCallsSkipped: 0, evidenceRowsInserted: 0, reviewItemsCreated: 0, publishUpdatesMade: 0 };

  for (const gym of gymsRows) {
    if (!gym.website) continue;
    summary.gymsProcessed += 1;
    const home = await fetcher.fetch(gym.website);
    const targets = [gym.website];
    if (home.html) {
      const $ = load(home.html);
      const links = $('a[href]').map((_, el) => new URL($(el).attr('href') || '', gym.website!).toString()).get();
      targets.push(...rankUrls(new URL(gym.website).origin, links).slice(0, Math.max(0, opts.maxPages - 1)));
    }
    for (const url of targets.slice(0, opts.maxPages)) {
      const page = await fetcher.fetch(url);
      if (!page.html) { summary.pagesFailed += 1; continue; }
      summary.pagesFetched += 1;
      const text = clean(page.html);
      const contentHash = hash(text);
      const existing = await db.select().from(gymSourcePages).where(and(eq(gymSourcePages.gymId, gym.id), eq(gymSourcePages.sourceUrl, url))).orderBy(desc(gymSourcePages.scrapedAt)).limit(1);
      const unchanged = existing[0]?.contentHash === contentHash;
      if (!opts.dryRun) {
        await db.insert(gymSourcePages).values({ gymId: gym.id, sourceUrl: url, pageType: detectPageType(url), cleanedMarkdown: text, contentHash, httpStatus: page.status, extractionStatus: 'complete' }).onConflictDoNothing();
      }
      const deterministic = deterministicExtract(text, url, contentHash);
      summary.deterministicFieldsExtracted += deterministic.length;
      if (!opts.dryRun && deterministic.length) {
        await db.insert(gymFieldEvidence).values(deterministic.map((d) => ({ ...d, gymId: gym.id, confidence: d.confidenceBps }))).onConflictDoNothing();
        summary.evidenceRowsInserted += deterministic.length;
      }
      if (opts.skipLlm) continue;
      if (unchanged && !opts.forceLlm) { summary.llmCallsSkipped += 1; continue; }
      summary.llmCallsMade += 1;
      for (const d of deterministic.filter((x) => REVIEW_FIELDS.has(x.fieldName) && x.confidenceBps <= 800)) {
        if (!opts.dryRun) {
          await db.insert(gymReviewItems).values({ gymId: gym.id, fieldName: d.fieldName, candidateValue: d.value, confidence: d.confidenceBps, sourceUrl: d.sourceUrl, evidenceText: d.evidenceText, reason: 'Needs review due to medium confidence' }).onConflictDoNothing();
          summary.reviewItemsCreated += 1;
        }
      }
    }

    if (!opts.dryRun) {
      const evidences = await db.select().from(gymFieldEvidence).where(eq(gymFieldEvidence.gymId, gym.id));
      const patch: Record<string, unknown> = {};
      for (const e of evidences) {
        if ((SAFE_AUTO_FIELDS.has(e.fieldName) && e.confidence >= 850) || e.extractionMethod === 'approved') patch[e.fieldName] = e.value;
      }
      if (Object.keys(patch).length) {
        await db.update(gyms).set({ email: patch.contact_email as string ?? gym.email, phone: patch.phone as string ?? gym.phone, instagram: patch.instagram as string ?? gym.instagram }).where(eq(gyms.id, gym.id));
        summary.publishUpdatesMade += 1;
      }
    }
  }
  return summary;
}
