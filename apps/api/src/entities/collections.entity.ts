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

  @Column({ type: "json" })
  data: Record<string, unknown>;

  @Column({ type: "varchar", length: 24, default: "draft" })
  status: "draft" | "published" | "archived";

  @Column({ type: "datetime", nullable: true })
  publishedAt: Date | null;

  @Column({ type: "int", default: 0 })
  sortOrder: number;

  @VersionColumn({ type: "int", default: 1 })
  version: number;

  @Column({ type: "char", length: 36, nullable: true })
  createdByUserId: string | null;

  @Column({ type: "datetime", precision: 3 })
  createdAt: Date;

  @Column({ type: "datetime", precision: 3 })
  updatedAt: Date;

  @Column({ type: "datetime", precision: 3, nullable: true })
  deletedAt: Date | null;
}
