import { Injectable, Logger } from "@nestjs/common";
import { resolve } from "node:path";
import { serverEnv } from "@yourcms/config";
import { LocalStorageDriver } from "./local.driver";
import { S3StorageDriver } from "./s3.driver";
import type { StorageDriver } from "./storage.types";

/**
 * Selects the storage driver from the server environment and exposes it as
 * `current`. The local driver root is resolved relative to the API process
 * working directory (apps/api), matching STORAGE_LOCAL_ROOT=./storage.
 */
@Injectable()
export class StorageService {
  private readonly logger = new Logger(StorageService.name);
  private driver: StorageDriver | null = null;

  get current(): StorageDriver {
    if (this.driver) return this.driver;
    const config = serverEnv();
    const storage = config.storage;
    if (storage.driver === "s3") {
      this.logger.log(`Storage driver: s3 (bucket ${storage.s3.bucket || "<unset>"})`);
      this.driver = new S3StorageDriver({
        endpoint: storage.s3.endpoint,
        region: storage.s3.region,
        bucket: storage.s3.bucket,
        accessKeyId: storage.s3.accessKeyId,
        secretAccessKey: storage.s3.secretAccessKey,
        forcePathStyle: storage.s3.forcePathStyle,
        publicBaseUrl: storage.publicBaseUrl,
      });
      return this.driver;
    }
    const root = resolve(process.cwd(), storage.localRoot);
    const publicBase = storage.publicBaseUrl || `${config.api.apiUrl.replace(/\/+$/, "")}`;
    this.logger.log(`Storage driver: local (root ${root})`);
    this.driver = new LocalStorageDriver(root, publicBase);
    return this.driver;
  }
}