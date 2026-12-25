import { closeDb } from "../src/server/db";
import { DEMO, seedDemo } from "../src/server/demo";
import { appUrl } from "../src/server/env";
import { demoPhoto, type Scene } from "./demo-photos";

async function main() {
  let made: boolean;
  try {
    made = await seedDemo((scene) => demoPhoto(scene as Scene));
  } catch (error) {
    console.error(error instanceof Error ? error.message : error);
    process.exit(1);
  } finally {
    closeDb();
  }
  console.log(made ? "Demo data is in." : "The demo is already there, so nothing was changed.");
  console.log(`Sign in at ${appUrl()}/login`);
  console.log(`  Email     ${DEMO.email}`);
  console.log(`  Password  ${DEMO.password}`);
}
void main();
