import { describe, expect, it } from "vitest";
import { shapePeopleDirectory } from "./people";

const directory = {
  source: "mysql-domain-records",
  syntheticDirectory: true,
  people: [
    { id: "P-1", name: "Alex Rivera", title: "Receiving Inspector", roleId: "auditor", email: "alex.rivera@example.invalid", organization: "Quality", active: true, synthetic: true },
  ],
};

describe("people directory exposure", () => {
  it("redacts email addresses for a non-administrator assignment picker", () => {
    const shaped = shapePeopleDirectory(directory, false);
    expect(shaped.emailVisibility).toBe("redacted");
    expect(shaped.people[0]).not.toHaveProperty("email");
    expect(shaped.people[0].name).toBe("Alex Rivera");
    expect(shaped.people[0].roleId).toBe("auditor");
  });

  it("returns email addresses only to an administrator", () => {
    const shaped = shapePeopleDirectory(directory, true);
    expect(shaped.emailVisibility).toBe("administrator");
    expect((shaped.people[0] as { email?: string }).email).toBe("alex.rivera@example.invalid");
  });
});
