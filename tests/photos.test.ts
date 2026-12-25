import fs from "node:fs";
import path from "node:path";
import sharp from "sharp";
import { beforeAll, describe, expect, it } from "vitest";
import { GET as getPhoto, PUT as putPhoto } from "@/app/api/photos/[id]/route";
import { newId } from "@/lib/id";
import { getDb } from "@/server/db";
import { photoPath, removeUnusedPhotos } from "@/server/photos";
import { extras, extraVersions, photos } from "@/server/schema";
import { businessIdOf, ctx, makeAccount, makeJob, req, type Account } from "./helpers";

let owner: Account;
let businessId: string;
let jobId: string;
let number = 0;

beforeAll(async () => {
  owner = await makeAccount();
  businessId = businessIdOf(owner);
  jobId = await makeJob(owner);
});

function newExtra(photoIds: string[] = []): string {
  const id = newId();
  getDb().insert(extras).values({ id, businessId, jobId, number: ++number }).run();
  getDb().insert(extraVersions).values({
    id: newId(), extraId: id, number: 1, reason: "client_asked", currency: "GBP", taxMode: "none", taxName: "Tax", taxRateMilliPct: 0,
    photoIdsJson: JSON.stringify(photoIds),
  }).run();
  return id;
}

const put = (extraId: string, bytes: Buffer, { id = newId(), cookie = owner.cookie, type = "image/jpeg" } = {}) =>
  putPhoto(req(`/api/photos/${id}?extraId=${extraId}`, { method: "PUT", cookie, raw: new Uint8Array(bytes), headers: { "content-type": type } }), ctx({ id }));
const get = (id: string, cookie = owner.cookie, query = "") => getPhoto(req(`/api/photos/${id}${query}`, { cookie }), ctx({ id }));

const plain = (width = 60, height = 40) => sharp({ create: { width, height, channels: 3, background: "#4477aa" } });

describe("uploading", () => {
  it("drops GPS and other metadata, and turns the picture upright", async () => {
    // Left half red, right half blue, and a note saying "turn 90 degrees".
    const source = await sharp({ create: { width: 80, height: 40, channels: 3, background: "#ff0000" } })
      .composite([{ input: { create: { width: 40, height: 40, channels: 3, background: "#0000ff" } }, left: 40, top: 0 }])
      .jpeg({ quality: 95 })
      .withExif({ IFD0: { Copyright: "SECRET-OWNER", Orientation: "6" }, IFD3: { GPSLatitudeRef: "N", GPSLatitude: "51/1 30/1 0/1" } })
      .withMetadata({ orientation: 6 })
      .toBuffer();
    expect((await sharp(source).metadata()).exif).toBeDefined();
    const id = newId();
    const response = await put(newExtra(), source, { id });
    expect(response.status).toBe(200);
    expect((await response.json()).photo).toMatchObject({ width: 40, height: 80 });

    for (const query of ["", "?size=thumb"]) {
      const served = Buffer.from(await (await get(id, owner.cookie, query)).arrayBuffer());
      const meta = await sharp(served).metadata();
      expect(meta.format).toBe("jpeg");
      expect(meta.exif).toBeUndefined();
      expect(meta.orientation).toBeUndefined();
      expect(served.includes("SECRET-OWNER")).toBe(false);
      const top = await sharp(served).extract({ left: 15, top: 10, width: 4, height: 4 }).raw().toBuffer();
      expect(top[0]).toBeGreaterThan(200);
      const bottom = await sharp(served).extract({ left: 15, top: 65, width: 4, height: 4 }).raw().toBuffer();
      expect(bottom[2]).toBeGreaterThan(200);
    }
  });

  it("makes big photos smaller", async () => {
    const id = newId();
    const response = await put(newExtra(), await plain(4000, 3000).jpeg().toBuffer(), { id });
    expect((await response.json()).photo).toMatchObject({ width: 2048, height: 1536 });
    expect((await sharp(photoPath(businessId, id, "thumb")).metadata()).width).toBe(480);
  });

  it("takes PNG and WebP, and turns them into JPEG", async () => {
    for (const bytes of [await plain().png().toBuffer(), await plain().webp().toBuffer()]) {
      const id = newId();
      expect((await put(newExtra(), bytes, { id })).status).toBe(200);
      expect((await get(id)).headers.get("content-type")).toBe("image/jpeg");
    }
  });

  it("refuses anything that isn't a JPEG, PNG or WebP photo, whatever it claims to be", async () => {
    const gif = await plain().gif().toBuffer();
    const heic = Buffer.concat([Buffer.from([0, 0, 0, 24]), Buffer.from("ftypheic\0\0\0\0mif1heic"), Buffer.alloc(200)]);
    const twoFrames = Buffer.alloc(20 * 40 * 3, 80).fill(200, 20 * 20 * 3);
    const frames = await sharp(twoFrames, { raw: { width: 20, height: 40, channels: 3, pageHeight: 20 } }).webp().toBuffer();
    const png = await plain().png().toBuffer();
    const cases: Record<string, Buffer> = {
      svg: Buffer.from('<svg xmlns="http://www.w3.org/2000/svg" width="9" height="9"><rect width="9" height="9"/></svg>'),
      "svg after a gap": Buffer.from('  <?xml version="1.0"?><svg xmlns="http://www.w3.org/2000/svg" width="9" height="9"/>'),
      gif,
      heic,
      avif: await plain().avif().toBuffer(),
      pdf: Buffer.from("%PDF-1.7\n"),
      html: Buffer.from("<script>alert(1)</script>"),
      empty: Buffer.alloc(0),
      "animated webp": frames,
      "animated png": Buffer.concat([png.subarray(0, 33), Buffer.from([0, 0, 0, 8]), Buffer.from("acTL"), Buffer.alloc(12), png.subarray(33)]),
    };
    for (const [name, bytes] of Object.entries(cases)) {
      const response = await put(newExtra(), bytes);
      expect(response.status, name).toBe(415);
    }
  });

  it("refuses a damaged photo", async () => {
    const good = await plain(400, 400).jpeg().toBuffer();
    expect((await put(newExtra(), good.subarray(0, 300))).status).toBe(422);
  });

  it("stops at 8 MB plus one byte", async () => {
    const jpeg = await plain().jpeg().toBuffer();
    const padded = (size: number) => Buffer.concat([jpeg, Buffer.alloc(size - jpeg.length)]);
    expect((await put(newExtra(), padded(8 * 1024 * 1024))).status).toBe(200);
    expect((await put(newExtra(), padded(8 * 1024 * 1024 + 1))).status).toBe(413);
  });

  it("refuses a small file that would unpack into a huge picture", async () => {
    const bomb = await plain(8000, 5001).png({ compressionLevel: 9 }).toBuffer();
    expect(bomb.length).toBeLessThan(2 * 1024 * 1024);
    expect([413, 422]).toContain((await put(newExtra(), bomb)).status);
  });

  it("gives the first result for a repeat, even two at the same moment, and refuses different bytes", async () => {
    const [extra, id, bytes] = [newExtra(), newId(), await plain().jpeg().toBuffer()];
    const both = await Promise.all([put(extra, bytes, { id }), put(extra, bytes, { id })]);
    expect(both.map((r) => r.status)).toEqual([200, 200]);
    expect((await put(extra, bytes, { id })).status).toBe(200);
    expect((await put(extra, await plain(61, 40).jpeg().toBuffer(), { id })).status).toBe(409);
    expect((await put(newExtra(), bytes, { id })).status).toBe(409);
    const files = fs.readdirSync(path.dirname(photoPath(businessId, id)));
    expect(files.filter((f) => f.startsWith(id))).toHaveLength(2);
    expect(files.filter((f) => f.endsWith(".tmp"))).toEqual([]);
  });

  it("allows six photos an extra, and always the ones its draft lists", async () => {
    const listed = newId();
    const [extra, bytes] = [newExtra([listed]), await plain().jpeg().toBuffer()];
    for (let i = 0; i < 6; i++) expect((await put(extra, bytes)).status).toBe(200);
    expect((await put(extra, bytes)).status).toBe(409);
    expect((await put(extra, bytes, { id: listed })).status).toBe(200);
  });
});

describe("who may see and send photos", () => {
  it("answers 404 for someone else's photo or extra, and 401 when signed out", async () => {
    const other = await makeAccount("Rival Tiling");
    const [extra, id, bytes] = [newExtra(), newId(), await plain().jpeg().toBuffer()];
    await put(extra, bytes, { id });
    expect((await get(id, other.cookie)).status).toBe(404);
    expect((await get(id, "")).status).toBe(401);
    expect((await put(extra, bytes, { cookie: other.cookie })).status).toBe(404);
    expect((await get("..%2F..%2Fextranod.db")).status).toBe(404);
    const served = await get(id);
    expect(served.headers.get("cache-control")).toBe("private, no-store");
    expect(served.headers.get("x-content-type-options")).toBe("nosniff");
  });
});

describe("cleaning up", () => {
  it("removes photos nobody has used for a week, and keeps the rest", async () => {
    const [kept, dropped, fresh] = [newId(), newId(), newId()];
    const [extra, bytes] = [newExtra([kept]), await plain().jpeg().toBuffer()];
    for (const id of [kept, dropped]) await put(extra, bytes, { id });
    getDb().update(photos).set({ createdAt: "2026-01-01T00:00:00.000Z" }).run();
    await put(extra, bytes, { id: fresh });
    removeUnusedPhotos(Date.now(), true);
    expect(fs.existsSync(photoPath(businessId, dropped))).toBe(false);
    expect((await get(dropped)).status).toBe(404);
    expect((await get(kept)).status).toBe(200);
    expect((await get(fresh)).status).toBe(200);
  });
});
