import { ROLES, type Role } from "./model";

export type Lineup = Partial<Record<Role, string>>;

/**
 * Find a lineup that fills every role in `roles` with a distinct champion taken from
 * that role's candidates. Returns null when no such lineup exists, even if every
 * candidate is available on its own. This is a bipartite matching (Kuhn's algorithm).
 */
export function findLineup(
  candidates: Partial<Record<Role, string[]>>,
  roles: readonly Role[] = ROLES,
): Lineup | null {
  const owner = new Map<string, Role>();

  const tryRole = (role: Role, seen: Set<string>): boolean => {
    for (const c of candidates[role] ?? []) {
      if (seen.has(c)) continue;
      seen.add(c);
      const holder = owner.get(c);
      if (holder === undefined || tryRole(holder, seen)) {
        owner.set(c, role);
        return true;
      }
    }
    return false;
  };

  for (const role of roles) if (!tryRole(role, new Set())) return null;

  const lineup: Lineup = {};
  for (const [c, role] of owner) lineup[role] = c;
  return lineup;
}

/**
 * When no lineup exists, name the smallest group of roles that compete for too few
 * champions (Hall's condition). That group is the reason the plan cannot be played.
 */
export function bottleneck(
  candidates: Partial<Record<Role, string[]>>,
  roles: readonly Role[] = ROLES,
): { roles: Role[]; champions: string[] } | null {
  if (findLineup(candidates, roles)) return null;
  let best: { roles: Role[]; champions: string[] } | null = null;
  const n = roles.length;
  for (let mask = 1; mask < 1 << n; mask++) {
    const group = roles.filter((_, i) => mask & (1 << i));
    const champs = new Set(group.flatMap((r) => candidates[r] ?? []));
    if (champs.size < group.length && (!best || group.length < best.roles.length)) {
      best = { roles: group, champions: [...champs].sort() };
    }
  }
  return best;
}
