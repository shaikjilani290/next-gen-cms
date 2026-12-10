export interface PutObjectInput {
  key: string;
  body: Buffer;
  contentType: string;
}

export interface StoredObject {
  key: string;
  sizeBytes: number;
  url: string;
}

export type StorageDriverName = "local" | "s3";

/**
 * A storage driver stores immutable objects under server-generated keys.
 * Keys are always relative paths inside the driver's root (never absolute,
 * never containing ".." segments); drivers must reject anything else.
 */
export interface StorageDriver {
  readonly name: StorageDriverName;
  /** Public (or CDN) URL a browser can use to load the object. */
  url(key: string): string;
  put(input: PutObjectInput): Promise<StoredObject>;
  get(key: string): Promise<Buffer>;
  delete(key: string): Promise<void>;
}