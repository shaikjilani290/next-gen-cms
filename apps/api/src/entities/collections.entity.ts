import { Column, Entity, Index, PrimaryColumn, VersionColumn } from "typeorm";

@Index("uq_collections_site_slug", ["siteId", "slug"], { unique: true })
@Entity({ name: "collections" })
export class Collection {
  @PrimaryColumn({ type: "char", length: 36 })
  id: string;

  @Index("idx_collections_site")
  @Column({ type: "char", length: 36 })
  siteId: string;

  @Column({ type: "varchar", length: 120 })
  slug: string;

  @Column({ type: "varchar", length: 160 })
  name: string;

  @Column({ type: "varchar", length: 500, nullable: true })
  description: string | null;

  @Column({ type: "json", nullable: true })
  settings: Record<string, unknown> | null;

  @Column({ type: "boolean", default: false })
  hasRoutes: boolean;

  @Column({ type: "varchar", length: 120, default: "post" })
  routeBase: string;

  /** Optimistic-lock counter for schema (fields/settings) edits (ADR-022). */
  @Column({ type: "int", default: 1 })
  schemaVersion: number;

  @Column({ type: "datetime", precision: 3 })
  createdAt: Date;

  @Column({ type: "datetime", precision: 3 })
  updatedAt: Date;
}

@Entity({ name: "collection_fields" })
export class CollectionField {
  @PrimaryColumn({ type: "char", length: 36 })
  id: string;

  @Index("idx_collection_fields_collection")
  @Column({ type: "char", length: 36 })
  collectionId: string;

  @Column({ type: "varchar", length: 64 })
  fieldKey: string;

  @Column({ type: "varchar", length: 32 })
  type: string;

  @Column({ type: "varchar", length: 160 })
  label: string;

  @Column({ type: "boolean", default: false })
  required: boolean;

  @Column({ type: "json", nullable: true })
  options: Record<string, unknown> | null;

  @Column({ type: "int", default: 0 })
  sortOrder: number;

  @Column({ type: "char", length: 36, nullable: true })
  referenceCollectionId: string | null;
}

@Index("uq_entries_slug", ["collectionId", "slug"], { unique: true })
@Entity({ name: "collection_entries" })
export class CollectionEntry {
  @PrimaryColumn({ type: "char", length: 36 })
  id: string;

  @Index("idx_entries_site")
  @Column({ type: "char", length: 36 })
  siteId: string;

  @Index("idx_entries_collection")
  @Column({ type: "char", length: 36 })
  collectionId: string;

  @Column({ type: "varchar", length: 191 })
  slug: string;

  /** Working draft data (validated against the collection fields). */
  @Column({ type: "json" })
  data: Record<string, unknown>;

  /** Published snapshot served to public routes — drafts never leak (ADR-022). */
  @Column({ type: "json", nullable: true })
  publishedData: Record<string, unknown> | null;

  @Column({ type: "varchar", length: 24, default: "draft" })
  status: "draft" | "published" | "archived";

  @Column({ type: "datetime", precision: 3, nullable: true })
  publishedAt: Date | null;

  @Column({ type: "int", default: 0 })
  publishedVersion: number;

  @Column({ type: "int", default: 0 })
  sortOrder: number;

  @VersionColumn({ type: "int", default: 1 })
  version: number;

  @Column({ type: "char", length: 36, nullable: true })
  createdByUserId: string | null;

  @Column({ type: "char", length: 36, nullable: true })
  updatedByUserId: string | null;

  @Column({ type: "datetime", precision: 3 })
  createdAt: Date;

  @Column({ type: "datetime", precision: 3 })
  updatedAt: Date;

  @Column({ type: "datetime", precision: 3, nullable: true })
  deletedAt: Date | null;
}

/**
 * Bounded revision history for collection entries (newest 100 per entry),
 * snapshotting {data, slug} on create/update/publish/restore — same policy
 * as pages, shared documents, components and forms.
 */
@Entity({ name: "collection_entry_revisions" })
@Index("idx_entry_revisions_entry", ["entryId"])
@Index("uq_entry_revisions_number", ["entryId", "revisionNumber"], { unique: true })
export class CollectionEntryRevision {
  @PrimaryColumn({ type: "char", length: 36 })
  id: string;

  @Column({ type: "char", length: 36 })
  entryId: string;

  @Column({ type: "int" })
  revisionNumber: number;

  /** Snapshot payload: { data, slug }. */
  @Column({ type: "json" })
  content: Record<string, unknown>;

  @Column({ type: "varchar", length: 200, nullable: true })
  label: string | null;

  /** create | update | publish | restore */
  @Column({ type: "varchar", length: 24, default: "update" })
  changeKind: string;

  @Column({ type: "char", length: 36, nullable: true })
  createdByUserId: string | null;

  @Column({ type: "datetime", precision: 3 })
  createdAt: Date;
}
