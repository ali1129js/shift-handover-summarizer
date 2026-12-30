// @vitest-environment jsdom
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { App } from "../src/App";
import { parseSaved, STORAGE_KEY } from "../src/lib/storage";

const sample = (name: string) =>
  readFileSync(resolve(__dirname, "../public/samples/" + name), "utf8");

beforeEach(() => {
  localStorage.clear();
  vi.stubGlobal(
    "fetch",
    vi.fn(async (url: string) => new Response(sample(String(url).split("/").pop() ?? ""))),
  );
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

async function loadSample(label = "Nachtschicht") {
  fireEvent.click(screen.getByRole("button", { name: label }));
  await screen.findByRole("heading", { name: /^Geladen:/ });
  return screen.getByRole("region", { name: "Übergabe prüfen" });
}

const summary = () => screen.getByLabelText("Zusammenfassung") as HTMLTextAreaElement;
const status = () => screen.getByText(/^Status:/).textContent;

describe("reviewing the handover draft (HND-05)", () => {
  it("shows the review beside the shift facts and edits summary and key events", async () => {
    const { container } = render(<App />);
    const panel = await loadSample();
    expect(container.querySelector(".review-layout")).toContainElement(panel);
    fireEvent.change(summary(), { target: { value: "Geprüfte Zusammenfassung" } });
    expect(summary().value).toBe("Geprüfte Zusammenfassung");
    const event = screen.queryByLabelText("Ereignis 1") as HTMLInputElement | null;
    if (event) {
      fireEvent.change(event, { target: { value: "Ereignis geprüft" } });
      expect(event.value).toBe("Ereignis geprüft");
    }
  });

  it("adds, edits, reorders and deletes open tasks", async () => {
    render(<App />);
    await loadSample();
    const before = screen.queryAllByLabelText(/^Beschreibung Aufgabe/).length;
    fireEvent.click(screen.getByRole("button", { name: "Aufgabe hinzufügen" }));
    const count = before + 1;
    fireEvent.change(screen.getByLabelText("Beschreibung Aufgabe " + count), {
      target: { value: "Neue Aufgabe" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Aufgabe " + count + " nach oben" }));
    if (count > 1) {
      expect(
        (screen.getByLabelText("Beschreibung Aufgabe " + (count - 1)) as HTMLInputElement).value,
      ).toBe("Neue Aufgabe");
    }
    fireEvent.click(screen.getByRole("button", { name: "Aufgabe 1 löschen" }));
    expect(screen.queryAllByLabelText(/^Beschreibung Aufgabe/)).toHaveLength(before);
  });

  it("approves, makes the draft read-only and reopens it for a new approval", async () => {
    render(<App />);
    await loadSample();
    fireEvent.click(screen.getByRole("button", { name: "Freigeben" }));
    expect(status()).toBe("Status: Freigegeben");
    expect(summary()).toHaveAttribute("readonly");
    expect(screen.queryByRole("button", { name: "Freigeben" })).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Erneut öffnen" }));
    expect(status()).toBe("Status: Entwurf");
    expect(summary()).not.toHaveAttribute("readonly");
    expect(screen.getByRole("button", { name: "Freigeben" })).toBeEnabled();
  });

  it("rejects with an optional reason", async () => {
    render(<App />);
    await loadSample();
    fireEvent.change(screen.getByLabelText("Grund der Ablehnung (optional)"), {
      target: { value: "Stillstand fehlt" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Ablehnen" }));
    expect(status()).toBe("Status: Abgelehnt");
    expect(screen.getByText("Grund der Ablehnung: Stillstand fehlt")).toBeInTheDocument();
    expect(summary()).toHaveAttribute("readonly");
  });

  it("disables approval when the summary is empty or a task has no description", async () => {
    render(<App />);
    await loadSample();
    const original = summary().value;
    fireEvent.change(summary(), { target: { value: "   " } });
    expect(screen.getByRole("button", { name: "Freigeben" })).toBeDisabled();
    expect(screen.getByText("Die Zusammenfassung darf nicht leer sein.")).toBeInTheDocument();
    fireEvent.change(summary(), { target: { value: original } });
    fireEvent.click(screen.getByRole("button", { name: "Aufgabe hinzufügen" }));
    expect(screen.getByRole("button", { name: "Freigeben" })).toBeDisabled();
    expect(screen.getByText("Jede Aufgabe braucht eine Beschreibung.")).toBeInTheDocument();
  });

  it("asks before replacing a file while the draft has edits", async () => {
    render(<App />);
    await loadSample();
    fireEvent.change(summary(), { target: { value: "Bearbeitet" } });
    const confirm = vi.spyOn(window, "confirm").mockReturnValue(false);
    fireEvent.click(screen.getByRole("button", { name: "Normale Schicht (Früh)" }));
    await new Promise((r) => setTimeout(r, 20));
    expect(confirm).toHaveBeenCalled();
    expect(screen.getByRole("heading", { name: "Geladen: night-shift.csv" })).toBeInTheDocument();
    expect(summary().value).toBe("Bearbeitet");
    confirm.mockReturnValue(true);
    fireEvent.click(screen.getByRole("button", { name: "Normale Schicht (Früh)" }));
    expect(
      await screen.findByRole("heading", { name: "Geladen: normal-shift.csv" }),
    ).toBeInTheDocument();
    expect(summary().value).not.toBe("Bearbeitet");
  });

  it("keeps the handover after a reload", async () => {
    render(<App />);
    await loadSample();
    fireEvent.change(summary(), { target: { value: "Bleibt erhalten" } });
    fireEvent.click(screen.getByRole("button", { name: "Freigeben" }));
    cleanup();
    render(<App />);
    expect(
      await screen.findByRole("heading", { name: "Geladen: night-shift.csv" }),
    ).toBeInTheDocument();
    expect(summary().value).toBe("Bleibt erhalten");
    expect(status()).toBe("Status: Freigegeben");
  });

  it("migrates an older saved version", async () => {
    render(<App />);
    await loadSample();
    const saved = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? "{}") as Record<string, unknown>;
    const review = saved.review as Record<string, unknown>;
    const legacy = { fileName: saved.fileName, csvText: saved.csvText, ...review };
    expect(parseSaved(JSON.stringify(legacy))?.fileName).toBe("night-shift.csv");
    localStorage.setItem(STORAGE_KEY, JSON.stringify(legacy));
    cleanup();
    render(<App />);
    expect(
      await screen.findByRole("heading", { name: "Geladen: night-shift.csv" }),
    ).toBeInTheDocument();
  });

  it("warns and keeps the current state when saving fails", async () => {
    render(<App />);
    await loadSample();
    vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => {
      throw new Error("quota");
    });
    fireEvent.change(summary(), { target: { value: "Nicht gespeichert" } });
    expect(screen.getByRole("alert")).toHaveTextContent("konnte nicht gespeichert werden");
    expect(summary().value).toBe("Nicht gespeichert");
    expect(
      within(screen.getByRole("region", { name: "Übergabe prüfen" })).getByText(/^Status:/),
    ).toHaveTextContent("Entwurf");
  });
});
