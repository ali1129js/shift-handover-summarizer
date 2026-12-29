import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { App } from "../src/App";

const sample = (name: string) =>
  readFileSync(resolve(__dirname, "../public/samples/" + name), "utf8");

afterEach(() => vi.unstubAllGlobals());

describe("handover app (HND-01)", () => {
  it("says that only fictional Northwind data may be used", () => {
    render(<App />);
    expect(screen.getByRole("note")).toHaveTextContent(
      "Nur fiktive Daten der Northwind Pharma Demo",
    );
  });

  it("loads a bundled sample", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn(async (url: string) => new Response(sample(String(url).split("/").pop() ?? ""))),
    );
    render(<App />);
    fireEvent.click(screen.getByRole("button", { name: "Nachtschicht" }));
    const loaded = await screen.findByRole("heading", { name: "Geladen: night-shift.csv" });
    const section = loaded.closest("section") as HTMLElement;
    expect(within(section).getByText("Nacht")).toBeInTheDocument();
  });

  it("keeps the previously loaded file when a new file is rejected", async () => {
    render(<App />);
    const input = screen.getByLabelText("CSV-Datei");
    fireEvent.change(input, {
      target: { files: [new File([sample("normal-shift.csv")], "normal-shift.csv")] },
    });
    await screen.findByRole("heading", { name: "Geladen: normal-shift.csv" });

    fireEvent.change(input, {
      target: { files: [new File(["typ,datum\nfoo,bar\n"], "broken.csv")] },
    });
    const alert = await screen.findByRole("alert");
    expect(alert).toHaveTextContent("Datei abgelehnt: broken.csv");
    expect(alert).toHaveTextContent("Zeile 1: Die Kopfzeile passt nicht.");
    expect(alert).toHaveTextContent("Die zuvor geladene Datei normal-shift.csv bleibt geladen.");
    expect(screen.getByRole("heading", { name: "Geladen: normal-shift.csv" })).toBeInTheDocument();
  });

  it("switches between light and dark", () => {
    render(<App />);
    const before = document.documentElement.dataset.scheme;
    fireEvent.click(screen.getByRole("button", { name: /Design/ }));
    expect(document.documentElement.dataset.scheme).not.toBe(before);
    expect(["light", "dark"]).toContain(document.documentElement.dataset.scheme);
  });
});
