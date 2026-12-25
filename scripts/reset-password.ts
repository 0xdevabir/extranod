import crypto from "node:crypto";
import { resetPassword } from "../src/server/accounts";
import { closeDb } from "../src/server/db";

async function main() {
  const email = process.argv[2];
  if (!email) {
    console.error("Use: pnpm reset-password <email>");
    process.exit(1);
  }
  const password = crypto.randomBytes(9).toString("base64url");
  const found = await resetPassword(email, password);
  closeDb();
  if (!found) {
    console.error(`No account uses ${email}`);
    process.exit(1);
  }
  console.log(`New password for ${email}: ${password}`);
  console.log("They are signed out everywhere. Extras waiting on their phone are kept until they sign in again.");
}
void main();
