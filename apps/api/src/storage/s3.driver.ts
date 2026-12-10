import { BadRequestException, Logger, NotFoundException } from "@nestjs/common";
import { DeleteObjectCommand, GetObjectCommand, PutObjectCommand, S3Client } from "@aws-sdk/client-s3";
import type { PutObjectInput, StorageDriver, StoredObject } from "./storage.types";

export interface S3DriverOptions {
  endpoint: string;
  region: string;
  bucket: string;
  accessKeyId: string;
  secretAccessKey: string;
  forcePathStyle: boolean;
  /** Public base URL (CDN or bucket website origin). Defaults to the endpoint/bucket URL. */
  publicBaseUrl?: string;
}

const KEY_PATTERN = /^[A-Za-z0-9][A-Za-z0-9._/-]*$/;

/**
 * S3-compatible driver (AWS S3, MinIO, Cloudflare R2, Backblaze B2).
 * Keys follow the same validation rules as the local driver.
 */
export class S3StorageDriver implements StorageDriver {
  readonly name = "s3" as const;
  private readonly logger = new Logger(S3StorageDriver.name);
  private readonly client: S3Client;

  constructor(private readonly options: S3DriverOptions) {
    this.client = new S3Client({
      region: options.region || "us-east-1",
      endpoint: options.endpoint || undefined,
      forcePathStyle: options.forcePathStyle,
      credentials:
        options.accessKeyId && options.secretAccessKey
          ? { accessKeyId: options.accessKeyId, secretAccessKey: options.secretAccessKey }
          : undefined,
    });
  }

  private assertKey(key: string): void {
    if (!key || key.includes("..") || !KEY_PATTERN.test(key)) {
      throw new BadRequestException({ code: "INVALID_STORAGE_KEY", message: "Invalid storage key" });
    }
  }

  url(key: string): string {
    this.assertKey(key);
    const base =
      this.options.publicBaseUrl?.replace(/\/+$/, "") ||
      (this.options.forcePathStyle && this.options.endpoint
        ? `${this.options.endpoint.replace(/\/+$/, "")}/${this.options.bucket}`
        : `https://${this.options.bucket}.s3.${this.options.region || "us-east-1"}.amazonaws.com`);
    const encoded = key
      .split("/")
      .map((segment) => encodeURIComponent(segment))
      .join("/");
    return `${base}/${encoded}`;
  }

  async put(input: PutObjectInput): Promise<StoredObject> {
    this.assertKey(input.key);
    await this.client.send(
      new PutObjectCommand({
        Bucket: this.options.bucket,
        Key: input.key,
        Body: input.body,
        ContentType: input.contentType,
        CacheControl: "public, max-age=31536000, immutable",
      }),
    );
    return { key: input.key, sizeBytes: input.body.byteLength, url: this.url(input.key) };
  }

  async get(key: string): Promise<Buffer> {
    this.assertKey(key);
    try {
      const result = await this.client.send(new GetObjectCommand({ Bucket: this.options.bucket, Key: key }));
      const bytes = await result.Body!.transformToByteArray();
      return Buffer.from(bytes);
    } catch (error) {
      if ((error as { name?: string; $metadata?: { httpStatusCode?: number } }).name === "NoSuchKey") {
        throw new NotFoundException({ code: "OBJECT_NOT_FOUND", message: "Stored object not found" });
      }
      throw error;
    }
  }

  async delete(key: string): Promise<void> {
    this.assertKey(key);
    await this.client.send(new DeleteObjectCommand({ Bucket: this.options.bucket, Key: key }));
  }
}