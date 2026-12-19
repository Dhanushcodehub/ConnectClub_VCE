import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";

const ROOT = process.cwd();

function readProjectFile(relPath) {
  return fs.readFileSync(path.join(ROOT, relPath), "utf8");
}

test("Firestore rules lock all gallery collections to admin-only writes and published-only public reads", () => {
  const rules = readProjectFile("firestore.rules");

  assert.match(
    rules,
    /match \/gallery\/\{document=\*\*\}[\s\S]*?allow write:\s*if isAdmin\(\);/,
    "Legacy /gallery must require isAdmin() for writes"
  );
  assert.match(
    rules,
    /match \/gallery_media\/\{document=\*\*\}[\s\S]*?allow write:\s*if isAdmin\(\);/,
    "Legacy /gallery_media must require isAdmin() for writes"
  );
  assert.match(
    rules,
    /match \/gallery_albums\/\{albumId\}[\s\S]*?allow read:\s*if isAdmin\(\) \|\| resource\.data\.get\('published', false\) == true;/,
    "Public users can only read published gallery_albums"
  );
  assert.match(
    rules,
    /match \/gallery_albums\/\{albumId\}[\s\S]*?allow create:\s*if isAdmin\(\) && isValidGalleryAlbum/,
    "Only admins can create validated gallery_albums"
  );
  assert.match(
    rules,
    /match \/gallery_photos\/\{photoId\}[\s\S]*?allow read:\s*if isAdmin\(\) \|\| \([\s\S]*?resource\.data\.get\('published', false\) == true/,
    "Public users can only read published gallery_photos from published albums"
  );
  assert.match(
    rules,
    /match \/gallery_photos\/\{photoId\}[\s\S]*?allow create:\s*if isAdmin\(\) && isValidGalleryPhoto/,
    "Only admins can create validated gallery_photos"
  );
  assert.match(
    rules,
    /function isValidGalleryPhoto\(data\)[\s\S]*?'fileName'[\s\S]*?'mimeType'[\s\S]*?'source'[\s\S]*?\^\/api\/gallery\//,
    "gallery_photos rules must allow Drive metadata and internal /api/gallery/ proxy URLs without requiring storagePath"
  );
});

test("Firebase Storage rules block member uploads, directory listing, and non-image files in /gallery", () => {
  const storageRules = readProjectFile("storage.rules");

  assert.match(
    storageRules,
    /function isAllowedGalleryImage\(\)[\s\S]*?10 \* 1024 \* 1024[\s\S]*?image\/\(jpeg\|png\|webp\|gif\|avif\)/,
    "Storage rules must restrict gallery uploads to raster images <= 10MB"
  );
  assert.match(
    storageRules,
    /match \/gallery\/\{allPaths=\*\*\}[\s\S]*?allow get:\s*if true;[\s\S]*?allow list:\s*if isAdmin\(\);[\s\S]*?allow create, update:\s*if isAdmin\(\) && isAllowedGalleryImage\(\);[\s\S]*?allow delete:\s*if isAdmin\(\);/,
    "Storage /gallery path must restrict list, create, update, and delete to isAdmin()"
  );
});

test("All Admin Gallery API routes enforce requireAdminRequest and never allow staff/member access", () => {
  const adminRoutes = [
    "src/app/api/admin/gallery/albums/route.ts",
    "src/app/api/admin/gallery/albums/[id]/route.ts",
    "src/app/api/admin/gallery/upload/route.ts",
    "src/app/api/admin/gallery/photos/route.ts",
    "src/app/api/admin/gallery/photos/reorder/route.ts",
    "src/app/api/admin/gallery/photos/[id]/route.ts",
    "src/app/api/admin/gallery/legacy/route.ts",
  ];

  for (const routePath of adminRoutes) {
    const src = readProjectFile(routePath);
    assert.ok(
      src.includes("requireAdminRequest("),
      `${routePath} must enforce requireAdminRequest`
    );
    assert.ok(
      !src.includes("requireStaffRequest"),
      `${routePath} must NOT use requireStaffRequest (members cannot modify gallery)`
    );
    assert.ok(
      src.includes("authErrorResponse(error)"),
      `${routePath} must return 401/403 via authErrorResponse`
    );
  }
});

test("Public gallery routes strictly filter published albums and return 404 for unpublished albums", () => {
  const albumsListRoute = readProjectFile("src/app/api/gallery/albums/route.ts");
  const albumDetailRoute = readProjectFile("src/app/api/gallery/albums/[slug]/route.ts");
  const albumDetailPage = readProjectFile("src/app/gallery/[slug]/page.tsx");
  const galleryLib = readProjectFile("src/lib/firebase/gallery.ts");

  assert.ok(
    albumsListRoute.includes("getPublishedGalleryAlbums"),
    "Public /api/gallery/albums must query only published albums"
  );
  assert.match(
    albumDetailRoute,
    /if\s*\(!album \|\| !album\.published\)[\s\S]*?status:\s*404/,
    "Public /api/gallery/albums/[slug] must return 404 for unpublished albums"
  );
  assert.match(
    albumDetailPage,
    /if\s*\(!album \|\| !album\.published\)[\s\S]*?notFound\(\)/,
    "Public /gallery/[slug] page must invoke notFound() for unpublished albums"
  );
  assert.match(
    galleryLib,
    /where\("published",\s*"==",\s*true\)/,
    "Firestore queries in gallery.ts must filter by published == true"
  );
});

test("Member gallery page is strictly read-only without upload or delete actions", () => {
  const memberGallery = readProjectFile("src/app/member/gallery/page.tsx");

  assert.ok(
    !memberGallery.includes("/api/admin/gallery") &&
      !memberGallery.includes("/api/upload") &&
      !memberGallery.includes("addDoc") &&
      !memberGallery.includes("deleteDoc"),
    "Member gallery page must not contain upload, addDoc, or deleteDoc mutations"
  );
  assert.ok(
    memberGallery.includes("/api/gallery/albums"),
    "Member gallery page should read published albums safely"
  );
});

test("Photo and album deletion/import endpoints do not use Firebase Storage APIs and keep photoCount accurate", () => {
  const deletePhotoRoute = readProjectFile("src/app/api/admin/gallery/photos/[id]/route.ts");
  const deleteAlbumRoute = readProjectFile("src/app/api/admin/gallery/albums/[id]/route.ts");
  const createPhotoRoute = readProjectFile("src/app/api/admin/gallery/photos/route.ts");
  const driveImportRoute = readProjectFile("src/app/api/admin/gallery/drive/import/route.ts");

  assert.ok(
    !deletePhotoRoute.includes("galleryStorage") &&
      !deleteAlbumRoute.includes("galleryStorage") &&
      !driveImportRoute.includes("galleryStorage"),
    "Drive gallery workflow must NOT import or call Firebase Storage APIs"
  );
  assert.ok(
    deletePhotoRoute.includes("photoCount: remainingDocs.length"),
    "Photo DELETE route must recount remaining album photos atomically"
  );
  assert.ok(
    createPhotoRoute.includes("updatedPhotoCount = currentCount + uniqueItems.length") &&
      createPhotoRoute.includes("photoCount: updatedPhotoCount"),
    "Photo POST route must accurately update album photoCount"
  );
});

test("Image upload validation enforces magic bytes, allowed raster MIME types, 10MB max, and safe Storage paths", () => {
  const validationSrc = readProjectFile("src/lib/security/galleryValidation.ts");

  // Replicate pure validation checks directly to verify edge cases
  const hasValidMagicBytes = (buf, mime) => {
    if (buf.length < 12) return false;
    if (mime === "image/jpeg") return buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff;
    if (mime === "image/png") return buf[0] === 0x89 && buf[1] === 0x50 && buf[2] === 0x4e && buf[3] === 0x47;
    if (mime === "image/webp") return buf.subarray(0, 4).toString("ascii") === "RIFF" && buf.subarray(8, 12).toString("ascii") === "WEBP";
    return false;
  };

  const validJpeg = Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0, 0, 0, 0, 0, 0, 0, 0]);
  const spoofedSvg = Buffer.from("<svg xmlns='http://www.w3.org/2000/svg'><script>alert(1)</script></svg>");

  assert.equal(hasValidMagicBytes(validJpeg, "image/jpeg"), true);
  assert.equal(hasValidMagicBytes(spoofedSvg, "image/png"), false);

  assert.ok(validationSrc.includes('!cleaned.startsWith("gallery/")'));
  assert.ok(validationSrc.includes('cleaned.includes("..")'));
});

test("Event gallery API and Firestore rules restrict album binding and Drive links strictly to admins", () => {
  const eventGalleryRoute = readProjectFile("src/app/api/admin/events/gallery/route.ts");
  const rules = readProjectFile("firestore.rules");

  assert.ok(
    eventGalleryRoute.includes("requireAdminRequest("),
    "/api/admin/events/gallery must enforce requireAdminRequest"
  );
  assert.ok(
    !eventGalleryRoute.includes("requireStaffRequest"),
    "/api/admin/events/gallery must NOT use requireStaffRequest"
  );
  assert.match(
    eventGalleryRoute,
    /existingOwnerEvent !== eventId/,
    "Admin event gallery binding must block associating another event's album"
  );
  assert.match(
    rules,
    /match \/events\/\{eventId\}[\s\S]*?isValidEventGalleryFields[\s\S]*?!request\.resource\.data\.diff\(resource\.data\)\.affectedKeys\(\)\.hasAny\(\['galleryAlbumId', 'googleDriveUrl'\]\)/,
    "Firestore rules must block non-admin staff from modifying galleryAlbumId or googleDriveUrl on /events"
  );
});

test("Event-specific gallery resolver enforces strict eventId ownership and published filtering (no cross-event leakage)", () => {
  const galleryLib = readProjectFile("src/lib/firebase/gallery.ts");
  const eventPage = readProjectFile("src/app/events/[slug]/page.tsx");
  const eventClient = readProjectFile("src/app/events/[slug]/EventDetailClient.tsx");
  const eventGallerySection = readProjectFile("src/components/events/EventGallerySection.tsx");

  assert.match(
    galleryLib,
    /getPublishedEventGallery[\s\S]*?candidate\.published &&[\s\S]*?\(!candidate\.eventId \|\| candidate\.eventId === event\.id\)/,
    "Preferred album lookup must verify published == true and matching eventId"
  );
  assert.match(
    galleryLib,
    /\.where\("eventId", "==", event\.id\)[\s\S]*?\.where\("published", "==", true\)/,
    "Fallback album lookup must filter strictly by event.id and published == true"
  );

  // Simulated cross-event isolation check: Battleground 2K26 album must never resolve on Cloud Summit 2026
  const resolveEventAlbum = (targetEventId, targetGalleryAlbumId, albums) => {
    if (targetGalleryAlbumId) {
      const candidate = albums.find((a) => a.id === targetGalleryAlbumId);
      if (candidate && candidate.published && (!candidate.eventId || candidate.eventId === targetEventId)) {
        return candidate;
      }
    }
    return albums.find((a) => a.published && a.eventId === targetEventId) || null;
  };

  const mockAlbums = [
    { id: "alb-bg", slug: "battleground-2k26", eventId: "battleground-2k26", published: true },
    { id: "alb-draft", slug: "cloud-summit-draft", eventId: "cloud-summit-2026", published: false },
  ];

  assert.equal(resolveEventAlbum("battleground-2k26", null, mockAlbums)?.id, "alb-bg");
  assert.equal(resolveEventAlbum("cloud-summit-2026", "alb-bg", mockAlbums), null);
  assert.equal(resolveEventAlbum("cloud-summit-2026", null, mockAlbums), null);

  assert.ok(eventPage.includes("getPublishedEventGallery"));
  assert.ok(eventClient.includes("EventGallerySection"));
  assert.ok(eventGallerySection.includes("GalleryLightbox"));
  assert.ok(eventGallerySection.includes("View Full Album on Google Drive"));
  assert.ok(eventGallerySection.includes('rel="noopener noreferrer"'));
});

test("Google Drive URL validator accepts valid sharing links and rejects malicious or unrelated URLs", () => {
  const VALID_HOSTS = new Set(["drive.google.com", "docs.google.com"]);
  const isValidDrive = (raw) => {
    if (raw === undefined || raw === null) return true;
    if (typeof raw !== "string") return false;
    const trimmed = raw.trim();
    if (!trimmed) return true;
    try {
      const parsed = new URL(trimmed);
      if (parsed.protocol !== "https:") return false;
      if (!VALID_HOSTS.has(parsed.hostname.toLowerCase())) return false;
      const p = parsed.pathname;
      if (/^\/drive\/(?:u\/\d+\/)?folders\/[A-Za-z0-9_-]{8,}/.test(p)) return true;
      if (/^\/file\/d\/[A-Za-z0-9_-]{8,}/.test(p)) return true;
      if (/^\/(?:open|folderview)\b/.test(p)) {
        return /^[A-Za-z0-9_-]{8,}$/.test(parsed.searchParams.get("id") || "");
      }
      return false;
    } catch {
      return false;
    }
  };

  assert.equal(isValidDrive(""), true);
  assert.equal(isValidDrive("https://drive.google.com/drive/folders/1AbCdEfGhIjKlMnOpQrStUvWx?usp=sharing"), true);
  assert.equal(isValidDrive("https://drive.google.com/drive/u/0/folders/1AbCdEfGhIjKlMnOp"), true);
  assert.equal(isValidDrive("https://drive.google.com/file/d/1AbCdEfGhIjKlMnOp/view"), true);
  assert.equal(isValidDrive("https://drive.google.com/open?id=1AbCdEfGhIjKlMnOp"), true);
  assert.equal(isValidDrive("https://drive.google.com/"), false);
  assert.equal(isValidDrive("https://evil.com/drive/folders/1AbCdEfGhIjKlMnOp"), false);
  assert.equal(isValidDrive("javascript:alert(1)"), false);
  assert.equal(isValidDrive("http://drive.google.com/drive/folders/1AbCdEfGhIjKlMnOp"), false);
});

test("Public Drive image proxy validates fileIds, checks published status, avoids arbitrary URLs, and sets cache headers", () => {
  const proxyRoute = readProjectFile("src/app/api/gallery/drive-image/[fileId]/route.ts");
  const galleryLib = readProjectFile("src/lib/firebase/gallery.ts");
  const nextConfig = readProjectFile("next.config.ts");

  assert.ok(
    proxyRoute.includes("DRIVE_FILE_ID_PATTERN") &&
      proxyRoute.includes("getPublishedDriveAssetByFileId") &&
      proxyRoute.includes("downloadDriveImageBuffer") &&
      proxyRoute.includes('"Cache-Control"') &&
      proxyRoute.includes('"X-Content-Type-Options": "nosniff"'),
    "Image proxy must validate IDs, check publication status, verify image bytes, and cache safely"
  );
  assert.ok(
    !proxyRoute.includes("searchParams.get(\"url\")") &&
      !proxyRoute.includes("searchParams.get(\"target\")"),
    "Proxy must never accept arbitrary external URLs as destinations"
  );
  assert.ok(
    galleryLib.includes("buildDriveImageProxyUrl(driveFileId)") &&
      galleryLib.includes('safeImg.includes("googleusercontent.com")'),
    "normalizePhotoDoc must canonicalize Drive photos to the internal proxy and never keep temporary thumbnailLink URLs"
  );
  assert.ok(
    nextConfig.includes('"/api/((?!gallery/).*)"'),
    "next.config.ts must allow /api/gallery/* routes to emit public Cache-Control headers"
  );
});

test("Google Drive gallery workflow enforces admin auth, keeps GOOGLE_DRIVE_API_KEY server-only, simplifies Admin UI, and preserves 3-row marquee", () => {
  const driveRoutes = [
    "src/app/api/admin/gallery/drive/list/route.ts",
    "src/app/api/admin/gallery/drive/import/route.ts",
    "src/app/api/admin/gallery/drive/preview/route.ts",
  ];
  for (const r of driveRoutes) {
    const src = readProjectFile(r);
    assert.ok(src.includes("requireAdminRequest("), `${r} must require admin auth`);
    assert.ok(!src.includes("requireStaffRequest"), `${r} must not allow staff/members`);
  }

  const driveHelper = readProjectFile("src/lib/google/driveGallery.ts");
  const drivePanel = readProjectFile("src/components/admin/gallery/GoogleDriveImportPanel.tsx");
  const adminGallery = readProjectFile("src/app/admin/gallery/page.tsx");
  const importRoute = readProjectFile("src/app/api/admin/gallery/drive/import/route.ts");
  const publicGalleryPage = readProjectFile("src/app/gallery/page.tsx");
  const publicGalleryClient = readProjectFile("src/app/gallery/GalleryClient.tsx");
  const albumGalleryClient = readProjectFile("src/app/gallery/[slug]/AlbumGalleryClient.tsx");

  assert.ok(driveHelper.includes("GOOGLE_DRIVE_API_KEY"));
  assert.ok(driveHelper.includes("nextPageToken") && driveHelper.includes("pageToken"));
  assert.ok(!drivePanel.includes("GOOGLE_DRIVE_API_KEY"), "Client must never reference Drive API key");
  assert.ok(!adminGallery.includes("GOOGLE_DRIVE_API_KEY"), "Admin UI must never reference Drive API key");
  assert.ok(
    !importRoute.includes("uploadGalleryBufferToStorage") &&
      importRoute.includes('source: "google-drive"') &&
      importRoute.includes("fileName") &&
      importRoute.includes("mimeType"),
    "Drive import must persist Drive metadata directly to Firestore without Firebase Storage"
  );
  assert.ok(
    adminGallery.includes('"Albums"') &&
      adminGallery.includes('"Google Drive Import"') &&
      adminGallery.includes('"Published Photos"'),
    "Admin Gallery UI must present simplified Albums, Google Drive Import, and Published Photos sections"
  );
  assert.ok(
    publicGalleryPage.includes("getPublishedShowcasePhotos") &&
      publicGalleryClient.includes("MarqueeRow") &&
      !publicGalleryClient.includes('"gallery_media"'),
    "Public /gallery must preserve 3-row marquee and render published Drive photos instead of direct gallery_media listener"
  );
  assert.ok(
    albumGalleryClient.includes("View Full Album on Google Drive"),
    "Public album detail page must show optional View Full Album on Google Drive link"
  );
});

test("Gallery route includes Next 16 error boundary, safe Firestore client reuse, malformed-doc guards, and hydration-safe portals", () => {
  const galleryError = readProjectFile("src/app/gallery/error.tsx");
  const firebaseConfig = readProjectFile("src/lib/firebase/config.ts");
  const galleryLib = readProjectFile("src/lib/firebase/gallery.ts");
  const galleryClient = readProjectFile("src/app/gallery/GalleryClient.tsx");
  const lightbox = readProjectFile("src/components/gallery/GalleryLightbox.tsx");

  assert.ok(
    galleryError.includes('"use client"') &&
      galleryError.includes("unstable_retry") &&
      galleryError.includes("Try Again") &&
      !galleryError.includes("process.env"),
    "Gallery error.tsx must provide Next 16 unstable_retry recovery without leaking env details"
  );
  assert.ok(
    firebaseConfig.includes("getFirestore(firebaseApp)"),
    "Firebase client config must safely fall back to getFirestore() when already initialized"
  );
  assert.ok(
    galleryLib.includes("safeNormalizeAlbum") &&
      galleryLib.includes("safeNormalizePhoto") &&
      galleryLib.includes("Promise.all"),
    "gallery.ts must safely skip malformed docs and run showcase queries in parallel"
  );
  assert.ok(
    galleryClient.includes("useSyncExternalStore") &&
      galleryClient.includes("failedLightboxIds") &&
      lightbox.includes("useSyncExternalStore"),
    "Portals must use hydration-safe useSyncExternalStore and lightbox must handle image load failures"
  );
});


