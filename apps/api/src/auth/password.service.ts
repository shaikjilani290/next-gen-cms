import { Injectable } from "@nestjs/common";
import * as bcrypt from "bcrypt";

const ROUNDS = 12;
const COMMON = new Set([
  "password", "password1", "12345678", "123456789", "qwerty123", "letmein1", "welcome1",
  "admin123", "iloveyou", "abc123456",
]);

@Injectable()
export class PasswordService {
  async hash(password: string): Promise<string> {
    return bcrypt.hash(password, ROUNDS);
  }

  async verify(password: string, hash: string | null | undefined): Promise<boolean> {
    if (!hash) return false;
    return bcrypt.compare(password, hash);
  }

  /** Minimum bar enforced by registration, reset and change-password. */
  assertStrong(password: string): void {
    const problems: string[] = [];
    if (password.length < 10) problems.push("at least 10 characters");
    if (!/[a-z]/.test(password)) problems.push("a lowercase letter");
    if (!/[A-Z]/.test(password)) problems.push("an uppercase letter");
    if (!/[0-9]/.test(password)) problems.push("a number");
    if (COMMON.has(password.toLowerCase())) problems.push("a non-common password");
    if (problems.length > 0) {
      throw new Error(`Password must contain ${problems.join(", ")}`);
    }
  }
}
