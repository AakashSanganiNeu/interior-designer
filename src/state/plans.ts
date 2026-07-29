import { createRoom } from '../models/room';
import type { Room } from '../models/room';
import { createSampleRoom } from '../models/sample';
import { LEGACY_ROOM_KEY, deserializeRoom } from '../utils/serialization';

const LIBRARY_KEY = 'room-planner:plans:v1';

export type Plan = {
  id: string;
  name: string;
  /** ISO timestamp of the last edit. */
  updatedAt: string;
  room: Room;
};

export type PlanLibrary = {
  activeId: string;
  plans: Plan[];
};

let counter = 0;

export function newPlanId(): string {
  counter += 1;
  return `plan-${Date.now().toString(36)}-${counter.toString(36)}`;
}

export function makePlan(name: string, room: Room): Plan {
  return { id: newPlanId(), name, updatedAt: new Date().toISOString(), room: { ...room, name } };
}

/** A name that does not collide with the plans already in the library. */
export function uniquePlanName(plans: Plan[], base: string): string {
  const taken = new Set(plans.map((plan) => plan.name.trim().toLowerCase()));
  if (!taken.has(base.trim().toLowerCase())) return base;
  for (let n = 2; n < 500; n += 1) {
    const candidate = `${base} ${n}`;
    if (!taken.has(candidate.toLowerCase())) return candidate;
  }
  return `${base} ${Date.now()}`;
}

export function activePlan(library: PlanLibrary): Plan {
  return library.plans.find((plan) => plan.id === library.activeId) ?? library.plans[0];
}

/**
 * Loads the saved plans, upgrading a layout saved by the earlier single-plan
 * version, and falling back to a furnished sample on a first visit.
 */
export function loadLibrary(): PlanLibrary {
  const stored = readLibrary();
  if (stored && stored.plans.length > 0) return stored;

  const legacy = readLegacyRoom();
  const plan = legacy
    ? makePlan(legacy.name || 'My room', legacy)
    : makePlan('Bedroom', createSampleRoom());
  const library: PlanLibrary = { activeId: plan.id, plans: [plan] };
  saveLibrary(library);
  return library;
}

function readLibrary(): PlanLibrary | null {
  try {
    const text = localStorage.getItem(LIBRARY_KEY);
    if (!text) return null;
    const parsed: unknown = JSON.parse(text);
    if (typeof parsed !== 'object' || parsed === null) return null;
    const raw = parsed as { activeId?: unknown; plans?: unknown };
    if (!Array.isArray(raw.plans)) return null;

    const plans: Plan[] = [];
    for (const entry of raw.plans) {
      if (typeof entry !== 'object' || entry === null) continue;
      const candidate = entry as { id?: unknown; name?: unknown; updatedAt?: unknown; room?: unknown };
      try {
        const { room } = deserializeRoom(JSON.stringify({ version: 1, room: candidate.room }));
        plans.push({
          id: typeof candidate.id === 'string' && candidate.id ? candidate.id : newPlanId(),
          name: typeof candidate.name === 'string' && candidate.name.trim() ? candidate.name : room.name,
          updatedAt: typeof candidate.updatedAt === 'string' ? candidate.updatedAt : new Date().toISOString(),
          room,
        });
      } catch {
        // Skip a plan we cannot read rather than losing the whole library.
      }
    }
    if (plans.length === 0) return null;
    const activeId = typeof raw.activeId === 'string' && plans.some((plan) => plan.id === raw.activeId)
      ? raw.activeId
      : plans[0].id;
    return { activeId, plans };
  } catch {
    return null;
  }
}

function readLegacyRoom(): Room | null {
  try {
    const text = localStorage.getItem(LEGACY_ROOM_KEY);
    if (!text) return null;
    const { room } = deserializeRoom(text);
    localStorage.removeItem(LEGACY_ROOM_KEY);
    return room;
  } catch {
    return null;
  }
}

export function saveLibrary(library: PlanLibrary): void {
  try {
    localStorage.setItem(LIBRARY_KEY, JSON.stringify(library));
  } catch {
    // Private browsing or a full quota: saving is best-effort.
  }
}

/** Writes the room currently being edited back into its plan. */
export function withActiveRoom(library: PlanLibrary, room: Room): PlanLibrary {
  return {
    ...library,
    plans: library.plans.map((plan) =>
      plan.id === library.activeId
        ? { ...plan, room, name: room.name || plan.name, updatedAt: new Date().toISOString() }
        : plan,
    ),
  };
}

export function addPlan(library: PlanLibrary, plan: Plan): PlanLibrary {
  return { activeId: plan.id, plans: [...library.plans, plan] };
}

export function removePlan(library: PlanLibrary, id: string): PlanLibrary {
  const plans = library.plans.filter((plan) => plan.id !== id);
  if (plans.length === 0) {
    const fresh = makePlan('Untitled plan', createRoom());
    return { activeId: fresh.id, plans: [fresh] };
  }
  return { activeId: library.activeId === id ? plans[plans.length - 1].id : library.activeId, plans };
}

export function duplicatePlan(library: PlanLibrary, id: string): PlanLibrary {
  const source = library.plans.find((plan) => plan.id === id);
  if (!source) return library;
  const name = uniquePlanName(library.plans, `${source.name} copy`);
  return addPlan(library, makePlan(name, source.room));
}

/** Human-readable "last edited" text for the plan list. */
export function describeEdited(iso: string): string {
  const then = new Date(iso).getTime();
  if (!Number.isFinite(then)) return '';
  const minutes = Math.round((Date.now() - then) / 60000);
  if (minutes < 1) return 'just now';
  if (minutes < 60) return `${minutes}m ago`;
  const hours = Math.round(minutes / 60);
  if (hours < 24) return `${hours}h ago`;
  const days = Math.round(hours / 24);
  return days < 30 ? `${days}d ago` : new Date(iso).toLocaleDateString();
}
