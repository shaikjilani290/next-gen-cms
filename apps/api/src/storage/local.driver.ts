import { BadRequestException, NotFoundException } from "@nestjs/common";
import { mkdir, readFile, rm, writeFile } from "node:fs/promises";
import { isAbsolute, resolve, sep } from "node:path";
import type { PutObjectInput, StorageDriver, StoredObject } from "./storage.types";

const KEY_PATTERN = /^[A-Za-z0-9][A-Za-z0-9._/-]*$/;

/**
 * Filesystem storage driver. Objects live under `root/<key>`.
 *
 * Security: keys are validated, resolved against the root and re-checked so a
 * key like `../../etc/passwd` can never escape the storage root. The client
 * filename is never part of the key (the media service generates it).
 */
export class LocalStorageDriver implements StorageDriver {
  readonly name = "local" as const;

  constructor(
    private readonly root: string,
    private readonly publicBaseUrl: string,
  ) {}

  private resolveKey(key: string): string {
    if (!key || isAbsolute(key) || !KEY_PATTERN.test(key) || key.includes("..")) {
      throw new BadRequestException({ code: "INVALID_STORAGE_KEY", message: "Invalid storage key" });
    }
    const rootPath = resolve(this.root);
    const fullPath = resolve(rootPath, key);
    if (fullPath !== rootPath && !fullPath.startsWith(rootPath + sep)) {
      throw new BadRequestException({ code: "INVALID_STORAGE_KEY", message: "Invalid storage key" });
    }
    return fullPath;
  }

  url(key: string): string {
    const encoded = key
      .split("/")
      .map((segment) => encodeURIComponent(segment))
      .join("/");
    return `${this.publicBaseUrl.replace(/\/+$/, "")}/media/${encoded}`;
  }

  async put(input: PutObjectInput): Promise<StoredObject> {
    const fullPath = this.resolveKey(input.key);
    await mkdir(resolve(fullPath, ".."), { recursive: true });
    await writeFile(fullPath, input.body);
    return { key: input.key, sizeBytes: input.body.byteLength, url: this.url(input.key) };
  }

  async get(key: string): Promise<Buffer> {
    try {
      return await readFile(this.resolveKey(key));
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === "ENOENT") {
        throw new NotFoundException({ code: "OBJECT_NOT_FOUND", message: "Stored object not found" });
      }
      throw error;
    }
  }

  async delete(key: string): Promise<void> {
    await rm(this.resolveKey(key), { force: true });
  }
}