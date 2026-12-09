import { Column, Entity, Index, PrimaryColumn } from "typeorm";

@Entity({ name: "menus" })
export class Menu {
  @PrimaryColumn({ type: "char", length: 36 })
  id: string;

  @Index("idx_menus_site")
  @Column({ type: "char", length: 36 })
  siteId: string;

  @Column({ type: "varchar", length: 80 })
  name: string;

  @Column({ type: "varchar", length: 32, default: "primary" })
  location: "primary" | "footer" | "mobile" | "utility";

  @Column({ type: "datetime", precision: 3 })
  createdAt: Date;

  @Column({ type: "datetime", precision: 3 })
  updatedAt: Date;
}

@Entity({ name: "menu_items" })
export class MenuItem {
  @PrimaryColumn({ type: "char", length: 36 })
  id: string;

  @Index("idx_menu_items_menu")
  @Column({ type: "char", length: 36 })
  menuId: string;

  @Column({ type: "char", length: 36, nullable: true })
  parentId: string | null;

  @Column({ type: "varchar", length: 120 })
  label: string;

  @Column({ type: "varchar", length: 500 })
  href: string;

  @Column({ type: "varchar", length: 16, default: "_self" })
  target: "_self" | "_blank";

  @Column({ type: "int", default: 0 })
  sortOrder: number;

  @Column({ type: "boolean", default: true })
  isActive: boolean;
}
