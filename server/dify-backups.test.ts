import { describe, expect, it } from "vitest";
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { readZipEntry } from "./dify-backups";

describe("Dify export package", () => {
  it("reads app.yaml out of a zip, stored or deflated", () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "dfz-"));
    fs.writeFileSync(path.join(dir, "manifest.yaml"), "version: 1\n");
    fs.writeFileSync(path.join(dir, "app.yaml"), "app:\n  name: Part 21 case flow\n" + "workflow: x\n".repeat(200));
    for (const level of ["-0", "-9"]) {
      const zip = path.join(dir, `p${level}.zip`);
      execFileSync("zip", ["-q", level, zip, "manifest.yaml", "app.yaml"], { cwd: dir });
      const yaml = readZipEntry(fs.readFileSync(zip), "app.yaml");
      expect(yaml).toContain("name: Part 21 case flow");
      expect(readZipEntry(fs.readFileSync(zip), "missing.yaml")).toBeNull();
    }
  });
});
