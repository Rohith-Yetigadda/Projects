import { useState } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { MealCard } from "@/components/daily-log/MealCard";
import { MEAL_CONFIG } from "@/components/daily-log/mealConfig";
import { ConfirmDialog } from "@/components/ui/ConfirmDialog";
import { activateDemoStore, deactivateDemoStore, simulateDemoCompassResponse } from "@/services/demoStore";

describe("UI component & demo store integration flows", () => {
  afterEach(() => {
    cleanup();
    deactivateDemoStore();
    vi.restoreAllMocks();
  });

  it("renders logged meal titles without duplicating quantities alongside pills and submits custom items cleanly", () => {
    const onDirectCustomLog = vi.fn();
    const onEditItem = vi.fn();

    render(
      <MealCard
        meta={MEAL_CONFIG[0]}
        loggedItems={[
          {
            id: "item-1",
            name: "2 PIECES EGG WHITES",
            quantity: "2 pieces",
            calories: 34,
            protein: 7.2,
            carbs: 0.4,
            fats: 0.2,
            loggedAt: "2026-12-09T07:00:00Z",
          },
          {
            id: "item-2",
            name: "CURD (200ML)",
            quantity: "200ml",
            calories: 130,
            protein: 7,
            carbs: 9.6,
            fats: 7,
            loggedAt: "2026-12-09T07:05:00Z",
          },
        ]}
        quickChips={[]}
        activeMealFilter="breakfast"
        upcomingMeal="breakfast"
        estimating={null}
        analyzing={null}
        dateLoading={false}
        onOpenStaples={vi.fn()}
        onPhotoPicked={vi.fn()}
        onEditItem={onEditItem}
        onSaveAsStaple={vi.fn()}
        onRequestDeleteItem={vi.fn()}
        onOpenPicker={vi.fn()}
        onDirectCustomLog={onDirectCustomLog}
      />
    );

    expect(screen.getByText("EGG WHITES")).toBeTruthy();
    expect(screen.getByText("2 pieces")).toBeTruthy();
    expect(screen.queryByText("2 PIECES EGG WHITES")).toBeNull();

    expect(screen.getByText("CURD")).toBeTruthy();
    expect(screen.getByText("200ml")).toBeTruthy();
    expect(screen.queryByText("CURD (200ML)")).toBeNull();

    fireEvent.click(screen.getByText("EGG WHITES"));
    expect(onEditItem).toHaveBeenCalledTimes(1);

    const input = screen.getByLabelText("Add custom food to Breakfast");
    fireEvent.change(input, { target: { value: "200ml curd" } });
    fireEvent.keyDown(input, { key: "Enter" });
    expect(onDirectCustomLog).toHaveBeenCalledWith("breakfast", "curd", "200ml");
  });

  it("enforces LIFO Escape handling across stacked modals and debounces double Confirm clicks", () => {
    const outerConfirm = vi.fn();

    function StackedDialogsHarness() {
      const [showOuter, setShowOuter] = useState(true);
      const [showInner, setShowInner] = useState(true);
      return (
        <>
          <ConfirmDialog
            open={showOuter}
            title="Outer Modal"
            description="Outer confirm"
            confirmLabel="Save Outer"
            onConfirm={outerConfirm}
            onCancel={() => setShowOuter(false)}
          />
          <ConfirmDialog
            open={showInner}
            title="Inner Modal"
            description="Inner confirm"
            confirmLabel="Delete Inner"
            onConfirm={() => setShowInner(false)}
            onCancel={() => setShowInner(false)}
          />
        </>
      );
    }

    render(<StackedDialogsHarness />);
    expect(screen.getByText("Outer Modal")).toBeTruthy();
    expect(screen.getByText("Inner Modal")).toBeTruthy();

    // First Escape closes ONLY the topmost Inner Modal
    fireEvent.keyDown(window, { key: "Escape" });
    expect(screen.queryByText("Inner Modal")).toBeNull();
    expect(screen.getByText("Outer Modal")).toBeTruthy();

    // Double clicking Confirm only fires handler once
    const confirmBtn = screen.getByRole("button", { name: "Save Outer" });
    fireEvent.click(confirmBtn);
    fireEvent.click(confirmBtn);
    expect(outerConfirm).toHaveBeenCalledTimes(1);

    // Next Escape closes Outer Modal
    fireEvent.keyDown(window, { key: "Escape" });
    expect(screen.queryByText("Outer Modal")).toBeNull();
  });

  it("models Egg White vs Whole Egg macros, veg diet filtering, and smart chat intent in Demo Mode", () => {
    activateDemoStore();

    const eggWhites = simulateDemoCompassResponse("estimate_macros", { foodName: "2 pieces Egg white" });
    expect(eggWhites.name).toBe("EGG WHITE");
    expect(eggWhites.calories).toBe(34);
    expect(eggWhites.protein).toBe(7.2);

    const curd = simulateDemoCompassResponse("estimate_macros", { foodName: "200ml Curd" });
    expect(curd.name).toBe("CURD");
    expect(curd.calories).toBe(130);

    const vegRecipes = simulateDemoCompassResponse("generate_recipes", { diet: "veg" });
    expect(Array.isArray(vegRecipes)).toBe(true);
    expect(vegRecipes.every((r: any) => !/\beggs?\b/i.test(r.title))).toBe(true);

    const infoReply = simulateDemoCompassResponse("chat", { message: "Add a tip on protein intake" });
    expect(infoReply.actions).toEqual([]);
  });
});
