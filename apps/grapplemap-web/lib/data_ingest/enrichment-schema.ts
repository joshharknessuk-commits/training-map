import { integer, jsonb, pgTable, text, timestamp, uuid, uniqueIndex } from 'drizzle-orm/pg-core';

export const gymSourcePages = pgTable(
  'gym_source_pages',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    gymId: uuid('gym_id').notNull(),
    sourceUrl: text('source_url').notNull(),
    pageType: text('page_type').notNull().default('unknown'),
    cleanedMarkdown: text('cleaned_markdown'),
    contentHash: text('content_hash'),
    scrapedAt: timestamp('scraped_at', { withTimezone: true }).notNull().defaultNow(),
    httpStatus: integer('http_status'),
    extractionStatus: text('extraction_status').notNull().default('pending'),
    errorMessage: text('error_message'),
  },
  (table) => ({
    pageUnique: uniqueIndex('gym_source_pages_gym_url_hash_uidx').on(
      table.gymId,
      table.sourceUrl,
      table.contentHash,
    ),
  }),
);

export const gymFieldEvidence = pgTable(
  'gym_field_evidence',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    gymId: uuid('gym_id').notNull(),
    fieldName: text('field_name').notNull(),
    value: text('value').notNull(),
    confidence: integer('confidence_bps').notNull(),
    sourceUrl: text('source_url').notNull(),
    evidenceText: text('evidence_text').notNull(),
    extractionMethod: text('extraction_method').notNull(),
    contentHash: text('content_hash').notNull(),
    reason: text('reason'),
    extractedAt: timestamp('extracted_at', { withTimezone: true }).notNull().defaultNow(),
    metadata: jsonb('metadata').$type<Record<string, unknown>>(),
  },
  (table) => ({
    dedupe: uniqueIndex('gym_field_evidence_dedupe_uidx').on(
      table.gymId,
      table.fieldName,
      table.value,
      table.sourceUrl,
      table.contentHash,
      table.extractionMethod,
    ),
  }),
);

export const gymReviewItems = pgTable(
  'gym_review_items',
  {
    id: uuid('id').defaultRandom().primaryKey(),
    gymId: uuid('gym_id').notNull(),
    fieldName: text('field_name').notNull(),
    candidateValue: text('candidate_value').notNull(),
    confidence: integer('confidence_bps').notNull(),
    sourceUrl: text('source_url').notNull(),
    evidenceText: text('evidence_text').notNull(),
    reason: text('reason').notNull(),
    status: text('status').notNull().default('open'),
    createdAt: timestamp('created_at', { withTimezone: true }).notNull().defaultNow(),
    resolvedAt: timestamp('resolved_at', { withTimezone: true }),
  },
  (table) => ({
    openDedupe: uniqueIndex('gym_review_items_open_dedupe_uidx').on(
      table.gymId,
      table.fieldName,
      table.candidateValue,
      table.sourceUrl,
      table.status,
    ),
  }),
);
