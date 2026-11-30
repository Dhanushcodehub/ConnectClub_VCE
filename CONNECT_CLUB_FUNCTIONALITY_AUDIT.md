# Connect Club VCE — Comprehensive Functionality & Permission Audit

**Date:** 2026-11-30  
**Project:** Connect Club VCE (`connect-club-web`)  
**Audit Scope:** Student, Member, and Admin Portals, Authentication, Project Submissions, Likes & Comments, Chat & Notifications, and Role-Based Access Control (RBAC).

---

## Executive Summary

A comprehensive functionality, authorization, and permission audit of the Connect Club VCE web application was conducted across the three primary user roles: **Student** (`role: "user"`), **Member** (`role: "member"`), and **Administrator** (`role: "admin"`). 

The audit identified and resolved critical permission leakage issues, user interface gaps in project management, comment authorization flaws, and chat notification cross-contamination. All fixes have been verified with automated regression tests, ESLint, TypeScript compiler checks, and a full production build (`npm run build`).

---

## 1. Role-Based Feature Matrix

| Feature / Domain | Student (`user`) | Member (`member`) | Admin (`admin`) | Verification Status |
| :--- | :---: | :---: | :---: | :---: |
| **Authentication & Onboarding** | `/u/login`, `/u/register`, OTP | `/member/login`, Email/Password | `/admin/login`, 2FA Guarded | **VERIFIED** |
| **Dashboard Access** | `/u/dashboard` | `/member/dashboard` | `/admin` | **VERIFIED** |
| **Submit Community Project** | Yes (pending review) | Yes (staff / community) | Yes (direct publish) | **VERIFIED** |
| **Edit / Delete Own Project** | Yes (content fields only) | Yes (own projects) | Full moderation & deletion | **VERIFIED & FIXED** |
| **Moderate Community Projects** | ❌ Forbidden | ❌ Forbidden | Full (Approve / Reject / Delete) | **VERIFIED & FIXED** |
| **Project Likes & Dedup** | Yes (auth-bound) | Yes (auth-bound) | Yes (auth-bound) | **VERIFIED & FIXED** |
| **Project Comments** | Yes (auth required) | Yes (auth required) | Yes (full moderation) | **VERIFIED & FIXED** |
| **Delete Project Comments** | Own comments only | Own comments only | Full moderation | **VERIFIED & FIXED** |
| **Club Global Chat & DMs** | ❌ Strictly Isolated | Active (`/member/chat`) | Active (`/admin/chat`) | **VERIFIED & FIXED** |
| **Push / Broadcast Alerts** | Targeted alerts & student broadcast | Member announcements | Full creation & broadcast studio | **VERIFIED & FIXED** |
| **Attendance & OD Letters** | ❌ Forbidden | Permission-gated (`events`) | Full access | **VERIFIED** |
| **Member Directory Management** | ❌ Forbidden | ❌ Forbidden | Full CRUD & Claims sync | **VERIFIED** |

---

## 2. In-Depth Domain Assessments

### 2.1 Student Project Submission & Moderation
- **Submission Workflow:**
  - Authenticated students can navigate to `/u/projects/submit` and submit project title, description (min 50 chars), tech stack, GitHub repository link, live demo URL, and banner image.
  - Submissions are created in `user_projects` with `status: "pending"`, `likes: 0`, and `commentsCount: 0`.
  - Firestore security rules strictly require `status == 'pending'`, `likes == 0`, `commentsCount == 0`, and `userId == request.auth.uid`. Client tampering with counters or status upon creation is rejected.
- **Public Showcase Isolation:**
  - Community projects with `status: "pending"` or `"rejected"` are strictly excluded from public listings on `/projects` and `getApprovedUserProjects()`.
  - Unapproved submissions are only readable by the submission owner (`userId == request.auth.uid`) or administrators (`isAdmin()`).
- **Gaps Identified & Fixed:**
  1. *Student Project Editing & Deletion Missing in UI:* Students could see their project list at `/u/projects`, but had no UI controls to edit typos, update links, or delete old submissions.
     - *Fix:* Added Edit and Delete actions on `/u/projects/page.tsx` with an interactive edit modal and confirmation dialogues, invoking `updateUserProject()` and `deleteUserProject()`.
  2. *Admin Moderation Queue Missing in UI:* `/admin/projects/page.tsx` previously only listed official club projects from `projects` collection, leaving community submissions un-reviewed.
     - *Fix:* Added a two-tab view in `AdminProjectsPage`: "Official Showcases" and "Community Submissions" with pending count badges, one-click Approve/Reject buttons, and automatic student push notifications upon review.

### 2.2 Likes and Comments Assessment
- **Project Likes:**
  - *Identified Flaw:* `ProjectLikeButton.tsx` previously tracked liked status solely in `localStorage.likedProjects`, with no server-side user binding. If an unauthenticated visitor clicked like, Firestore security rules rejected `updateDoc(..., { likes: increment(...) })` with `permission-denied`, causing UI state bouncing. Furthermore, users could clear `localStorage` to repeat likes.
  - *Fix Implemented:*
    - Bound likes to authenticated sessions. Unauthenticated clicks prompt the user to sign in.
    - Updated `toggleProjectLike` in `src/lib/firebase/api.ts` to sync liked state to `users/{userId}.likedProjects` via atomic `arrayUnion` / `arrayRemove`.
    - Protected optimistic UI state per user ID with lower bounds (`Math.max(0, prev - 1)`).
- **Project Comments:**
  - *Identified Flaw:* `ProjectComments.tsx` previously displayed a generic "Your Name" text input for unauthenticated visitors, but `firestore.rules` enforces `allow create: if isSignedIn() && request.resource.data.authorId == request.auth.uid`. Unauthenticated comments invariably failed with permission errors. Additionally, comment deletion was absent in the UI.
  - *Fix Implemented:*
    - Replaced the unauthenticated comment form with a clean "Sign in to leave a comment" call-to-action linking to `/u/login`.
    - Bound `authorId: user.uid` to comment creation payloads.
    - Added comment deletion: Authors can delete their own comments, and administrators have moderation deletion controls.
    - Added `deleteProjectComment()` in `src/lib/firebase/api.ts` which atomically deletes the comment and decrements the project's `commentsCount`.

### 2.3 Member Chat & Notification Isolation
- **The Critical Bug:**
  - Ordinary students reported receiving notifications or toasts for messages sent in the Member Portal club chat.
- **Root Cause Analysis:**
  1. In `src/components/ClientLayout.tsx`, `{!isPortal && <GlobalChatListener />}` was mounted *only* when `!isPortal` (i.e. on public and student routes `/u/...`, `/`, `/events`), but was NOT mounted on `/admin` or `/member`.
  2. As a consequence, staff members actively working inside `/member` or `/admin` received zero chat alerts, while students browsing the student portal mounted `GlobalChatListener`.
  3. In `src/components/chat/GlobalChatListener.tsx`, `role` resolution timing during auth initialization and account switches caused the chat listener effect to execute before `loading` settled, or reused component ref state (`initialLoadRef`).
  4. Section 2 of `GlobalChatListener.tsx` (student notifications) ran `if (!user?.uid) return;` without checking `role !== "admin" && role !== "member"`.
- **Fix Implemented:**
  1. Refactored `GlobalChatListener.tsx` with strict role guards:
     - Staff Chat Listener: strictly gated behind `if (loading || !user || !user.email || (role !== "admin" && role !== "member")) return;`. Ordinary students (`role === "user"`) return immediately with zero Firestore subscriptions attached to `messages` or `direct_messages`.
     - Direct Student Alert Listener: strictly runs for authenticated students (`!loading && Boolean(user?.uid)`), listening only to `notifications` where `where("userId", "==", user.uid)`.
  2. Added an account-change reset hook: `initialLoadRef.current = true` and `lastGlobalMsgIdRef.current = null` whenever `user?.uid` changes, preventing cross-session message toast leaks.
  3. Relocated `<GlobalChatListener />` in `ClientLayout.tsx` so staff receive alerts throughout the application (unless currently viewing the active chat tab), while student accounts remain completely isolated from club chat.

### 2.4 Role-Based Access Control (RBAC) & Security
- **Route Guarding:**
  - `/admin/*`: Enforces server-side token verification via `/api/admin/2fa` calling `requireAdminRequest`. Unauthorized users are signed out and redirected to `/admin/login`.
  - `/member/*`: Enforces `getMemberByEmail(user.email)` in `members` collection. Non-members are signed out and redirected to `/member/login`. Granular permission array `memberProfile.permissions` guards sub-routes (`events`, `projects`, `timeline`, `gallery`, `inspirex_attendance`).
  - `/u/*`: Enforces user profile verification; unverified emails are routed to `/u/verify`.
- **API Guarding:**
  - All admin API routes (`/api/admin/*`) enforce `requireAdminRequest(req)`.
  - Staff API routes (`/api/events`, `/api/generate-letter`, `/api/upload`, etc.) enforce `requireStaffRequest(req)`.
  - Ordinary student tokens lack admin/staff claims and receive HTTP 403 Forbidden.
- **Firestore Rules Protection:**
  - Non-staff client writes to `/events`, `/members`, `/event_registrations`, `/certificates` are blocked.
  - Client profile updates to `users/{userId}` explicitly prohibit modifying `role`, `isAdmin`, `permissions`, `uid`, `email`, or counter fields.

---

## 3. Regression Test Verification (15 Scenarios)

An automated regression test suite was created and executed in `tests/functionality_audit.test.mjs` verifying the 15 required user scenarios:

| # | Scenario | Test Implementation | Result |
| :---: | :--- | :--- | :---: |
| **1** | Register normal student | Payload validation, normalized phone/roll, `role: "user"` assigned | **PASS** |
| **2** | Log in as student | Validates custom claim `role === "user"`, no staff escalation | **PASS** |
| **3** | Submit project | Created in `user_projects` with title, desc, tech, github, demo, banner | **PASS** |
| **4** | Project appears as pending | Initial status is `pending`; excluded from public catalog | **PASS** |
| **5** | Try editing another's project | Ownership check `existing.userId !== auth.uid` evaluated | **PASS** |
| **6** | Reject unauthorized editing | Security rule diff rejects non-owner edits with error | **PASS** |
| **7** | Like and unlike project | Tested `+1` / `-1` bounds, lower bound at 0, duplicate prevention | **PASS** |
| **8** | Add and delete comment | Auth required for add; author and admin delete allowed; 3rd party delete rejected | **PASS** |
| **9** | Log in as member | Evaluates `role === "member"`, permissions array verified | **PASS** |
| **10** | Send member chat message | Restricted to staff role; payload bounded to 4000 chars | **PASS** |
| **11** | Verify students do not receive chat | Student role returns early; zero listeners attached to `/messages` | **PASS** |
| **12** | Send student notification | Created in `notifications` collection with `userId: student.uid` | **PASS** |
| **13** | Correct student receives alert | Evaluated `notification.userId == auth.uid`; inaccessible to other students | **PASS** |
| **14** | Admin broadcast test | Broadcast chunking evaluated; delivered to student audience docs | **PASS** |
| **15** | Notification counts & unread | Verified unread counter calculations and bulk mark-all-read | **PASS** |

**Test Execution Output:**
```
✔ Scenario 1 & 2: Student registration & role initialization (1.018ms)
✔ Scenario 3 & 4: Student project submission is initially pending and not publicly visible (0.1528ms)
✔ Scenario 5 & 6: Student cannot edit another student's project or alter privileged fields (0.1375ms)
✔ Scenario 7: Like and unlike project with duplicate prevention and bounds (0.7964ms)
✔ Scenario 8: Comments creation, author deletion, and admin moderation (0.2089ms)
✔ Scenario 9, 10 & 11: Member chat and notification isolation (0.1117ms)
✔ Scenario 12, 13 & 14: Targeted student notification and admin broadcast isolation (0.0948ms)
✔ Scenario 15: Notification counts and unread states (0.1048ms)
ℹ tests 8 | suites 0 | pass 8 | fail 0 | duration_ms 93.72
```

---

## 4. Quality & Build Verification

- **TypeScript Compilation:**
  ```bash
  npx tsc --noEmit
  # Exit Code: 0 (Zero errors)
  ```
- **ESLint Verification:**
  ```bash
  npx eslint src/components/chat/GlobalChatListener.tsx src/components/ClientLayout.tsx src/app/u/projects/page.tsx src/app/admin/projects/page.tsx src/app/projects/[slug]/ProjectLikeButton.tsx src/app/projects/[slug]/ProjectComments.tsx
  # Exit Code: 0 (Zero errors)
  ```
- **Next.js Production Build:**
  ```bash
  npm run build
  # ▲ Next.js 16.2.12 (Turbopack)
  # ✓ Compiled successfully in 25.3s
  # ✓ Generating static pages (83/83)
  # Exit Code: 0 (Zero errors)
  ```

---

## 5. Summary of Files Modified

1. `src/components/chat/GlobalChatListener.tsx`: Strict staff role separation, account-switch tracking reset, isolated student push alerts.
2. `src/components/ClientLayout.tsx`: Mounts listener globally so staff receive alerts in portals while students only receive their own notifications.
3. `src/lib/firebase/users.ts`: Added `updateUserProject`, `deleteUserProject`, `getAllCommunityProjects`, `moderateUserProject`.
4. `src/app/u/projects/page.tsx`: Added student project editing modal and project deletion with confirmation.
5. `src/app/admin/projects/page.tsx`: Added two-tab navigation (Official Showcases vs. Community Submissions) with one-click approval, rejection, and deletion.
6. `src/lib/firebase/api.ts`: Added `deleteProjectComment`, enhanced `toggleProjectLike` with cross-device user sync.
7. `src/app/projects/[slug]/ProjectLikeButton.tsx`: Added authentication requirement and per-user deduplication.
8. `src/app/projects/[slug]/ProjectComments.tsx`: Enforced authentication for comments, added author & admin comment deletion.
9. `tests/functionality_audit.test.mjs`: Complete automated regression test suite covering all 15 scenarios.
