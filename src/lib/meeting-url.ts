/** Meeting media is fetched server-side, so only this app's Cloudinary URLs are allowed. */
export function isAllowedMeetingUrl(url: string) {
  try {
    const parsed = new URL(url);
    if (parsed.protocol !== "https:") return false;
    const host = parsed.hostname.toLowerCase();
    const cloud = process.env.NEXT_PUBLIC_CLOUDINARY_CLOUD_NAME?.trim();
    const isCloudinaryHost =
      host === "res.cloudinary.com" || host.endsWith(".res.cloudinary.com");
    if (!isCloudinaryHost) return false;
    if (!cloud) return process.env.NODE_ENV !== "production";
    const segments = parsed.pathname.split("/").filter(Boolean);
    return segments[0] === cloud;
  } catch {
    return false;
  }
}
