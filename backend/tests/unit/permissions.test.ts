import { describe, expect, it } from "vitest";
import { PERMISSION_MODULES, PERMISSIONS, isPermissionKey } from "../../src/config/permissions.js";
import { ROLE_TEMPLATES } from "../../src/config/role-templates.js";

describe("permission catalog", () => {
  it("uses <module-ish>.<action> keys", () => {
    for (const key of Object.keys(PERMISSIONS)) expect(key).toMatch(/^[a-z_]+(\.[a-z_]+)+$/);
  });

  it("has at least one permission in every module", () => {
    const used = new Set(Object.values(PERMISSIONS).map((p) => p.module));
    for (const module of PERMISSION_MODULES) expect(used.has(module.key)).toBe(true);
  });
});

describe("role templates", () => {
  it("have unique keys and names", () => {
    expect(new Set(ROLE_TEMPLATES.map((t) => t.key)).size).toBe(ROLE_TEMPLATES.length);
    expect(new Set(ROLE_TEMPLATES.map((t) => t.name)).size).toBe(ROLE_TEMPLATES.length);
  });

  it.each(ROLE_TEMPLATES.map((t) => [t.name, t] as const))("%s only references existing permissions, once", (_name, template) => {
    for (const key of template.permissions) expect(isPermissionKey(key)).toBe(true);
    expect(new Set(template.permissions).size).toBe(template.permissions.length);
  });

  it("never grant administration privileges except read-only oversight", () => {
    const adminWrites = ["users.create", "users.update", "users.reset_password", "roles.manage", "settings.manage"];
    for (const template of ROLE_TEMPLATES) {
      for (const key of adminWrites) expect(template.permissions).not.toContain(key);
    }
  });
});
