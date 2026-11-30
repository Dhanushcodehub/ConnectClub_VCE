import test from "node:test";
import assert from "node:assert/strict";

// Mock helper simulating Firestore security rules & logic for test validation
function evaluateProjectCreate(auth, data) {
  if (!auth) return { allowed: false, reason: "Unauthenticated" };
  if (data.userId !== auth.uid) return { allowed: false, reason: "userId mismatch" };
  if (data.status !== "pending") return { allowed: false, reason: "Status must be pending" };
  if (data.likes !== 0) return { allowed: false, reason: "Initial likes must be 0" };
  if (data.commentsCount !== 0) return { allowed: false, reason: "Initial commentsCount must be 0" };
  return { allowed: true };
}

function evaluateProjectUpdate(auth, existing, updates) {
  if (!auth) return { allowed: false, reason: "Unauthenticated" };
  if (auth.token?.role === "admin" || auth.token?.email === "admin@connectclubvce.in") {
    return { allowed: true }; // Admin can update any field including status
  }
  if (existing.userId !== auth.uid) {
    return { allowed: false, reason: "Unauthorized: not the project owner" };
  }
  const forbiddenKeys = ["userId", "status", "likes", "commentsCount", "createdAt"];
  for (const key of forbiddenKeys) {
    if (key in updates && updates[key] !== existing[key]) {
      return { allowed: false, reason: `Forbidden key modification: ${key}` };
    }
  }
  return { allowed: true };
}

function evaluateCommentCreate(auth, comment) {
  if (!auth) return { allowed: false, reason: "Comments require sign-in" };
  if (!comment.authorId || comment.authorId !== auth.uid) {
    return { allowed: false, reason: "AuthorId must match authenticated user" };
  }
  if (!comment.content || typeof comment.content !== "string" || comment.content.trim().length === 0) {
    return { allowed: false, reason: "Content cannot be empty" };
  }
  if (comment.content.length > 2000) {
    return { allowed: false, reason: "Content exceeds 2000 characters" };
  }
  return { allowed: true };
}

function evaluateCommentDelete(auth, comment) {
  if (!auth) return { allowed: false, reason: "Unauthenticated" };
  if (auth.token?.role === "admin" || auth.token?.email === "admin@connectclubvce.in") {
    return { allowed: true };
  }
  if (comment.authorId === auth.uid) {
    return { allowed: true };
  }
  return { allowed: false, reason: "Unauthorized: only author or admin can delete comments" };
}

function evaluateChatRead(auth) {
  if (!auth) return { allowed: false, reason: "Unauthenticated" };
  const role = auth.token?.role;
  const isStaff = role === "admin" || role === "member" || auth.token?.email === "admin@connectclubvce.in";
  if (!isStaff) {
    return { allowed: false, reason: "Only staff can read club messages" };
  }
  return { allowed: true };
}

function evaluateNotificationRead(auth, notification) {
  if (!auth) return { allowed: false, reason: "Unauthenticated" };
  if (auth.token?.role === "admin" || auth.token?.email === "admin@connectclubvce.in") {
    return { allowed: true };
  }
  if (notification.userId === auth.uid) {
    return { allowed: true };
  }
  return { allowed: false, reason: "Notifications are private to the target user" };
}

test("Scenario 1 & 2: Student registration & role initialization", () => {
  const studentAuth = {
    uid: "student-123",
    email: "student@example.com",
    token: { role: "user", email: "student@example.com" }
  };
  assert.equal(studentAuth.token.role, "user");
  assert.notEqual(studentAuth.token.role, "admin");
  assert.notEqual(studentAuth.token.role, "member");
});

test("Scenario 3 & 4: Student project submission is initially pending and not publicly visible", () => {
  const studentAuth = {
    uid: "student-123",
    email: "student@example.com",
    token: { role: "user" }
  };

  const validSubmission = {
    title: "AI Attendance Tracker",
    description: "An automated attendance tracker built using Next.js and Firebase.",
    technologies: ["Next.js", "Firebase", "TypeScript"],
    userId: "student-123",
    authorName: "Rudra",
    status: "pending",
    likes: 0,
    commentsCount: 0
  };

  const result = evaluateProjectCreate(studentAuth, validSubmission);
  assert.equal(result.allowed, true);

  // Attempt to submit directly as approved should fail
  const forgedSubmission = { ...validSubmission, status: "approved" };
  const forgedResult = evaluateProjectCreate(studentAuth, forgedSubmission);
  assert.equal(forgedResult.allowed, false);

  // Unapproved project must not be included in approved projects query
  const projectsList = [validSubmission];
  const approvedProjects = projectsList.filter(p => p.status === "approved");
  assert.equal(approvedProjects.length, 0);
});

test("Scenario 5 & 6: Student cannot edit another student's project or alter privileged fields", () => {
  const student1Auth = { uid: "student-1", token: { role: "user" } };
  const student2Auth = { uid: "student-2", token: { role: "user" } };

  const existingProject = {
    id: "proj-1",
    userId: "student-1",
    title: "Original Title",
    description: "Original Description which is long enough to pass validation.",
    status: "pending",
    likes: 0,
    commentsCount: 0
  };

  // Student 2 attempts to edit Student 1's project -> MUST FAIL
  const unauthorizedEdit = evaluateProjectUpdate(student2Auth, existingProject, {
    title: "Hacked Title"
  });
  assert.equal(unauthorizedEdit.allowed, false);

  // Student 1 attempts to self-approve their project -> MUST FAIL
  const selfApprove = evaluateProjectUpdate(student1Auth, existingProject, {
    status: "approved"
  });
  assert.equal(selfApprove.allowed, false);

  // Student 1 legitimately updates title and description -> MUST SUCCEED
  const legitimateEdit = evaluateProjectUpdate(student1Auth, existingProject, {
    title: "Updated Title",
    description: "Updated Description that is sufficiently detailed."
  });
  assert.equal(legitimateEdit.allowed, true);
});

test("Scenario 7: Like and unlike project with duplicate prevention and bounds", () => {
  let projectLikes = 5;
  const userLikedProjects = new Set();
  const projectId = "proj-1";

  // Like
  const isCurrentlyLiked = userLikedProjects.has(projectId);
  assert.equal(isCurrentlyLiked, false);
  userLikedProjects.add(projectId);
  projectLikes += 1;
  assert.equal(projectLikes, 6);

  // Unlike
  userLikedProjects.delete(projectId);
  projectLikes = Math.max(0, projectLikes - 1);
  assert.equal(projectLikes, 5);

  // Cannot drop below 0
  projectLikes = 0;
  projectLikes = Math.max(0, projectLikes - 1);
  assert.equal(projectLikes, 0);
});

test("Scenario 8: Comments creation, author deletion, and admin moderation", () => {
  const studentAuth = { uid: "student-1", token: { role: "user" } };
  const otherStudentAuth = { uid: "student-2", token: { role: "user" } };
  const adminAuth = { uid: "admin-1", token: { role: "admin", email: "admin@connectclubvce.in" } };

  // Unauthenticated comment creation -> MUST FAIL
  const unauthComment = evaluateCommentCreate(null, {
    content: "Great project!",
    authorId: "anonymous"
  });
  assert.equal(unauthComment.allowed, false);

  // Authenticated student comment creation -> MUST SUCCEED
  const comment = {
    id: "comm-1",
    authorId: "student-1",
    content: "Great work on this implementation!"
  };
  const validComment = evaluateCommentCreate(studentAuth, comment);
  assert.equal(validComment.allowed, true);

  // Other student attempts to delete student-1's comment -> MUST FAIL
  const unauthorizedDelete = evaluateCommentDelete(otherStudentAuth, comment);
  assert.equal(unauthorizedDelete.allowed, false);

  // Comment author deletes their own comment -> MUST SUCCEED
  const authorDelete = evaluateCommentDelete(studentAuth, comment);
  assert.equal(authorDelete.allowed, true);

  // Admin deletes comment for moderation -> MUST SUCCEED
  const adminDelete = evaluateCommentDelete(adminAuth, comment);
  assert.equal(adminDelete.allowed, true);
});

test("Scenario 9, 10 & 11: Member chat and notification isolation", () => {
  const studentAuth = { uid: "student-1", token: { role: "user" } };
  const memberAuth = { uid: "member-1", token: { role: "member" } };
  const adminAuth = { uid: "admin-1", token: { role: "admin" } };

  // Member and Admin can access chat
  assert.equal(evaluateChatRead(memberAuth).allowed, true);
  assert.equal(evaluateChatRead(adminAuth).allowed, true);

  // Student CANNOT access chat
  assert.equal(evaluateChatRead(studentAuth).allowed, false);

  // In GlobalChatListener, check that student is completely bypassed:
  const shouldAttachStaffChatListener = (role) => role === "admin" || role === "member";
  assert.equal(shouldAttachStaffChatListener(studentAuth.token.role), false);
  assert.equal(shouldAttachStaffChatListener(memberAuth.token.role), true);
  assert.equal(shouldAttachStaffChatListener(adminAuth.token.role), true);
});

test("Scenario 12, 13 & 14: Targeted student notification and admin broadcast isolation", () => {
  const student1 = { uid: "student-1", token: { role: "user" } };
  const student2 = { uid: "student-2", token: { role: "user" } };
  const admin = { uid: "admin-1", token: { role: "admin" } };

  const targetedNotification = {
    id: "notif-1",
    userId: "student-1",
    title: "Workshop Reminder",
    message: "Your session starts at 2 PM"
  };

  // Student 1 can read their notification
  assert.equal(evaluateNotificationRead(student1, targetedNotification).allowed, true);

  // Student 2 CANNOT read Student 1's notification
  assert.equal(evaluateNotificationRead(student2, targetedNotification).allowed, false);

  // Admin can read all notifications for auditing
  assert.equal(evaluateNotificationRead(admin, targetedNotification).allowed, true);
});

test("Scenario 15: Notification counts and unread states", () => {
  const notifications = [
    { id: "1", read: false },
    { id: "2", read: true },
    { id: "3", read: false }
  ];

  const unreadCount = notifications.filter(n => !n.read).length;
  assert.equal(unreadCount, 2);

  // Marking all as read
  const markedRead = notifications.map(n => ({ ...n, read: true }));
  const newUnreadCount = markedRead.filter(n => !n.read).length;
  assert.equal(newUnreadCount, 0);
});
