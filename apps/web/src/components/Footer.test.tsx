import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { Layout } from "./Layout";

describe("Layout", () => {
  afterEach(cleanup);

  it("renders the exact Supercell fan-content notice from ADR-0003", () => {
    render(<Layout pathname="/">page</Layout>);
    expect(screen.getByTestId("fan-content-notice").textContent).toBe(
      "This content is not affiliated with, endorsed, sponsored, or specifically approved by Supercell and Supercell is not responsible for it. For more information see Supercell's Fan Content Policy: www.supercell.com/fan-content-policy.",
    );
  });

  it("shows the app version v0.1 in the footer", () => {
    render(<Layout pathname="/">page</Layout>);
    expect(screen.getByTestId("app-version").textContent).toBe("v0.1");
  });
});
