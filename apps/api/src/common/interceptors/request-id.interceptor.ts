import { CallHandler, ExecutionContext, Injectable, NestInterceptor } from "@nestjs/common";
import { randomUUID } from "node:crypto";
import { Observable, tap } from "rxjs";
import { Request, Response } from "express";
import { Logger } from "@nestjs/common";

const SENSITIVE_PATH = /(auth|login|register|reset|token|password)/i;

@Injectable()
export class RequestIdInterceptor implements NestInterceptor {
  private readonly logger = new Logger("Http");

  intercept(context: ExecutionContext, next: CallHandler): Observable<unknown> {
    const http = context.switchToHttp();
    const request = http.getRequest<Request & { requestId?: string }>();
    const response = http.getResponse<Response>();
    const incoming = request.headers["x-request-id"];
    const requestId = typeof incoming === "string" && /^[A-Za-z0-9-]{8,64}$/.test(incoming) ? incoming : randomUUID();
    request.requestId = requestId;
    response.setHeader("x-request-id", requestId);
    const started = Date.now();
    return next.handle().pipe(
      tap({
        finalize: () => {
          const url = SENSITIVE_PATH.test(request.url) ? request.url.split("?")[0] : request.url;
          this.logger.log(
            `${request.method} ${url} ${response.statusCode} ${Date.now() - started}ms [${requestId}]`,
          );
        },
      }),
    );
  }
}
