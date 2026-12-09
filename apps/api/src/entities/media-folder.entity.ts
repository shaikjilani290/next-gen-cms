import { Column, Entity, Index, PrimaryColumn } from "typeorm";

@Entity({ name: "media_folders" })
export class MediaFolder {
  @PrimaryColumn({ type: "char", length: 36 })
  id: string;

  @Index("idx_media_folders_site")
  @Column({ type: "char", length: 36 })
  siteId: string;

  @Column({ type: "char", length: 36, nullable: true })
  parentId: string | null;

  @Column({ type: "varchar", length: 120 })
  name: string;

  @Column({ type: "datetime", precision: 3 })
  createdAt: Date;
}
