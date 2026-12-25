import { currentSession } from "@/server/page";
import { DemoStrip } from "./demo-strip";

/** Layout for every signed-in page apart from the capture page, which works offline and shows the strip itself. */
export async function DemoLayout({ children }: { children: React.ReactNode }) {
  return (
    <>
      {(await currentSession())?.business.isDemo && <DemoStrip />}
      {children}
    </>
  );
}
