import { ArgumentsHost, Catch, ExceptionFilter, HttpException, HttpStatus, Logger } from "@nestjs/common";
import type { Request, Response } from "express";
import { randomUUID } from "node:crypto";

export interface ErrorEnvelope {
  statusCode: number;
  error: { code: string; message: string; details?: unknown };
  requestId: string;
  timestamp: string;
}

const STATUS_CODES: Record<number, string> = {
  400: "BAD_REQUEST",
  401: "UNAUTHORIZED",
  402: "PAYMENT_REQUIRED",
  403: "FORBIDDEN",
  404: "NOT_FOUND",
  409: "CONFLICT",
  410: "GONE",
  413: "PAYLOAD_TOO_LARGE",
  422: "VALIDATION_FAILED",
  429: "RATE_LIMITED",
  500: "INTERNAL_ERROR",
  503: "SERVICE_UNAVAILABLE",
};

const REDACTED = /(password|token|secret|authorization|cookie|api[-_]?key)/i;

export function redact(value: unknown, depth = 0): unknown {
  if (depth > 4) return "[truncated]";
  if (Array.isArray(value)) return value.map((item) => redact(item, depth + 1));
  if (value && typeof value === "object") {
    const out: Record<string, unknown> = {};
    for (const [key, item] of Object.entries(value as Record<string, unknown>)) {
      out[key] = REDACTED.test(key) ? "[redacted]" : redact(item, depth + 1);
    }
    return out;
  }
  return value;
}

@Catch()
export class AllExceptionsFilter implements ExceptionFilter {
  private readonly logger = new Logger("Exceptions");

  catch(exception: unknown, host: ArgumentsHost): void {
    const ctx = host.switchToHttp();
    const response = ctx.getResponse<Response>();
    const request = ctx.getRequest<Request>();
    const requestId = (request as Request & { requestId?: string }).requestId ?? randomUUID();

    let status = HttpStatus.INTERNAL_SERVER_ERROR;
    let message = "An unexpected error occurred";
    let code = "INTERNAL_ERROR";
    let details: unknown;

    if (exception instanceof HttpException) {
      status = exception.getStatus();
      const body = exception.getResponse();
      if (typeof body === "string") {
        message = body;
      } else if (body && typeof body === "object") {
        const typed = body as { message?: unknown; error?: unknown; details?: unknown; code?: unknown };
        const rawMessage = typed.message;
        message = Array.isArray(rawMessage) ? rawMessage.join("; ") : String(rawMessage ?? exception.message);
        if (typeof typed.error === "string" && !STATUS_CODES[status]) code = typed.error;
        details = typed.details ?? (Array.isArray(rawMessage) ? { validation: rawMessage } : undefined);
      }
      code = typeof (body as { code?: string })?.code === "string" ? (body as { code: string }).code : STATUS_CODES[status] ?? code;
    } else if (exception instanceof Error) {
      if (process.env.NODE_ENV !== "production") message = exception.message;
      this.logger.error(`Unhandled error on ${request.method} ${request.url} [${requestId}]: ${exception.message}`, exception.stack);
    }

    if (status >= 500 && exception instanceof HttpException) {
      this.logger.error(`Server error on ${request.method} ${request.url} [${requestId}]: ${message}`);
    }

    const envelope: ErrorEnvelope = {
      statusCode: status,
      error: { code, message, details: redact(details) },
      requestId,
      timestamp: new Date().toISOString(),
    };
    response.status(status).json(envelope);
  }
}

export function buildErrorBody(status: number, code: string, message: string, details?: unknown) {
  return { statusCode: status, code, message, details };
}
