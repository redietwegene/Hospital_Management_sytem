import { describe, expect, it } from "vitest";
import { passwordSchema } from "../../src/modules/auth/auth.validation.js";
import { createUserSchema } from "../../src/modules/users/users.validation.js";
import { buildPageMeta, paginationQuerySchema, toSkipTake } from "../../src/utils/pagination.js";

describe("password policy", () => {
  it.each(["short1", "onlyletterslong", "1234567890123"])("rejects %s", (password) => {
    expect(passwordSchema.safeParse(password).success).toBe(false);
  });

  it("accepts a long password with letters and numbers", () => {
    expect(passwordSchema.safeParse("GoodPassword2026").success).toBe(true);
  });
});

describe("create user input", () => {
  const valid = { username: " Dr.Abebe ", givenName: "Abebe", familyName: "Kebede", temporaryPassword: "TempPass12345" };

  it("normalizes the username to lower case", () => {
    expect(createUserSchema.parse(valid).username).toBe("dr.abebe");
  });

  it("rejects usernames with spaces", () => {
    expect(createUserSchema.safeParse({ ...valid, username: "dr abebe" }).success).toBe(false);
  });
});

describe("pagination", () => {
  it("applies defaults and computes skip/take", () => {
    const query = paginationQuerySchema.parse({ page: "3" });
    expect(query).toEqual({ page: 3, pageSize: 25 });
    expect(toSkipTake(query)).toEqual({ skip: 50, take: 25 });
    expect(buildPageMeta(query, 51)).toEqual({ page: 3, pageSize: 25, total: 51, totalPages: 3 });
  });

  it("caps the page size", () => {
    expect(paginationQuerySchema.safeParse({ pageSize: "1000" }).success).toBe(false);
  });
});
