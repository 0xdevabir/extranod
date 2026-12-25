import Database from "better-sqlite3";

/** The server keeps its test data between runs, so only forget how many accounts this machine has just made. */
export default function clean(): void {
  const db = new Database(".data-e2e/extranod.db");
  db.exec("delete from rate_limits");
  db.close();
}
