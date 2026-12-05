import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { Layout } from "./Layout";

describe("Layout", () => {
  it("renders the exact Supercell fan-content notice from ADR-0003", () => {
    render(<Layout>page</Layout>);
    expect(screen.getByTestId("fan-content-notice").textContent).toBe(
      "This content is not affiliated with, endorsed, sponsored, or specifically approved by Supercell and Supercell is not responsible for it. For more information see Supercell's Fan Content Policy: www.supercell.com/fan-content-policy.",
    );
  });
});
