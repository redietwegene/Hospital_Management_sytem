// Account recovery for someone with access to the server (e.g. the hospital's IT staff), for when
// nobody who can reset passwords in the app can sign in — typically a forgotten admin password.
//
//   npm run user:reset-password -- <username>
//
// Sets a new temporary password (shown once), unlocks the account, signs out all its sessions and
// records the reset in the audit log. The user must choose a new password at next sign-in.
import { randomBytes } from "node:crypto";
import { prisma } from "../config/database.js";
import { hashPassword } from "../utils/password.js";

const main = async () => {
  const username = process.argv[2]?.trim().toLowerCase();
  if (!username) {
    console.error("Usage: npm run user:reset-password -- <username>");
    process.exitCode = 1;
    return;
  }

  const user = await prisma.user.findUnique({ where: { username } });
  if (!user) {
    console.error(`No user named "${username}".`);
    process.exitCode = 1;
    return;
  }

  // Letters and digits, so it satisfies the password policy.
  const password = `${randomBytes(9).toString("base64url")}7a`;
  await prisma.$transaction(async (tx) => {
    await tx.user.update({
      where: { id: user.id },
      data: {
        passwordHash: await hashPassword(password),
        mustChangePassword: true,
        passwordChangedAt: new Date(),
        failedLoginCount: 0,
        lockedUntil: null,
        // A locked/inactive account would still be unusable; recovery reactivates it.
        status: "active",
      },
    });
    await tx.refreshToken.updateMany({ where: { userId: user.id, revokedAt: null }, data: { revokedAt: new Date() } });
    await tx.auditLog.create({
      data: {
        action: "user.password.reset_from_server",
        entityType: "user",
        entityId: user.id,
        metadata: { username, via: "command line" },
      },
    });
  });

  console.log(`Password reset for "${username}".`);
  console.log(`Temporary password (shown once): ${password}`);
  console.log("It must be changed at next sign-in.");
};

main()
  .catch((err) => {
    console.error(err);
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());
