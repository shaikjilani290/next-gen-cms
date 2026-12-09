import { Global, Module } from "@nestjs/common";
import { AllExceptionsFilter } from "./filters/all-exceptions.filter";
import { RequestIdInterceptor } from "./interceptors/request-id.interceptor";
import { ServerEnvService } from "./server-env.service";

@Global()
@Module({
  providers: [AllExceptionsFilter, RequestIdInterceptor, ServerEnvService],
  exports: [AllExceptionsFilter, RequestIdInterceptor, ServerEnvService],
})
export class CommonModule {}

