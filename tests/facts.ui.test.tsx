import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { fireEvent, render, screen, within } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { App } from "../src/App";
import { CSV_HEADER } from "../src/lib/schema";

const sample = (name: string) =>
  readFileSync(resolve(__dirname, "../public/samples/" + name), "utf8");

async function upload(text: string, name = "shift.csv") {
  fireEvent.change(screen.getByLabelText("CSV-Datei"), {
    target: { files: [new File([text], name)] },
  });
  await screen.findByRole("heading", { name: "Geladen: " + name });
}

describe("shift facts table (HND-02)", () => {
  it("shows the facts and updates them when the target changes", async () => {
    render(<App />);
    await upload(sample("normal-shift.csv"), "normal-shift.csv");
    const facts = screen
      .getByRole("heading", { name: "Schichtkennzahlen" })
      .closest("section") as HTMLElement;
    const oeeRow = within(facts).getByRole("row", { name: /OEE der Schicht/ });
    expect(oeeRow).toHaveTextContent("67,5 %");
    expect(within(facts).getByRole("row", { name: /Abstand zum Ziel/ })).toHaveTextContent(
      "unter dem Ziel",
    );

    const target = within(facts).getByLabelText(/OEE-Ziel/);
    fireEvent.change(target, { target: { value: "60" } });
    expect(within(facts).getByRole("row", { name: /Abstand zum Ziel/ })).toHaveTextContent(
      "Ziel erreicht",
    );

    fireEvent.change(target, { target: { value: "0" } });
    expect(within(facts).getByRole("alert")).toHaveTextContent(
      "Bitte ein Ziel von 1 bis 100 eingeben",
    );
    expect(within(facts).getByRole("row", { name: /^Ziel/ })).toHaveTextContent("80 %");
    expect(within(facts).getByText(/Summe über die Stationen/)).toBeInTheDocument();
  });

  it("says that no OEE is available yet before the first completed interval", async () => {
    render(<App />);
    await upload(
      [CSV_HEADER, "stillstand,19.11.2026,Früh,,,,Kartonierer,,Reinigung,06:05,4"].join("\n"),
      "early.csv",
    );
    expect(screen.getByText(/Noch keine OEE verfügbar/)).toBeInTheDocument();
  });
});
