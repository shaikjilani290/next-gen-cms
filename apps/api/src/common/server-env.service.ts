import { Injectable } from "@nestjs/common";
import { isProduction, serverEnv, getBranding, Branding } from "@yourcms/config";

@Injectable()
export class ServerEnvService {
  private readonly cached = serverEnv();

  get config() {
    return this.cached;
  }

  get isProduction(): boolean {
    return isProduction();
  }

  get branding(): Branding {
    return getBranding();
  }

  get appUrl(): string {
    return this.cached.api.appUrl.replace(/\/$/, "");
  }

  get apiUrl(): string {
    return this.cached.api.apiUrl.replace(/\/$/, "");
  }
}

