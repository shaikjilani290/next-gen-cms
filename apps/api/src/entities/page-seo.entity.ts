import { Column, Entity, Index, PrimaryColumn } from "typeorm";

@Index("uq_page_seo_page", ["pageId"], { unique: true })
@Entity({ name: "page_seo" })
export class PageSeo {
  @PrimaryColumn({ type: "char", length: 36 })
  id: string;

  @Column({ type: "char", length: 36 })
  pageId: string;

  @Column({ type: "char", length: 36 })
  siteId: string;

  @Column({ type: "varchar", length: 255, nullable: true })
  title: string | null;

  @Column({ type: "varchar", length: 500, nullable: true })
  description: string | null;

  @Column({ type: "varchar", length: 500, nullable: true })
  canonical: string | null;

  @Column({ type: "varchar", length: 32, default: "index,follow" })
  robots: string;

  @Column({ type: "json", nullable: true })
  openGraph: Record<string, unknown> | null;

  @Column({ type: "varchar", length: 500, nullable: true })
  ogImageUrl: string | null;

  @Column({ type: "varchar", length: 32, default: "summary_large_image" })
  twitterCard: string;

  @Column({ type: "datetime", precision: 3 })
  updatedAt: Date;
}
