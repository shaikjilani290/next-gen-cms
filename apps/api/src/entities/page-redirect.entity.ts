import { Column, Entity, Index, PrimaryColumn } from "typeorm";

@Index("uq_redirects_site_from", ["siteId", "fromPath"], { unique: true })
@Entity({ name: "page_redirects" })
export class PageRedirect {
  @PrimaryColumn({ type: "char", length: 36 })
  id: string;

  @Column({ type: "char", length: 36 })
  siteId: string;

  @Column({ type: "varchar", length: 191 })
  fromPath: string;

  @Column({ type: "varchar", length: 255 })
  toPath: string;

  @Column({ type: "smallint", default: 301 })
  statusCode: number;

  @Column({ type: "boolean", default: true })
  isActive: boolean;

  @Column({ type: "datetime", precision: 3 })
  createdAt: Date;
}
