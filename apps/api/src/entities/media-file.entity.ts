import { Column, Entity, Index, PrimaryColumn } from "typeorm";

@Entity({ name: "media_files" })
export class MediaFile {
  @PrimaryColumn({ type: "char", length: 36 })
  id: string;

  @Index("idx_media_site")
  @Column({ type: "char", length: 36 })
  siteId: string;

  @Column({ type: "char", length: 36, nullable: true })
  folderId: string | null;

  @Column({ type: "varchar", length: 191, nullable: true })
  originalName: string | null;

  /** Generated, server-controlled storage key (never user supplied). */
  @Index("uq_media_storage_key", { unique: true })
  @Column({ type: "varchar", length: 191 })
  storageKey: string;

  @Column({ type: "varchar", length: 32, default: "local" })
  storageDriver: string;

  @Column({ type: "varchar", length: 128 })
  mimeType: string;

  @Column({ type: "bigint" })
  sizeBytes: string;

  @Column({ type: "int", nullable: true })
  width: number | null;

  @Column({ type: "int", nullable: true })
  height: number | null;

  @Column({ type: "varchar", length: 500, nullable: true })
  altText: string | null;

  @Column({ type: "varchar", length: 500, nullable: true })
  title: string | null;

  @Column({ type: "json", nullable: true })
  variants: Record<string, { key: string; width: number; height: number; format: string; sizeBytes: number }> | null;

  @Column({ type: "varchar", length: 64, nullable: true })
  checksum: string | null;

  @Column({ type: "char", length: 36, nullable: true })
  uploadedByUserId: string | null;

  @Column({ type: "datetime", precision: 3 })
  createdAt: Date;

  @Column({ type: "datetime", precision: 3 })
  updatedAt: Date;
}
