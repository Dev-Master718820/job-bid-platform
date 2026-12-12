import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import { safeJobUrl } from "@job-bid/shared";
import { Button, Field, Input } from "../src/components/ui/primitives";

describe("form primitives", () => {
  it("renders action buttons without implicitly submitting the parent form", () => {
    const markup = renderToStaticMarkup(
      createElement(Button, { disabled: true, children: "Save" }),
    );
    expect(markup).toContain('type="button"');
    expect(markup).toContain('disabled=""');
  });

  it("associates the input with its label and exposes validation feedback", () => {
    const markup = renderToStaticMarkup(
      createElement(Field, {
        label: "Email address",
        error: "Enter a valid email",
        children: createElement(Input, { type: "email" }),
      }),
    );
    expect(markup).toMatch(/<label[^>]*>.*Email address.*<input/);
    expect(markup).toContain('role="alert"');
    expect(markup).toContain("Enter a valid email");
  });

  it.each([
    "javascript:alert(1)",
    "broken url",
    "https://user:password@example.com",
  ])("does not accept unsafe job links", (url) =>
    expect(safeJobUrl.safeParse(url).success).toBe(false),
  );
});
