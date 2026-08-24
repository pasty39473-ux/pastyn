import { promises as fs } from "fs";
import path from "path";
import type { ProblemObject } from "./types";

/**
 * Memory Manager — the Orchestrator's persistent scratchpad.
 * Every Problem Object checkpoint is written to .data/sessions/<id>.json
 * so sessions survive dev reloads and can be replayed/inspected.
 */
const SESSIONS_DIR = path.join(process.cwd(), ".data", "sessions");

async function ensureDir() {
  await fs.mkdir(SESSIONS_DIR, { recursive: true });
}

export async function saveSession(session: ProblemObject): Promise<void> {
  await ensureDir();
  const file = path.join(SESSIONS_DIR, `${session.id}.json`);
  await fs.writeFile(file, JSON.stringify(session, null, 2), "utf8");
}

export async function getSession(id: string): Promise<ProblemObject | null> {
  try {
    const file = path.join(SESSIONS_DIR, `${path.basename(id)}.json`);
    const raw = await fs.readFile(file, "utf8");
    return JSON.parse(raw) as ProblemObject;
  } catch {
    return null;
  }
}

export function newId(): string {
  return `sx_${Date.now().toString(36)}${Math.random().toString(36).slice(2, 8)}`;
}
