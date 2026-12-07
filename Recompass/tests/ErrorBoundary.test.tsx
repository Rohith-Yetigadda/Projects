import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { ErrorBoundary } from "@/components/ErrorBoundary";

function BoomComponent({ shouldThrow }: { shouldThrow: boolean }) {
  if (shouldThrow) {
    throw new Error("Simulated crash in route tree");
  }
  return <div>Healthy Workspace View</div>;
}

describe("ErrorBoundary", () => {
  afterEach(() => {
    cleanup();
    vi.restoreAllMocks();
  });

  it("renders fallback recovery UI on render error and allows retry", () => {
    vi.spyOn(console, "error").mockImplementation(() => {});

    let shouldThrow = true;
    const { rerender } = render(
      <ErrorBoundary>
        <BoomComponent shouldThrow={shouldThrow} />
      </ErrorBoundary>
    );

    expect(screen.getByText("Something went wrong")).toBeTruthy();
    expect(screen.getByText("Simulated crash in route tree")).toBeTruthy();

    shouldThrow = false;
    rerender(
      <ErrorBoundary>
        <BoomComponent shouldThrow={shouldThrow} />
      </ErrorBoundary>
    );

    fireEvent.click(screen.getByRole("button", { name: /try again/i }));
    expect(screen.getByText("Healthy Workspace View")).toBeTruthy();
  });
});
