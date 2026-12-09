import { BadRequestException, Injectable, NotFoundException, PayloadTooLargeException } from "@nestjs/common";
import { InjectRepository } from "@nestjs/typeorm";
import { createHash, randomUUID } from "node:crypto";
import { basename, extname } from "node:path";
import { IsNull, Repository } from "typeorm";
import { serverEnv } from "@yourcms/config";
import { MediaFile, MediaFolder } from "../entities";
import { StorageService } from "../storage/storage.service";

/** 25 MB per image, 10 MB per document, 200 MB per site (overridable by plan). */
export const MEDIA_LIMITS = {
  maxImageBytes: 25 * 1024 * 1024,
  maxDocumentBytes: 10 * 1024 * 1024,
  defaultSiteQuotaBytes: 200 * 1024 * 1024,
};

const ALLOWED_MIME = new Map<string, "image" | "document">([
  ["image/png", "image"],
  ["image/jpeg", "image"],
  ["image/webp", "image"],
  ["image/avif", "image"],
  ["image/gif", "image"],
  ["image/svg+xml", "image"],
  ["application/pdf", "document"],
  ["text/plain", "document"],
  ["text/csv", "document"],
  ["application/zip", "document"],
  ["application/vnd.openxmlformats-officedocument.wordprocessingml.document", "document"],
  ["application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", "document"],
]);

const EXTENSION_BY_MIME: Record<string, string> = {
  "image/png": "png",
  "image/jpeg": "jpg",
  "image/webp": "webp",
  "image/avif": "avif",
  "image/gif": "gif",
  "image/svg+xml": "svg",
  "application/pdf": "pdf",
  "text/plain": "txt",
  "text/csv": "csv",
  "application/zip": "zip",
  "application/vnd.openxmlformats-officedocument.wordprocessingml.document": "docx",
  "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet": "xlsx",
};

export interface UploadInput {
  fileName: string;
  mimeType: string;
  body: Buffer;
  folderId?: string | null;
  altText?: string | null;
  title?: string | null;
}

export function serializeMedia(file: MediaFile, url: string) {
  return {
    id: file.id,
    folderId: file.folderId,
    fileName: file.originalName,
    mimeType: file.mimeType,
    sizeBytes: Number(file.sizeBytes),
    width: file.width,
    height: file.height,
    altText: file.altText,
    title: file.title,
    url,
    variants: file.variants,
    checksum: file.checksum,
    createdAt: file.createdAt,
    updatedAt: file.updatedAt,
  };
}

@Injectable()
export class MediaService {
  constructor(
    @InjectRepository(MediaFile) private readonly files: Repository<MediaFile>,
    @InjectRepository(MediaFolder) private readonly folders: Repository<MediaFolder>,
    private readonly storage: StorageService,
  ) {}

  async list(siteId: string, options: { folderId?: string | null; search?: string; page: number; pageSize: number }) {
    const qb = this.files.createQueryBuilder("file").where("file.siteId = :siteId", { siteId });
    if (options.folderId === null) qb.andWhere("file.folderId IS NULL");
    else if (options.folderId) qb.andWhere("file.folderId = :folderId", { folderId: options.folderId });
    if (options.search) qb.andWhere("(file.originalName LIKE :search OR file.title LIKE :search)", { search: `%${options.search}%` });
    const [items, total] = await qb
      .orderBy("file.createdAt", "DESC")
      .skip((options.page - 1) * options.pageSize)
      .take(options.pageSize)
      .getManyAndCount();
    return { items: items.map((file) => serializeMedia(file, this.storage.current.url(file.storageKey))), total };
  }

  async find(siteId: string, fileId: string) {
    const file = await this.files.findOne({ where: { id: fileId, siteId } });
    if (!file) throw new NotFoundException({ code: "MEDIA_NOT_FOUND", message: "File not found" });
    return file;
  }

  async usage(siteId: string, quotaBytes = MEDIA_LIMITS.defaultSiteQuotaBytes) {
    const used = await this.files
      .createQueryBuilder("file")
      .select("COALESCE(SUM(file.sizeBytes), 0)", "used")
      .where("file.siteId = :siteId", { siteId })
      .getRawOne<{ used: string }>();
    const usedBytes = Number(used?.used ?? 0);
    return { usedBytes, quotaBytes, remainingBytes: Math.max(0, quotaBytes - usedBytes) };
  }

  async upload(siteId: string, actorUserId: string, input: UploadInput) {
    const category = ALLOWED_MIME.get(input.mimeType);
    if (!category) {
      throw new BadRequestException({ code: "UNSUPPORTED_FILE", message: `File type ${input.mimeType} is not allowed` });
    }
    const limit = category === "image" ? MEDIA_LIMITS.maxImageBytes : MEDIA_LIMITS.maxDocumentBytes;
    if (input.body.byteLength > limit) {
      throw new PayloadTooLargeException({
        code: "FILE_TOO_LARGE",
        message: `Files of this type must be smaller than ${Math.round(limit / (1024 * 1024))} MB`,
      });
    }
    const usage = await this.usage(siteId);
    if (usage.usedBytes + input.body.byteLength > usage.quotaBytes) {
      throw new PayloadTooLargeException({ code: "QUOTA_EXCEEDED", message: "The media quota for this website is full", details: usage });
    }
    if (input.folderId) {
      const folder = await this.folders.findOne({ where: { id: input.folderId, siteId } });
      if (!folder) throw new BadRequestException({ code: "FOLDER_NOT_FOUND", message: "Target folder does not exist" });
    }

    const extension = EXTENSION_BY_MIME[input.mimeType] ?? extname(input.fileName).replace(".", "") ?? "bin";
    // Server-generated key: the client only ever supplies a display name.
    const key = `sites/${siteId}/${new Date().toISOString().slice(0, 7)}/${randomUUID()}.${extension}`;
    const stored = await this.storage.current.put({ key, body: input.body, contentType: input.mimeType });
    let width: number | null = null;
    let height: number | null = null;
    if (category === "image" && input.mimeType !== "image/svg+xml") {
      try {
        const sharpModule = await import("sharp");
        const metadata = await sharpModule.default(input.body).metadata();
        width = metadata.width ?? null;
        height = metadata.height ?? null;
      } catch {
        width = null;
        height = null;
      }
    }
    const file = await this.files.save(
      this.files.create({
        id: randomUUID(),
        siteId,
        folderId: input.folderId ?? null,
        originalName: basename(input.fileName).slice(0, 191),
        storageKey: stored.key,
        storageDriver: this.storage.current.name,
        mimeType: input.mimeType,
        sizeBytes: String(stored.sizeBytes),
        width,
        height,
        altText: input.altText ?? null,
        title: input.title ?? null,
        variants: null,
        checksum: createHash("sha256").update(input.body).digest("hex"),
        uploadedByUserId: actorUserId,
      }),
    );
    return { file, url: stored.url };
  }

  async update(siteId: string, fileId: string, patch: { altText?: string | null; title?: string | null; folderId?: string | null }) {
    const file = await this.find(siteId, fileId);
    if (patch.altText !== undefined) file.altText = patch.altText?.slice(0, 500) ?? null;
    if (patch.title !== undefined) file.title = patch.title?.slice(0, 500) ?? null;
    if (patch.folderId !== undefined) {
      if (patch.folderId) {
        const folder = await this.folders.findOne({ where: { id: patch.folderId, siteId } });
        if (!folder) throw new BadRequestException({ code: "FOLDER_NOT_FOUND", message: "Target folder does not exist" });
      }
      file.folderId = patch.folderId;
    }
    const saved = await this.files.save(file);
    return { file: saved, url: this.storage.current.url(saved.storageKey) };
  }

  async remove(siteId: string, fileId: string): Promise<void> {
    const file = await this.find(siteId, fileId);
    await this.storage.current.delete(file.storageKey);
    await this.files.delete(file.id);
  }

  // ----------------------------------------------------------------- folders

  async listFolders(siteId: string) {
    const items = await this.folders.find({ where: { siteId }, order: { name: "ASC" } });
    return items;
  }

  async createFolder(siteId: string, name: string, parentId: string | null) {
    const trimmed = name.trim();
    if (!trimmed) throw new BadRequestException({ code: "INVALID_NAME", message: "Folder name is required" });
    if (parentId) {
      const parent = await this.folders.findOne({ where: { id: parentId, siteId } });
      if (!parent) throw new BadRequestException({ code: "FOLDER_NOT_FOUND", message: "Parent folder does not exist" });
    }
    return this.folders.save(
      this.folders.create({ id: randomUUID(), siteId, name: trimmed.slice(0, 191), parentId }),
    );
  }

  async deleteFolder(siteId: string, folderId: string): Promise<void> {
    const folder = await this.folders.findOne({ where: { id: folderId, siteId } });
    if (!folder) throw new NotFoundException({ code: "FOLDER_NOT_FOUND", message: "Folder not found" });
    await this.files.update({ siteId, folderId }, { folderId: null });
    await this.folders.delete(folder.id);
  }

  /** Files living directly in the media root (used by "no folder" queries). */
  async countRootFiles(siteId: string): Promise<number> {
    return this.files.count({ where: { siteId, folderId: IsNull() } });
  }
}
