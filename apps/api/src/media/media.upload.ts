import { BadRequestException } from "@nestjs/common";
import type { Request } from "express";
import Busboy from "busboy";
import { MEDIA_LIMITS } from "./media.service";

export interface ParsedUpload {
  fileName: string;
  mimeType: string;
  body: Buffer;
  fields: Record<string, string>;
}

/**
 * Streams a single multipart file into memory with a hard byte limit, so an
 * oversized upload is rejected instead of buffered without bound.
 */
export async function parseSingleUpload(request: Request, maxBytes = MEDIA_LIMITS.maxImageBytes): Promise<ParsedUpload> {
  return new Promise((resolve, reject) => {
    let busboy: ReturnType<typeof Busboy>;
    try {
      busboy = Busboy({ headers: request.headers, limits: { files: 1, fileSize: maxBytes, fields: 10 } });
    } catch (error) {
      reject(
        new BadRequestException({
          code: "INVALID_UPLOAD",
          message: "Expected a multipart/form-data upload",
          details: { reason: (error as Error).message },
        }),
      );
      return;
    }
    const fields: Record<string, string> = {};
    let upload: ParsedUpload | null = null;
    let truncated = false;

    busboy.on("field", (name: string, value: string) => {
      fields[name] = value;
    });
    busboy.on("file", (_name: string, stream: NodeJS.ReadableStream, info: { filename?: string; mimeType?: string }) => {
      const chunks: Buffer[] = [];
      stream.on("data", (chunk: Buffer) => chunks.push(chunk));
      stream.on("limit", () => {
        truncated = true;
      });
      stream.on("end", () => {
        upload = {
          fileName: info.filename ?? "upload",
          mimeType: info.mimeType || "application/octet-stream",
          body: Buffer.concat(chunks),
          fields,
        };
      });
    });
    busboy.on("error", () => reject(new BadRequestException({ code: "INVALID_UPLOAD", message: "Malformed upload" })));
    busboy.on("close", () => {
      if (truncated) {
        reject(new BadRequestException({ code: "FILE_TOO_LARGE", message: "The uploaded file is too large" }));
        return;
      }
      if (!upload) {
        reject(new BadRequestException({ code: "NO_FILE", message: "No file was provided" }));
        return;
      }
      resolve(upload);
    });
    request.pipe(busboy);
  });
}
