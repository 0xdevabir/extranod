import { uuid } from "@/lib/schemas";
import { ownerRoute, readBody } from "@/server/api";
import { AppError, notFound } from "@/server/errors";
import { getPhoto, MAX_UPLOAD_BYTES, photoResponse, savePhoto } from "@/server/photos";

const id = (value: unknown) => {
  const result = uuid.safeParse(value);
  if (!result.success) throw notFound();
  return result.data;
};

export const PUT = ownerRoute<{ id: string }>(async ({ request, session, params }) => {
  const photoId = id(params.id);
  const extraId = id(new URL(request.url).searchParams.get("extraId"));
  const bytes = await readBody(request, MAX_UPLOAD_BYTES);
  if (!bytes) throw new AppError(413, "photo_big", "That photo is over 8 MB. Take it again with the camera button.");
  const photo = await savePhoto(session.businessId, extraId, photoId, bytes);
  return { photo: { id: photo.id, width: photo.width, height: photo.height } };
});

export const GET = ownerRoute<{ id: string }>(({ request, session, params }) => {
  const photo = getPhoto(session.businessId, id(params.id));
  const size = new URL(request.url).searchParams.get("size") === "thumb" ? "thumb" : "full";
  return photoResponse(session.businessId, photo.id, size);
});
