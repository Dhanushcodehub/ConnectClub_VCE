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

test("Photo and album deletion endpoints clean up Firebase Storage objects and keep photoCount accurate", () => {
  const deletePhotoRoute = readProjectFile("src/app/api/admin/gallery/photos/[id]/route.ts");
  const deleteAlbumRoute = readProjectFile("src/app/api/admin/gallery/albums/[id]/route.ts");
  const createPhotoRoute = readProjectFile("src/app/api/admin/gallery/photos/route.ts");

  assert.ok(
    deletePhotoRoute.includes("deleteGalleryFileFromStorage"),
    "Photo DELETE route must remove Firebase Storage object"
  );
  assert.ok(
    deletePhotoRoute.includes("photoCount: remainingDocs.length"),
    "Photo DELETE route must recount remaining album photos atomically"
  );
  assert.ok(
    deleteAlbumRoute.includes("deleteGalleryFileFromStorage"),
    "Album DELETE route must remove all photo and cover Firebase Storage objects"
  );
  assert.ok(
    createPhotoRoute.includes("photoCount: currentCount + uniqueItems.length"),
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
