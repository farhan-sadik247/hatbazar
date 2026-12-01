// GET /export/[file]: every file downloads under its own name with its extension.
import { describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));
vi.mock("@/backend/lib/core/export-access", () => ({ requireExportAccess: vi.fn(async () => "export-key") }));
vi.mock("@/backend/lib/core/db", () => ({ db: () => ({}) }));
vi.mock("@/backend/lib/core/export", () => ({
  fetchExportRows: vi.fn(async () => []),
  toCsv: () => "txn_id,amount_tk\n",
  dictionaryCsv: () => "column,type\n",
  dictionaryMarkdown: () => "# Data dictionary\n",
}));

const { GET } = await import("@/app/(backend)/export/[file]/route");

const get = (file: string) =>
  GET(new Request(`http://localhost/export/${file}`) as never, { params: Promise.resolve({ file }) } as never);

describe("export downloads", () => {
  it.each([
    ["transactions.csv", "text/csv"],
    ["data_dictionary.csv", "text/csv"],
    ["data_dictionary.md", "text/markdown"],
  ])("%s is an attachment named with its extension", async (file, type) => {
    const res = await get(file);
    expect(res.status).toBe(200);
    expect(res.headers.get("Content-Disposition")).toBe(`attachment; filename="${file}"`);
    expect(res.headers.get("Content-Type")).toContain(type);
  });

  it("refuses an unknown file", async () => {
    expect((await get("secrets.txt")).status).toBe(404);
  });
});
