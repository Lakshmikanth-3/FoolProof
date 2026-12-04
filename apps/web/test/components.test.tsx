// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { Countdown } from "../src/components/Countdown";
import { VerifyClient } from "../src/components/VerifyClient";
import { Chip, ErrorBox, Hash, Stat } from "../src/components/ui";
import { eth, hbar, short, weiToHbar } from "../src/lib/format";

afterEach(() => { cleanup(); vi.useRealTimers(); });

describe("format helpers", () => {
  it("shows tinybars as HBAR, rounded down", () => {
    expect(hbar("10822265")).toBe("0.1082");
    expect(hbar("100000000")).toBe("1");
    expect(hbar("-6000000")).toBe("-0.06");
    expect(hbar("0")).toBe("0");
  });
  it("shows wei as ETH and the vault pool as HBAR at the labelled rate", () => {
    expect(eth("1051186440000000")).toBe("0.001051");
    expect(weiToHbar("1051186440000000", "1000000000000000")).toBe("1.0511");
  });
  it("shortens long hashes and keeps short ones", () => {
    expect(short("0x" + "ab".repeat(32))).toBe("0xababab…ababab");
    expect(short("g-123")).toBe("g-123");
  });
});

describe("ui components", () => {
  it("Stat shows its value and label", () => {
    render(<Stat value="3" label="live guards" />);
    expect(screen.getByText("3")).toBeInTheDocument();
    expect(screen.getByText("live guards")).toBeInTheDocument();
  });
  it("Hash links to its source and keeps the full value as a tooltip", () => {
    const full = "0x" + "cd".repeat(32);
    render(<Hash value={full} href="https://example.org/x" />);
    const a = screen.getByRole("link");
    expect(a).toHaveAttribute("href", "https://example.org/x");
    expect(a.querySelector("code")).toHaveAttribute("title", full);
  });
  it("Chip and ErrorBox render their message", () => {
    render(<><Chip tone="live">live</Chip><ErrorBox error={new Error("API answered 500")} /></>);
    expect(screen.getByText("live")).toHaveClass("chip", "live");
    expect(screen.getByRole("alert")).toHaveTextContent("API answered 500");
  });
});

describe("Countdown", () => {
  it("counts down to the instant and then says the round ended", () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-12-04T00:00:00Z"));
    render(<Countdown until="2026-12-04T01:02:03Z" />);
    expect(screen.getByText(/1h 2m 3s left/)).toBeInTheDocument();
    act(() => { vi.advanceTimersByTime(4000); });
    expect(screen.getByText(/1h 1m 59s left/)).toBeInTheDocument();
    act(() => { vi.advanceTimersByTime(2 * 3600 * 1000); });
    expect(screen.getByText("round ended")).toBeInTheDocument();
  });
});

describe("VerifyClient", () => {
  it("refuses an id that is neither a guard nor a fight, without calling anything", () => {
    render(<VerifyClient initialId="" />);
    fireEvent.change(screen.getByLabelText("guard or fight id"), { target: { value: "iron" } });
    fireEvent.click(screen.getByRole("button", { name: "Verify" }));
    expect(screen.getByRole("alert")).toHaveTextContent("Enter a guard id");
  });
  it("starts with the id from the link", () => {
    render(<VerifyClient initialId="g-4e812065eab4" />);
    expect(screen.getByLabelText("guard or fight id")).toHaveValue("g-4e812065eab4");
  });
});
